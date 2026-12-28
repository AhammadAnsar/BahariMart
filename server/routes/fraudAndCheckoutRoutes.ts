import type { Request, RequestHandler, Response, Router } from 'express';
import {
  evaluatePhoneRisk,
  normalizeFraudRules,
  parsePhoneBatchInput,
  upsertIncompleteCheckout,
  type BundleOfferRecord,
  type FraudBlocklistEntry,
  type FraudTrustedPhone,
  type IncompleteCheckoutItem,
} from '../../src/shared/fraudRisk';
import { normalizeBdPhone } from '../../src/shared/checkoutFlow';
import { validateBdPhone } from '../../src/shared/commerce';
import type { PermissionKey } from '../../src/shared/financeAndAccess';
import type { CommerceStore } from '../db/store';
import type { AuthenticatedRequest } from '../auth/security';
import { publicWriteRateLimiter } from '../security/rateLimiters';

interface FraudRoutesDeps {
  store: CommerceStore;
  requirePermission: (perm: PermissionKey) => RequestHandler;
  recordActivity: (
    req: AuthenticatedRequest,
    action: string,
    resource: string,
    summary: string,
    resourceId?: string
  ) => void;
}

export function registerFraudAndCheckoutRoutes(router: Router, deps: FraudRoutesDeps) {
  const { store, requirePermission, recordActivity } = deps;

  // Public: Live Incomplete Checkout Recorder (C12 hardened: session-scoped token, TTL cap, anti-overwrite)
  router.post('/checkout/incomplete', publicWriteRateLimiter, (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      checkoutSessionToken?: string;
      phone?: string;
      customerName?: string;
      email?: string;
      division?: string;
      district?: string;
      thana?: string;
      address?: string;
      items?: Array<{ productId?: string; variantId?: string; quantity?: number }>;
    };

    const phoneCheck = validateBdPhone(String(body.phone ?? ''));
    if (!phoneCheck.valid) {
      res.status(400).json({ error: 'Valid 11-digit Bangladesh mobile number is required.' });
      return;
    }

    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'At least one cart item is required.' });
      return;
    }

    const snap = store.snapshot();
    const resolvedItems: IncompleteCheckoutItem[] = [];
    let subtotalBdt = 0;

    for (const raw of rawItems) {
      const product = snap.products.find((p) => p.id === raw.productId);
      if (!product) continue;
      const variant = product.variants.find((v) => v.id === raw.variantId) || product.variants[0];
      if (!variant) continue;
      const qty = Math.max(1, Math.min(50, Math.round(Number(raw.quantity) || 1)));
      resolvedItems.push({
        productId: product.id,
        variantId: variant.id,
        titleEn: product.titleEn,
        titleBn: product.titleBn,
        variantLabel: variant.labelEn || variant.labelBn || 'Standard',
        quantity: qty,
        unitPriceBdt: variant.priceBdt,
        imageUrl: product.imageUrl || undefined,
      });
      subtotalBdt += variant.priceBdt * qty;
    }

    if (resolvedItems.length === 0) {
      res.status(400).json({ error: 'No valid catalog items found.' });
      return;
    }

    const nowMs = Date.now();
    const ttlCutoffMs = nowMs - 7 * 24 * 60 * 60 * 1000;
    const providedSessionToken =
      typeof body.checkoutSessionToken === 'string' ? body.checkoutSessionToken.trim() : '';

    let savedId: string | null = null;
    let conflict = false;
    store.mutate((draft) => {
      // C12: Enforce 7-day TTL and 500-record retention cap
      draft.incompleteCheckouts = draft.incompleteCheckouts
        .filter((rec) => rec.status === 'CONVERTED' || Date.parse(rec.updatedAt || rec.createdAt) >= ttlCutoffMs)
        .slice(0, 500);

      const existingOpen = draft.incompleteCheckouts.find(
        (rec) => rec.phone === phoneCheck.normalized && (rec.status === 'STARTED' || rec.status === 'CONTACTED')
      );
      // If an active draft already exists for this phone and caller supplies a mismatched session token, refuse overwrite
      if (existingOpen && providedSessionToken && providedSessionToken !== existingOpen.id) {
        conflict = true;
        return;
      }

      const { list, record } = upsertIncompleteCheckout(draft.incompleteCheckouts, {
        phone: phoneCheck.normalized,
        customerName: typeof body.customerName === 'string' ? body.customerName.slice(0, 120) : '',
        email: typeof body.email === 'string' ? body.email.slice(0, 140) : undefined,
        division: typeof body.division === 'string' ? body.division.slice(0, 80) : undefined,
        district: typeof body.district === 'string' ? body.district.slice(0, 80) : undefined,
        thana: typeof body.thana === 'string' ? body.thana.slice(0, 80) : undefined,
        address: typeof body.address === 'string' ? body.address.slice(0, 320) : undefined,
        items: resolvedItems,
        subtotalBdt,
      });
      draft.incompleteCheckouts = list.slice(0, 500);
      savedId = record?.id ?? null;
    });

    if (conflict) {
      res.status(409).json({
        error: 'Checkout draft session mismatch; refusing unauthorized overwrite.',
      });
      return;
    }

    res.status(200).json({
      recorded: Boolean(savedId),
      id: savedId,
      checkoutSessionToken: savedId,
    });
  });

  // Public: Safe non-PII Checkout Risk Preview (tells shopper early if COD is restricted)
  router.get('/checkout/risk-preview', publicWriteRateLimiter, (req: Request, res: Response) => {
    const phoneCheck = validateBdPhone(String(req.query.phone ?? ''));
    if (!phoneCheck.valid) {
      res.status(400).json({ error: 'Invalid phone number' });
      return;
    }
    const subtotalBdt = Math.max(0, Math.round(Number(req.query.subtotalBdt) || 0));
    const snap = store.snapshot();
    const report = evaluatePhoneRisk({
      phone: phoneCheck.normalized,
      subtotalBdt,
      orders: snap.orders,
      subOrders: snap.subOrders,
      courierDispatches: snap.courierDispatches,
      blocklist: snap.fraudBlocklist,
      trustedPhones: snap.fraudTrustedPhones,
      rules: snap.fraudRules,
    });

    // Return only non-PII checkout guidance (never expose order history or counts publicly)
    res.json({
      codAllowed: report.codAllowed,
      requiresVerification:
        report.decision === 'confirm_call' ||
        report.decision === 'otp' ||
        report.decision === 'manual_review',
      noticeEn: !report.codAllowed
        ? 'Cash on delivery is currently unavailable for this phone number. Please select an online payment method or contact support.'
        : report.decision === 'confirm_call'
          ? 'Our team may call you briefly to confirm this Cash on Delivery order before dispatch.'
          : null,
      noticeBn: !report.codAllowed
        ? 'এই মোবাইল নম্বরে বর্তমানে ক্যাশ অন ডেলিভারি উপলব্ধ নয়। অনুগ্রহ করে অনলাইন পেমেন্ট বেছে নিন অথবা সাপোর্টে যোগাযোগ করুন।'
        : report.decision === 'confirm_call'
          ? 'ক্যাশ অন ডেলিভারি নিশ্চিত করতে আমাদের প্রতিনিধি আপনাকে কল করতে পারেন।'
          : null,
    });
  });

  // Public: Active Bundle / Combo Offers
  router.get('/public/bundles', (_req: Request, res: Response) => {
    const snap = store.snapshot();
    res.json({
      bundles: snap.bundleOffers.filter((b) => b.active),
    });
  });

  // Admin: HelloSquare-style Fraud Check (supports single or multi-phone batch check)
  router.post(
    '/admin/fraud/check',
    requirePermission('commerce.read'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = (req.body ?? {}) as { phone?: string; phones?: string[]; subtotalBdt?: number };
      const phones = Array.isArray(body.phones)
        ? parsePhoneBatchInput(body.phones.join('\n'))
        : parsePhoneBatchInput(String(body.phone ?? ''));

      if (phones.length === 0) {
        res.status(400).json({
          error: 'Enter at least one valid 11-digit Bangladesh mobile number (e.g. 01711223344).',
        });
        return;
      }

      const snap = store.snapshot();
      const results = phones.map((phone) =>
        evaluatePhoneRisk({
          phone,
          subtotalBdt: body.subtotalBdt,
          orders: snap.orders,
          subOrders: snap.subOrders,
          courierDispatches: snap.courierDispatches,
          blocklist: snap.fraudBlocklist,
          trustedPhones: snap.fraudTrustedPhones,
          rules: snap.fraudRules,
        })
      );

      res.json({ results });
    }
  );

  // Admin: Mark a phone as Trusted
  router.post(
    '/admin/fraud/trust',
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as { phone?: string; note?: string };
      const check = validateBdPhone(String(body.phone ?? ''));
      if (!check.valid) {
        res.status(400).json({ error: 'Valid 11-digit Bangladesh mobile number is required.' });
        return;
      }
      const actor = req.auth?.email || req.auth?.staffName || req.auth?.staffId || 'admin';
      const nowIso = new Date().toISOString();
      let entry: FraudTrustedPhone | null = null;

      store.mutate((draft) => {
        draft.fraudBlocklist = draft.fraudBlocklist.filter(
          (b) => normalizeBdPhone(b.phone) !== check.normalized
        );
        const existing = draft.fraudTrustedPhones.find(
          (t) => normalizeBdPhone(t.phone) === check.normalized
        );
        if (existing) {
          existing.note = (body.note ?? '').trim().slice(0, 200) || existing.note;
          entry = existing;
        } else {
          entry = {
            id: `tr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            phone: check.normalized,
            note: (body.note ?? '').trim().slice(0, 200) || 'Verified trusted buyer',
            createdBy: actor,
            createdAt: nowIso,
          };
          draft.fraudTrustedPhones.unshift(entry);
        }
      });

      recordActivity(req, 'UPDATE', 'fraud_trust', `Marked ${check.normalized} as trusted`, check.normalized);
      res.status(201).json({ trusted: entry });
    }
  );

  router.delete(
    '/admin/fraud/trust/:phone',
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      const normalized = normalizeBdPhone(String(req.params.phone ?? ''));
      store.mutate((draft) => {
        draft.fraudTrustedPhones = draft.fraudTrustedPhones.filter(
          (t) => normalizeBdPhone(t.phone) !== normalized
        );
      });
      recordActivity(req, 'DELETE', 'fraud_trust', `Removed ${normalized} from trusted list`, normalized);
      res.json({ removed: true });
    }
  );

  // Admin: Blocklist a phone
  router.post(
    '/admin/fraud/block',
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as { phone?: string; reason?: string };
      const check = validateBdPhone(String(body.phone ?? ''));
      if (!check.valid) {
        res.status(400).json({ error: 'Valid 11-digit Bangladesh mobile number is required.' });
        return;
      }
      const actor = req.auth?.email || req.auth?.staffName || req.auth?.staffId || 'admin';
      const nowIso = new Date().toISOString();
      let entry: FraudBlocklistEntry | null = null;

      store.mutate((draft) => {
        draft.fraudTrustedPhones = draft.fraudTrustedPhones.filter(
          (t) => normalizeBdPhone(t.phone) !== check.normalized
        );
        const existing = draft.fraudBlocklist.find(
          (b) => normalizeBdPhone(b.phone) === check.normalized
        );
        if (existing) {
          existing.reason = (body.reason ?? '').trim().slice(0, 200) || existing.reason;
          entry = existing;
        } else {
          entry = {
            id: `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            phone: check.normalized,
            reason: (body.reason ?? '').trim().slice(0, 200) || 'Flagged for fake/returned COD orders',
            createdBy: actor,
            createdAt: nowIso,
          };
          draft.fraudBlocklist.unshift(entry);
        }
      });

      recordActivity(req, 'UPDATE', 'fraud_block', `Blocklisted ${check.normalized}`, check.normalized);
      res.status(201).json({ blocked: entry });
    }
  );

  router.delete(
    '/admin/fraud/block/:phone',
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      const normalized = normalizeBdPhone(String(req.params.phone ?? ''));
      store.mutate((draft) => {
        draft.fraudBlocklist = draft.fraudBlocklist.filter(
          (b) => normalizeBdPhone(b.phone) !== normalized
        );
      });
      recordActivity(req, 'DELETE', 'fraud_block', `Unblocked ${normalized}`, normalized);
      res.json({ removed: true });
    }
  );

  // Admin: Update Fraud Rules
  router.put(
    '/admin/fraud/rules',
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      const updated = normalizeFraudRules((req.body ?? {}) as Record<string, unknown>);
      store.mutate((draft) => {
        draft.fraudRules = updated;
      });
      recordActivity(
        req,
        'UPDATE',
        'fraud_rules',
        `Updated fraud rules (enabled=${updated.enabled}, noCodBelow=${updated.noCodBelowPct}%)`
      );
      res.json({ fraudRules: updated });
    }
  );

  // Admin: Manage Incomplete Checkouts
  router.patch(
    '/admin/incomplete-checkouts/:id',
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id ?? '');
      const body = (req.body ?? {}) as { status?: 'STARTED' | 'CONTACTED' | 'DISMISSED'; note?: string };
      let updated: unknown = null;

      store.mutate((draft) => {
        const target = draft.incompleteCheckouts.find((c) => c.id === id);
        if (!target) return;
        if (body.status && ['STARTED', 'CONTACTED', 'DISMISSED'].includes(body.status)) {
          target.status = body.status;
        }
        if (typeof body.note === 'string') {
          target.note = body.note.trim().slice(0, 300);
        }
        target.updatedAt = new Date().toISOString();
        updated = target;
      });

      if (!updated) {
        res.status(404).json({ error: 'Incomplete checkout not found.' });
        return;
      }
      recordActivity(req, 'UPDATE', 'incomplete_checkout', `Updated incomplete checkout ${id}`, id);
      res.json({ incompleteCheckout: updated });
    }
  );

  router.delete(
    '/admin/incomplete-checkouts/:id',
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id ?? '');
      store.mutate((draft) => {
        draft.incompleteCheckouts = draft.incompleteCheckouts.filter((c) => c.id !== id);
      });
      recordActivity(req, 'DELETE', 'incomplete_checkout', `Deleted incomplete checkout ${id}`, id);
      res.json({ deleted: true });
    }
  );

  // Admin: Bundle / Combo Offers CRUD
  router.post(
    '/admin/bundles',
    requirePermission('marketing.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Partial<BundleOfferRecord>;
      const titleEn = String(body.titleEn ?? '').trim().slice(0, 140);
      if (!titleEn) {
        res.status(400).json({ error: 'Bundle title is required.' });
        return;
      }
      const nowIso = new Date().toISOString();
      const created: BundleOfferRecord = {
        id: `bnd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        titleEn,
        titleBn: String(body.titleBn ?? titleEn).trim().slice(0, 140) || titleEn,
        badgeText: String(body.badgeText ?? 'Combo Deal').trim().slice(0, 40),
        productIds: Array.isArray(body.productIds)
          ? body.productIds.filter((x): x is string => typeof x === 'string').slice(0, 12)
          : [],
        minQty: Math.max(2, Math.min(20, Math.round(Number(body.minQty) || 2))),
        discountType: body.discountType === 'FLAT' ? 'FLAT' : 'PERCENT',
        discountValue: Math.max(1, Math.min(90000, Math.round(Number(body.discountValue) || 10))),
        active: body.active !== false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.mutate((draft) => {
        draft.bundleOffers.unshift(created);
      });
      recordActivity(req, 'CREATE', 'bundle_offer', `Created bundle offer "${created.titleEn}"`, created.id);
      res.status(201).json({ bundle: created });
    }
  );

  router.delete(
    '/admin/bundles/:id',
    requirePermission('marketing.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id ?? '');
      store.mutate((draft) => {
        draft.bundleOffers = draft.bundleOffers.filter((b) => b.id !== id);
      });
      recordActivity(req, 'DELETE', 'bundle_offer', `Deleted bundle offer ${id}`, id);
      res.json({ deleted: true });
    }
  );
}
