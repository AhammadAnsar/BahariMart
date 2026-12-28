import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, Router } from 'express';
import {
  BANGLADESH_COURIER_PRESETS,
  mapSteadfastWebhookStatusToFulfillment,
  sanitizeCourierForClient,
  slugifyCourierName,
  validateCourierInvoiceSettingsInput,
  validateCourierUpdateRequirements,
  validateOutboundCourierUrl,
  type CourierDispatchRecord,
  type CourierEnvOverrides,
  type CourierEnvironment,
  type CourierIntegrationRecord,
  type CourierProviderType,
  type CourierPublicView,
} from '../../src/shared/courierIntegrations';
import {
  estimateBdCourierDeliveryChargeBdt,
  normalizeSteadfastPhone,
} from '../../src/shared/courierDashboard';
import { applySubOrderInventoryTransition } from '../../src/shared/inventoryLifecycle';
import { bdtToPoisha } from '../../src/shared/money';
import { canAdvanceCourierStatus } from '../../src/shared/orderStateMachine';
import type { PermissionKey } from '../../src/shared/financeAndAccess';
import type { AuthenticatedRequest, requireRole as RequireRoleFn } from '../auth/security';
import type { CommerceStore } from '../db/store';
import type { LocalDiskStorageProvider } from '../providers/defaults';
import { decryptSecret, encryptSecret, sha256Hex } from '../security/crypto';
import { safeOutboundFetch } from '../security/ssrf';
import { recordCodCollectedAtDelivery } from '../services/codRemittanceService';

export interface CourierRouteDeps {
  store: CommerceStore;
  storage: LocalDiskStorageProvider;
  requireRole: typeof RequireRoleFn;
  requirePermission: (
    perm: PermissionKey
  ) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
}

const VALID_PROVIDER_TYPES = new Set<CourierProviderType>([
  'steadfast',
  'pathao',
  'redx',
  'paperfly',
  'ecourier',
  'sundarban',
  'custom',
]);

const SAFE_LOGO_FILENAME_REGEX = /^[a-z0-9][a-z0-9_-]{3,80}\.(png|jpg|webp)$/;
const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB

export function resolveCourierEnvOverrides(
  courier: CourierIntegrationRecord
): CourierEnvOverrides {
  const preset = BANGLADESH_COURIER_PRESETS[courier.providerType];
  if (!preset || !courier.isBuiltIn) {
    return {};
  }
  const overrides: CourierEnvOverrides = {};
  if (preset.primaryKeyEnvVar && process.env[preset.primaryKeyEnvVar]?.trim()) {
    overrides.apiKey = process.env[preset.primaryKeyEnvVar]!.trim();
  }
  if (preset.secondaryKeyEnvVar && process.env[preset.secondaryKeyEnvVar]?.trim()) {
    overrides.secretKey = process.env[preset.secondaryKeyEnvVar]!.trim();
  }
  if (preset.webhookTokenEnvVar && process.env[preset.webhookTokenEnvVar]?.trim()) {
    overrides.webhookSecretToken = process.env[preset.webhookTokenEnvVar]!.trim();
  }
  return overrides;
}

export function decryptCourierRecord(record: CourierIntegrationRecord): CourierIntegrationRecord {
  const decryptedExtraSecrets: Record<string, string> = {};
  for (const [k, v] of Object.entries(record.credentials.extraSecrets || {})) {
    decryptedExtraSecrets[k] = decryptSecret(v);
  }
  return {
    ...record,
    credentials: {
      ...record.credentials,
      apiKey: decryptSecret(record.credentials.apiKey),
      secretKey: decryptSecret(record.credentials.secretKey),
      webhookSecretToken: decryptSecret(record.credentials.webhookSecretToken),
      extraSecrets: decryptedExtraSecrets,
    },
  };
}

export function getSanitizedCouriersForClient(store: CommerceStore): CourierPublicView[] {
  return store
    .snapshot()
    .couriers.map((record) =>
      sanitizeCourierForClient(decryptCourierRecord(record), resolveCourierEnvOverrides(record))
    );
}

function timingSafeTokenMatch(expected: string, candidate: string): boolean {
  if (!expected || !candidate) return false;
  const hashA = crypto.createHash('sha256').update(expected, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function extractAuthToken(req: Request): string {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (authHeader) {
    return authHeader;
  }
  const altHeader =
    typeof req.headers['x-webhook-token'] === 'string' ? req.headers['x-webhook-token'].trim() : '';
  return altHeader;
}

function detectAllowedImageFormat(buf: Buffer): { ext: 'png' | 'jpg' | 'webp'; mime: string } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function generateWebhookTokenForProvider(providerType: CourierProviderType): string {
  const prefix = providerType === 'steadfast' ? 'stdf_wh_' : 'bm_wh_';
  return `${prefix}${crypto.randomBytes(20).toString('hex')}`;
}

export function createCourierWebhookHandler(store: CommerceStore, fixedSlug?: string) {
  return (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const slug = (fixedSlug || req.params.slug || '').trim().toLowerCase();
    const db = store.snapshot();
    const courier = db.couriers.find((c) => c.slug.toLowerCase() === slug);
    if (!courier) {
      res.status(404).json({ status: 'error', message: 'Courier webhook endpoint not found' });
      return;
    }

    const envOverrides = resolveCourierEnvOverrides(courier);
    const decryptedCourier = decryptCourierRecord(courier);
    const expectedToken =
      (envOverrides.webhookSecretToken ?? '').trim() ||
      decryptedCourier.credentials.webhookSecretToken.trim();

    if (!expectedToken) {
      res.status(401).json({
        status: 'error',
        message: 'Webhook Secret Token is not configured on the server.',
      });
      return;
    }

    const providedToken = extractAuthToken(req);
    if (!timingSafeTokenMatch(expectedToken, providedToken)) {
      res.status(401).json({ status: 'error', message: 'Invalid webhook authorization token.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const consignmentId =
      typeof body.consignment_id === 'string' || typeof body.consignment_id === 'number'
        ? String(body.consignment_id).trim().slice(0, 80)
        : '';
    const invoiceRef =
      typeof body.invoice === 'string'
        ? body.invoice.trim().slice(0, 80)
        : typeof body.order_number === 'string'
          ? body.order_number.trim().slice(0, 80)
          : '';
    const trackingCode =
      typeof body.tracking_code === 'string' ? body.tracking_code.trim().slice(0, 80) : '';
    const rawStatus =
      typeof body.status === 'string'
        ? body.status.trim().slice(0, 60)
        : typeof body.notification_type === 'string'
          ? body.notification_type.trim().slice(0, 60)
          : 'signal_received';
    const trackingMessage =
      typeof body.tracking_message === 'string'
        ? body.tracking_message.trim().slice(0, 240)
        : '';
    const eventTimestamp =
      typeof body.updated_at === 'string'
        ? body.updated_at.trim().slice(0, 40)
        : typeof body.event_id === 'string'
          ? body.event_id.trim().slice(0, 64)
          : '';

    // B14: Atomic duplicate protection + state mutation inside a single SQL transaction
    const eventKey = sha256Hex(
      `${slug}:${consignmentId}:${invoiceRef}:${trackingCode}:${rawStatus}:${trackingMessage}:${eventTimestamp}`
    );

    const nowIso = new Date().toISOString();
    const mappedSubOrderStatus = mapSteadfastWebhookStatusToFulfillment(rawStatus);

    const updatedOrderNumbers: string[] = [];
    let isDuplicate = false;
    let ignoredRegression = false;

    store.mutate((draft) => {
      if (!store.sql.recordProcessedWebhookEvent(eventKey, `courier:${slug}`)) {
        isDuplicate = true;
        return;
      }

      const targetCourier = draft.couriers.find((c) => c.id === courier.id);
      if (targetCourier) {
        targetCourier.lastSignalReceivedAt = nowIso;
        targetCourier.lastSignalStatus = rawStatus;
        targetCourier.lastSignalConsignmentId = consignmentId || invoiceRef || trackingCode || null;
        targetCourier.updatedAt = nowIso;
      }

      // Scope dispatch lookup strictly to this courier provider when available (D06)
      const dispatch = draft.courierDispatches.find(
        (d) =>
          (d.courierId === courier.id || d.courierSlug === courier.slug) &&
          ((consignmentId && d.consignmentId === consignmentId) ||
            (trackingCode && d.trackingCode === trackingCode) ||
            (invoiceRef && (d.subOrderNumber === invoiceRef || d.orderNumber === invoiceRef)))
      );

      // Sync sub-order, inventory lifecycle, and split-vendor COD financial ledger (B06, D06)
      const matchedSub = draft.subOrders.find(
        (s) =>
          (dispatch && s.id === dispatch.subOrderId) ||
          (trackingCode && s.trackingCode && s.trackingCode === trackingCode) ||
          (invoiceRef && s.subOrderNumber === invoiceRef) ||
          (invoiceRef &&
            s.orderNumber === invoiceRef &&
            draft.subOrders.filter((x) => x.orderNumber === invoiceRef && x.fulfillmentType !== 'DIGITAL')
              .length === 1)
      );

      if (matchedSub && mappedSubOrderStatus) {
        if (!canAdvanceCourierStatus(matchedSub.status, mappedSubOrderStatus)) {
          ignoredRegression = true;
          return;
        }
      }

      if (dispatch) {
        dispatch.status = rawStatus;
        // B04/B06: Do NOT mark COD dispatches 'cleared' on courier delivery; COD remains 'pending'
        // until finance reconciles the courier bank remittance statement!
        if (mappedSubOrderStatus === 'DELIVERED' && dispatch.codAmountBdt <= 0) {
          dispatch.settlementStatus = 'cleared';
        }
        dispatch.updatedAt = nowIso;
      }

      if (matchedSub) {
        if (mappedSubOrderStatus && matchedSub.status !== mappedSubOrderStatus) {
          applySubOrderInventoryTransition(
            draft.products,
            matchedSub.items,
            matchedSub.status,
            mappedSubOrderStatus
          );
          matchedSub.status = mappedSubOrderStatus;
          if (mappedSubOrderStatus === 'DELIVERED' && !matchedSub.deliveredAt) {
            matchedSub.deliveredAt = nowIso;
          }
          matchedSub.updatedAt = nowIso;
        }
        const order = draft.orders.find((o) => o.id === matchedSub.orderId);
        if (order) {
          if (
            mappedSubOrderStatus === 'DELIVERED' &&
            order.paymentMethod === 'COD' &&
            (order.paymentStatus === 'PENDING_COD' || order.paymentStatus === 'PARTIAL_PAID')
          ) {
            // B06: Reconcile ONLY this sub-order's COD share; parent becomes PAID only once all physical sub-orders are delivered
            const physicalSubs = draft.subOrders.filter(
              (s) => s.orderId === order.id && s.fulfillmentType !== 'DIGITAL' && s.status !== 'CANCELLED'
            );
            const allPhysicalDelivered =
              physicalSubs.length > 0 && physicalSubs.every((s) => s.status === 'DELIVERED');
            const subMerchandiseNet = Math.max(0, matchedSub.subtotalBdt - matchedSub.promoShareBdt);
            const alreadyCollectedForSub = matchedSub.codCollectedBdt ?? 0;
            const incrementalCollected = Math.max(0, subMerchandiseNet - alreadyCollectedForSub);
            matchedSub.codCollectedBdt = subMerchandiseNet;

            const prevPaid = order.paidAmountBdt ?? 0;
            const nextPaid = allPhysicalDelivered
              ? order.totalPayableBdt
              : Math.min(order.totalPayableBdt, prevPaid + incrementalCollected);
            const deltaBdt = Math.max(0, nextPaid - prevPaid);
            order.paidAmountBdt = nextPaid;
            order.paymentStatus =
              allPhysicalDelivered || nextPaid >= order.totalPayableBdt ? 'PAID' : 'PARTIAL_PAID';

            if (deltaBdt > 0) {
              const deltaPoisha = bdtToPoisha(deltaBdt);
              const commPoisha = Math.min(deltaPoisha, bdtToPoisha(matchedSub.commissionAmountBdt));
              const sellerNetPoisha = Math.max(0, deltaPoisha - commPoisha);
              const refCode = consignmentId || trackingCode || matchedSub.subOrderNumber;
              const memoText = `COD collected via ${courier.name} for ${matchedSub.subOrderNumber}`;
              const postings: Array<{
                accountCode: string;
                direction: 'DEBIT' | 'CREDIT';
                amountPoisha: number;
                sellerId?: string | null;
                orderId?: string | null;
                referenceId?: string | null;
                memo: string;
              }> = [
                {
                  accountCode: `COURIER_RECEIVABLE:${courier.slug}`,
                  direction: 'DEBIT',
                  amountPoisha: deltaPoisha,
                  sellerId: matchedSub.sellerId,
                  orderId: order.id,
                  referenceId: refCode,
                  memo: memoText,
                },
              ];
              if (commPoisha > 0) {
                postings.push({
                  accountCode: 'PLATFORM_COMMISSION_REVENUE',
                  direction: 'CREDIT',
                  amountPoisha: commPoisha,
                  sellerId: matchedSub.sellerId,
                  orderId: order.id,
                  referenceId: refCode,
                  memo: `Commission for ${matchedSub.subOrderNumber}`,
                });
              }
              if (sellerNetPoisha > 0) {
                postings.push({
                  accountCode: `SELLER_PAYABLE:${matchedSub.sellerId}`,
                  direction: 'CREDIT',
                  amountPoisha: sellerNetPoisha,
                  sellerId: matchedSub.sellerId,
                  orderId: order.id,
                  referenceId: refCode,
                  memo: `Net vendor payable for ${matchedSub.subOrderNumber}`,
                });
              }
              store.sql.appendBalancedLedgerJournal(
                `jrn-cod-${matchedSub.id}-${Date.now().toString(36)}`,
                postings
              );

              // B04/B06: Record courier-held COD remittance as COLLECTED (awaiting bank settlement reconciliation)
              recordCodCollectedAtDelivery(store, {
                orderId: order.id,
                subOrderId: matchedSub.id,
                sellerId: matchedSub.sellerId,
                courierSlug: courier.slug,
                consignmentRef: refCode,
                amountDueBdt: subMerchandiseNet,
                amountCollectedBdt: deltaBdt,
                nowIso,
              });
            }

            if (order.paymentStatus === 'PAID') {
              const pendingCodTx = draft.transactions.find(
                (t) => t.orderId === order.id && t.type === 'COD_PENDING' && t.status === 'PENDING'
              );
              if (pendingCodTx) {
                pendingCodTx.status = 'CLEARED';
                pendingCodTx.note = `COD collected by ${courier.name} webhook (${rawStatus}); awaiting courier bank remittance reconciliation`;
              } else {
                draft.transactions.unshift({
                  id: `tx-cod-${Date.now().toString(36)}`,
                  txNumber: `TX-${order.orderNumber}-COD`,
                  orderId: order.id,
                  orderNumber: order.orderNumber,
                  gatewayMethod: 'COD',
                  type: 'CHARGE',
                  amountBdt: deltaBdt || order.totalPayableBdt,
                  feeBdt: 0,
                  netAmountBdt: deltaBdt || order.totalPayableBdt,
                  status: 'CLEARED',
                  reference: consignmentId || trackingCode || matchedSub.subOrderNumber,
                  note: `COD collected via ${courier.name} webhook (${rawStatus}); awaiting courier bank remittance reconciliation`,
                  createdAt: nowIso,
                });
              }
            } else if (deltaBdt > 0) {
              draft.transactions.unshift({
                id: `tx-cod-${Date.now().toString(36)}-${matchedSub.id.slice(-4)}`,
                txNumber: `TX-${matchedSub.subOrderNumber}-COD`,
                orderId: order.id,
                orderNumber: order.orderNumber,
                gatewayMethod: 'COD',
                type: 'CHARGE',
                amountBdt: deltaBdt,
                feeBdt: 0,
                netAmountBdt: deltaBdt,
                status: 'CLEARED',
                reference: consignmentId || trackingCode || matchedSub.subOrderNumber,
                note: `Partial COD collected for ${matchedSub.subOrderNumber} via ${courier.name}`,
                createdAt: nowIso,
              });
            }
          }
          order.timeline.push({
            status: mappedSubOrderStatus ?? rawStatus.toUpperCase(),
            note:
              trackingMessage ||
              `${courier.name} webhook update: ${rawStatus}${consignmentId ? ` (Consignment #${consignmentId})` : ''}`,
            at: nowIso,
          });
          updatedOrderNumbers.push(order.orderNumber);
        }
      }
    });

    if (isDuplicate) {
      res.status(200).json({
        status: 'success',
        duplicate: true,
        message: 'Webhook event already processed.',
        courier: courier.slug,
      });
      return;
    }

    res.status(200).json({
      status: 'success',
      ...(ignoredRegression ? { ignoredOutOfOrder: true } : {}),
      message: ignoredRegression
        ? 'Ignored out-of-order courier status regression.'
        : 'Webhook received successfully.',
      courier: courier.slug,
      receivedAt: nowIso,
      syncedOrders: updatedOrderNumbers,
    });
  };
}

export function registerCourierRoutes(router: Router, deps: CourierRouteDeps): void {
  const { store, storage, requirePermission } = deps;

  // ---------------------------------------------------------------------------
  // Public Confined Courier Invoice Logo Media Endpoint
  // ---------------------------------------------------------------------------
  router.get('/media/courier-logos/:filename', (req: Request, res: Response) => {
    const filename = String(req.params.filename || '').trim().toLowerCase();
    if (!SAFE_LOGO_FILENAME_REGEX.test(filename)) {
      res.status(400).json({ error: 'Invalid logo filename' });
      return;
    }

    try {
      const filePath = storage.resolveSafePath(path.posix.join('courier-logos', filename));
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Logo not found' });
        return;
      }
      const ext = path.extname(filename).toLowerCase();
      const mime =
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      res.setHeader('Content-Type', mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      fs.createReadStream(filePath).pipe(res);
    } catch {
      res.status(400).json({ error: 'Invalid logo path' });
    }
  });

  // ---------------------------------------------------------------------------
  // Standard Courier Webhook Endpoint (/api/v1/webhooks/courier/:slug)
  // ---------------------------------------------------------------------------
  router.post('/webhooks/courier/:slug', createCourierWebhookHandler(store));

  // ---------------------------------------------------------------------------
  // Admin Courier Management Routes
  // ---------------------------------------------------------------------------
  router.get('/admin/couriers', requirePermission('logistics.manage'), (_req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = store.snapshot();
    res.json({
      couriers: getSanitizedCouriersForClient(store),
      invoiceSettings: db.courierInvoiceSettings,
      dispatches: db.courierDispatches,
    });
  });

  router.post('/admin/couriers', requirePermission('logistics.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body || {}) as {
      name?: string;
      providerType?: CourierProviderType;
      apiBaseUrl?: string;
      environment?: CourierEnvironment;
      sendCustomerNotes?: boolean;
      apiKey?: string;
      secretKey?: string;
      webhookSecretToken?: string;
      extraConfig?: Record<string, string>;
    };

    const providerType: CourierProviderType =
      body.providerType && VALID_PROVIDER_TYPES.has(body.providerType)
        ? body.providerType
        : 'custom';
    const preset = BANGLADESH_COURIER_PRESETS[providerType];
    const name = (body.name || '').trim();
    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Courier name must be between 2 and 80 characters.' });
      return;
    }

    const baseUrlRaw = (body.apiBaseUrl ?? '').trim() || preset.apiBaseUrl;
    const urlCheck = validateOutboundCourierUrl(baseUrlRaw, providerType);
    if (!urlCheck.valid) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }

    const baseSlug = slugifyCourierName(name) || 'custom-courier';
    const existingSlugs = new Set(store.snapshot().couriers.map((c) => c.slug));
    let slug = baseSlug;
    let suffix = 2;
    while (existingSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }

    const nowIso = new Date().toISOString();
    const generatedToken =
      (body.webhookSecretToken || '').trim() || generateWebhookTokenForProvider(providerType);
    const environment: CourierEnvironment =
      body.environment === 'sandbox' ? 'sandbox' : 'production';

    const cleanExtraConfig: Record<string, string> = {};
    if (body.extraConfig && typeof body.extraConfig === 'object') {
      for (const [k, v] of Object.entries(body.extraConfig)) {
        if (typeof v === 'string') {
          cleanExtraConfig[k.slice(0, 40)] = v.trim().slice(0, 200);
        }
      }
    }

    const newRecord: CourierIntegrationRecord = {
      id: `courier-${slug}-${Date.now().toString(36)}`,
      slug,
      name,
      providerType,
      isBuiltIn: false,
      enabled: false,
      environment,
      sendCustomerNotes: typeof body.sendCustomerNotes === 'boolean' ? body.sendCustomerNotes : true,
      apiBaseUrl: urlCheck.normalizedUrl,
      credentials: {
        apiKey: encryptSecret((body.apiKey || '').trim()),
        secretKey: encryptSecret((body.secretKey || '').trim()),
        webhookSecretToken: encryptSecret(generatedToken),
        extraConfig: cleanExtraConfig,
        extraSecrets: {},
      },
      lastSignalReceivedAt: null,
      lastSignalStatus: null,
      lastSignalConsignmentId: null,
      lastConnectionCheckAt: null,
      lastConnectionStatus: 'untested',
      lastConnectionMessage: null,
      lastKnownBalanceBdt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.mutate((draft) => {
      draft.couriers.push(newRecord);
    });

    res.status(201).json({
      courier: sanitizeCourierForClient(decryptCourierRecord(newRecord), resolveCourierEnvOverrides(newRecord)),
      generatedWebhookSecretToken: generatedToken,
    });
  });

  router.patch(
    '/admin/couriers/:id',
    requirePermission('logistics.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const body = (req.body || {}) as {
        name?: string;
        enabled?: boolean;
        environment?: CourierEnvironment;
        sendCustomerNotes?: boolean;
        apiBaseUrl?: string;
        apiKey?: string;
        secretKey?: string;
        webhookSecretToken?: string;
        clearApiKey?: boolean;
        clearSecretKey?: boolean;
        clearWebhookSecretToken?: boolean;
        extraConfig?: Record<string, string>;
        extraSecrets?: Record<string, string>;
      };

      const existing = store.snapshot().couriers.find((c) => c.id === courierId);
      if (!existing) {
        res.status(404).json({ error: 'Courier integration not found.' });
        return;
      }

      const nextName =
        typeof body.name === 'string' && body.name.trim().length >= 2
          ? body.name.trim().slice(0, 80)
          : existing.name;
      const nextEnabled = typeof body.enabled === 'boolean' ? body.enabled : existing.enabled;
      const nextEnvironment: CourierEnvironment =
        body.environment === 'sandbox'
          ? 'sandbox'
          : body.environment === 'production'
            ? 'production'
            : existing.environment;
      const nextSendNotes =
        typeof body.sendCustomerNotes === 'boolean'
          ? body.sendCustomerNotes
          : existing.sendCustomerNotes;

      let nextApiBaseUrl = existing.apiBaseUrl;
      if (typeof body.apiBaseUrl === 'string' && body.apiBaseUrl.trim()) {
        const urlCheck = validateOutboundCourierUrl(body.apiBaseUrl, existing.providerType);
        if (!urlCheck.valid) {
          res.status(400).json({ error: urlCheck.error });
          return;
        }
        nextApiBaseUrl = urlCheck.normalizedUrl;
      }

      const envOverrides = resolveCourierEnvOverrides(existing);
      const decryptedExisting = decryptCourierRecord(existing);
      const nextPlainApiKey = body.clearApiKey
        ? ''
        : typeof body.apiKey === 'string' && body.apiKey.trim()
          ? body.apiKey.trim()
          : decryptedExisting.credentials.apiKey;
      const nextPlainSecretKey = body.clearSecretKey
        ? ''
        : typeof body.secretKey === 'string' && body.secretKey.trim()
          ? body.secretKey.trim()
          : decryptedExisting.credentials.secretKey;
      const nextPlainWebhookToken = body.clearWebhookSecretToken
        ? ''
        : typeof body.webhookSecretToken === 'string' && body.webhookSecretToken.trim()
          ? body.webhookSecretToken.trim()
          : decryptedExisting.credentials.webhookSecretToken;

      const hasEffectiveApiKey = Boolean(
        (envOverrides.apiKey ?? '').trim() || nextPlainApiKey.trim()
      );
      const hasEffectiveSecretKey = Boolean(
        (envOverrides.secretKey ?? '').trim() || nextPlainSecretKey.trim()
      );

      const reqCheck = validateCourierUpdateRequirements({
        providerType: existing.providerType,
        enabled: nextEnabled,
        hasEffectiveApiKey,
        hasEffectiveSecretKey,
      });

      if (!reqCheck.valid) {
        res.status(400).json({
          error: Object.values(reqCheck.fieldErrors)[0] || 'Required courier credentials missing.',
          fieldErrors: reqCheck.fieldErrors,
        });
        return;
      }

      const updatedRecord = store.mutate((draft) => {
        const target = draft.couriers.find((c) => c.id === courierId);
        if (!target) throw new Error('Courier not found');

        target.name = nextName;
        target.enabled = nextEnabled;
        target.environment = nextEnvironment;
        target.sendCustomerNotes = nextSendNotes;
        target.apiBaseUrl = nextApiBaseUrl;
        target.credentials.apiKey = encryptSecret(nextPlainApiKey);
        target.credentials.secretKey = encryptSecret(nextPlainSecretKey);
        target.credentials.webhookSecretToken = encryptSecret(nextPlainWebhookToken);

        if (body.extraConfig && typeof body.extraConfig === 'object') {
          for (const [k, v] of Object.entries(body.extraConfig)) {
            if (typeof v === 'string') {
              target.credentials.extraConfig[k.slice(0, 40)] = v.trim().slice(0, 200);
            }
          }
        }
        if (body.extraSecrets && typeof body.extraSecrets === 'object') {
          for (const [k, v] of Object.entries(body.extraSecrets)) {
            if (typeof v === 'string' && v.trim()) {
              target.credentials.extraSecrets[k.slice(0, 40)] = encryptSecret(v.trim().slice(0, 256));
            }
          }
        }

        target.updatedAt = new Date().toISOString();
        return target;
      });

      res.json({
        courier: sanitizeCourierForClient(decryptCourierRecord(updatedRecord), envOverrides),
      });
    }
  );

  router.delete(
    '/admin/couriers/:id',
    requirePermission('logistics.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const target = store.snapshot().couriers.find((c) => c.id === courierId);
      if (!target) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }
      if (target.isBuiltIn) {
        res.status(400).json({
          error: 'Built-in Bangladesh couriers cannot be deleted. You can disable them instead.',
        });
        return;
      }

      store.mutate((draft) => {
        draft.couriers = draft.couriers.filter((c) => c.id !== courierId);
      });
      res.json({ deleted: true, id: courierId });
    }
  );

  router.post(
    '/admin/couriers/:id/rotate-webhook-token',
    requirePermission('logistics.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const existing = store.snapshot().couriers.find((c) => c.id === courierId);
      if (!existing) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const freshToken = generateWebhookTokenForProvider(existing.providerType);
      const updated = store.mutate((draft) => {
        const target = draft.couriers.find((c) => c.id === courierId);
        if (!target) throw new Error('Courier not found');
        target.credentials.webhookSecretToken = encryptSecret(freshToken);
        target.updatedAt = new Date().toISOString();
        return target;
      });

      res.json({
        courier: sanitizeCourierForClient(
          decryptCourierRecord(updated),
          resolveCourierEnvOverrides(updated)
        ),
        generatedWebhookSecretToken: freshToken,
      });
    }
  );

  router.post(
    '/admin/couriers/:id/test-connection',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const courier = store.snapshot().couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const urlCheck = validateOutboundCourierUrl(courier.apiBaseUrl, courier.providerType);
      if (!urlCheck.valid) {
        res.status(400).json({ error: urlCheck.error });
        return;
      }

      const envOverrides = resolveCourierEnvOverrides(courier);
      const decrypted = decryptCourierRecord(courier);
      const apiKey = (envOverrides.apiKey ?? '').trim() || decrypted.credentials.apiKey.trim();
      const secretKey =
        (envOverrides.secretKey ?? '').trim() || decrypted.credentials.secretKey.trim();
      const preset = BANGLADESH_COURIER_PRESETS[courier.providerType];
      const nowIso = new Date().toISOString();

      if (
        (preset.primaryKeyRequired && !apiKey) ||
        (preset.secondaryKeyRequired && !secretKey)
      ) {
        const missingMsg = `Missing required credentials for ${courier.name}. Enter ${preset.primaryKeyLabel}${preset.secondaryKeyLabel ? ` & ${preset.secondaryKeyLabel}` : ''} or set them in server environment variables.`;
        const updated = store.mutate((draft) => {
          const target = draft.couriers.find((c) => c.id === courierId)!;
          target.lastConnectionCheckAt = nowIso;
          target.lastConnectionStatus = 'error';
          target.lastConnectionMessage = missingMsg;
          target.updatedAt = nowIso;
          return target;
        });
        res.status(400).json({
          ok: false,
          message: missingMsg,
          courier: sanitizeCourierForClient(decryptCourierRecord(updated), envOverrides),
        });
        return;
      }

      // Live SteadFast API v1 balance verification (GET /get_balance via SSRF-protected fetch)
      if (courier.providerType === 'steadfast') {
        try {
          const endpoint = `${urlCheck.normalizedUrl}/get_balance`;
          const upstream = await safeOutboundFetch(
            endpoint,
            {
              method: 'GET',
              headers: {
                'Api-Key': apiKey,
                'Secret-Key': secretKey,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
            },
            { timeoutMs: 8000 }
          );
          const data = (await upstream.json().catch(() => ({}))) as {
            status?: number;
            current_balance?: number;
            message?: string;
          };

          if (upstream.ok && (data.status === 200 || typeof data.current_balance === 'number')) {
            const balance =
              typeof data.current_balance === 'number' ? data.current_balance : null;
            const okMessage =
              balance !== null
                ? `SteadFast API connected · Current COD balance ৳${balance.toLocaleString()}`
                : 'SteadFast API credentials verified successfully.';
            const updated = store.mutate((draft) => {
              const target = draft.couriers.find((c) => c.id === courierId)!;
              target.lastConnectionCheckAt = nowIso;
              target.lastConnectionStatus = 'connected';
              target.lastConnectionMessage = okMessage;
              target.lastKnownBalanceBdt = balance;
              target.updatedAt = nowIso;
              return target;
            });
            res.json({
              ok: true,
              message: okMessage,
              balanceBdt: balance,
              courier: sanitizeCourierForClient(updated, envOverrides),
            });
            return;
          }

          const failMessage =
            typeof data.message === 'string' && data.message.trim()
              ? `SteadFast rejected credentials: ${data.message.trim()}`
              : `SteadFast API returned HTTP ${upstream.status}. Verify API Key and Secret Key.`;
          const updated = store.mutate((draft) => {
            const target = draft.couriers.find((c) => c.id === courierId)!;
            target.lastConnectionCheckAt = nowIso;
            target.lastConnectionStatus = 'error';
            target.lastConnectionMessage = failMessage;
            target.updatedAt = nowIso;
            return target;
          });
          res.status(400).json({
            ok: false,
            message: failMessage,
            courier: sanitizeCourierForClient(updated, envOverrides),
          });
          return;
        } catch {
          const netMessage =
            'Could not reach SteadFast API (portal.packzy.com). Check network egress or verify credentials.';
          const updated = store.mutate((draft) => {
            const target = draft.couriers.find((c) => c.id === courierId)!;
            target.lastConnectionCheckAt = nowIso;
            target.lastConnectionStatus = 'error';
            target.lastConnectionMessage = netMessage;
            target.updatedAt = nowIso;
            return target;
          });
          res.status(502).json({
            ok: false,
            message: netMessage,
            courier: sanitizeCourierForClient(updated, envOverrides),
          });
          return;
        }
      }

      // Other Bangladesh couriers: validate required config + endpoint readiness
      const missingExtras = preset.extraFields
        .filter((f) => f.required && !courier.credentials.extraConfig[f.key]?.trim())
        .map((f) => f.label);

      if (missingExtras.length > 0) {
        const msg = `Missing required fields for ${courier.name}: ${missingExtras.join(', ')}.`;
        const updated = store.mutate((draft) => {
          const target = draft.couriers.find((c) => c.id === courierId)!;
          target.lastConnectionCheckAt = nowIso;
          target.lastConnectionStatus = 'error';
          target.lastConnectionMessage = msg;
          target.updatedAt = nowIso;
          return target;
        });
        res.status(400).json({
          ok: false,
          message: msg,
          courier: sanitizeCourierForClient(updated, envOverrides),
        });
        return;
      }

      const readyMsg = `${courier.name} credentials & HTTPS endpoint (${new URL(urlCheck.normalizedUrl).hostname}) validated and ready for dispatch.`;
      const updated = store.mutate((draft) => {
        const target = draft.couriers.find((c) => c.id === courierId)!;
        target.lastConnectionCheckAt = nowIso;
        target.lastConnectionStatus = 'connected';
        target.lastConnectionMessage = readyMsg;
        target.updatedAt = nowIso;
        return target;
      });
      res.json({
        ok: true,
        message: readyMsg,
        courier: sanitizeCourierForClient(updated, envOverrides),
      });
    }
  );

  router.post(
    '/admin/couriers/:id/dispatch',
    requirePermission('logistics.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const courierId = String(req.params.id || '').trim();
      const { orderId, subOrderId, note, force } = (req.body || {}) as {
        orderId?: string;
        subOrderId?: string;
        note?: string;
        force?: boolean;
      };
      if (!orderId) {
        res.status(400).json({ error: 'orderId is required.' });
        return;
      }

      const db = store.snapshot();
      const courier = db.couriers.find((c) => c.id === courierId);
      if (!courier) {
        res.status(404).json({ error: 'Courier not found.' });
        return;
      }

      const order = db.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const subOrder = subOrderId
        ? db.subOrders.find((s) => s.id === subOrderId && s.orderId === order.id)
        : db.subOrders.find((s) => s.orderId === order.id && s.fulfillmentType !== 'DIGITAL') ||
          db.subOrders.find((s) => s.orderId === order.id);

      if (!subOrder) {
        res.status(400).json({ error: 'No dispatchable sub-order found for this order.' });
        return;
      }

      const existingActive = db.courierDispatches.find(
        (d) =>
          (subOrderId
            ? d.subOrderId === subOrder.id
            : d.orderId === order.id || d.orderNumber === order.orderNumber) &&
          d.status.trim().toLowerCase() !== 'cancelled'
      );
      if (existingActive && !force) {
        res.status(409).json({
          error: `Order ${order.orderNumber} is already booked with ${existingActive.courierName} (#${existingActive.consignmentId}).`,
          existingDispatch: existingActive,
        });
        return;
      }

      const orderSubs = db.subOrders.filter((s) => s.orderId === order.id && s.fulfillmentType !== 'DIGITAL');
      const isMultiVendorPhysical = orderSubs.length > 1;
      const itemPool = isMultiVendorPhysical ? subOrder.items : orderSubs.flatMap((s) => s.items);
      const effectiveItemPool = itemPool.length > 0 ? itemPool : subOrder.items;
      const itemDescription = effectiveItemPool
        .map((it) => `${it.titleEn} x${it.quantity}`)
        .join(', ')
        .slice(0, 220);
      const totalLot = Math.max(
        1,
        effectiveItemPool.reduce((sum, it) => sum + it.quantity, 0)
      );

      const envOverrides = resolveCourierEnvOverrides(courier);
      const decrypted = decryptCourierRecord(courier);
      const apiKey = (envOverrides.apiKey ?? '').trim() || decrypted.credentials.apiKey.trim();
      const secretKey =
        (envOverrides.secretKey ?? '').trim() || decrypted.credentials.secretKey.trim();
      const isCodPending =
        order.paymentMethod === 'COD' &&
        (order.paymentStatus === 'PENDING_COD' || order.paymentStatus === 'PARTIAL_PAID');
      const codAmount = isCodPending
        ? isMultiVendorPhysical
          ? Math.max(0, subOrder.subtotalBdt - subOrder.promoShareBdt)
          : order.totalPayableBdt
        : 0;
      const recipientPhone = normalizeSteadfastPhone(order.phone);
      const recipientAddress = `${order.address}, ${order.division}`.trim();
      const dispatchNote = courier.sendCustomerNotes
        ? (note || '').trim().slice(0, 240) || `Order ${order.orderNumber} (${order.division})`
        : '';

      const canCallLiveSteadfast =
        courier.providerType === 'steadfast' && courier.enabled && Boolean(apiKey && secretKey);

      // D05: Never generate synthetic sandbox tracking numbers in production
      if (process.env.NODE_ENV === 'production' && !canCallLiveSteadfast) {
        res.status(400).json({
          error: `Cannot dispatch via ${courier.name} in production without live enabled courier API credentials.`,
        });
        return;
      }

      let mode: 'live' | 'sandbox' = 'sandbox';
      const numericCid = String(320000000 + Math.floor(Math.random() * 9999999));
      let consignmentId =
        courier.providerType === 'steadfast'
          ? numericCid
          : `${courier.slug.slice(0, 3).toUpperCase()}-${numericCid.slice(-6)}`;
      let trackingCode = `${courier.slug.slice(0, 3).toUpperCase()}-${consignmentId.slice(-7)}`;
      let initialStatus = 'in_review';

      if (canCallLiveSteadfast) {
        const urlCheck = validateOutboundCourierUrl(courier.apiBaseUrl, 'steadfast');
        if (urlCheck.valid) {
          try {
            const payload: Record<string, string | number> = {
              invoice: isMultiVendorPhysical ? subOrder.subOrderNumber : order.orderNumber,
              recipient_name: order.customerName,
              recipient_phone: recipientPhone,
              recipient_address: recipientAddress.slice(0, 250),
              cod_amount: codAmount,
              delivery_type: 0,
              total_lot: totalLot,
            };
            if (dispatchNote) payload.note = dispatchNote;
            if (itemDescription) payload.item_description = itemDescription;
            if (order.email) payload.recipient_email = order.email;

            const upstream = await safeOutboundFetch(
              `${urlCheck.normalizedUrl}/create_order`,
              {
                method: 'POST',
                headers: {
                  'Api-Key': apiKey,
                  'Secret-Key': secretKey,
                  'Content-Type': 'application/json',
                  Accept: 'application/json',
                },
                body: JSON.stringify(payload),
              },
              { timeoutMs: 10000 }
            );
            const data = (await upstream.json().catch(() => ({}))) as {
              status?: number;
              consignment?: {
                consignment_id?: number | string;
                tracking_code?: string;
                status?: string;
              };
              message?: string;
            };

            if (upstream.ok && data.consignment) {
              mode = 'live';
              consignmentId = String(data.consignment.consignment_id ?? consignmentId);
              trackingCode = String(data.consignment.tracking_code ?? trackingCode);
              initialStatus = String(data.consignment.status ?? 'in_review');
            } else {
              res.status(400).json({
                error:
                  data.message ||
                  `SteadFast create_order returned HTTP ${upstream.status}. Verify merchant API credentials.`,
              });
              return;
            }
          } catch {
            res.status(502).json({
              error: 'Failed to reach SteadFast create_order API. Check network or credentials.',
            });
            return;
          }
        }
      }

      const nowIso = new Date().toISOString();
      const deliveryChargeBdt = estimateBdCourierDeliveryChargeBdt(recipientAddress, codAmount, 0);
      const dispatchRecord: CourierDispatchRecord = {
        id: `dsp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        subOrderId: subOrder.id,
        subOrderNumber: subOrder.subOrderNumber,
        courierId: courier.id,
        courierSlug: courier.slug,
        courierName: courier.name,
        consignmentId,
        trackingCode,
        mode,
        recipientName: order.customerName,
        recipientPhone,
        recipientEmail: order.email || undefined,
        recipientAddress,
        codAmountBdt: codAmount,
        deliveryChargeBdt,
        settlementStatus:
          order.paymentStatus === 'PAID' || order.paymentStatus === 'PAID_SANDBOX'
            ? 'cleared'
            : 'pending',
        deliveryType: 0,
        itemDescription: itemDescription || undefined,
        totalLot,
        note: dispatchNote,
        status: initialStatus,
        lastSyncedAt: mode === 'live' ? nowIso : null,
        statusHistory: [
          {
            status: initialStatus,
            note: `Dispatched from Orders list via ${courier.name} (${mode === 'live' ? 'Live API' : 'Sandbox Preview'})`,
            at: nowIso,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      store.mutate((draft) => {
        draft.courierDispatches.unshift(dispatchRecord);
        const targetSub = draft.subOrders.find((s) => s.id === subOrder.id);
        if (targetSub) {
          targetSub.courierName = courier.name;
          targetSub.trackingCode = trackingCode;
          if (targetSub.status === 'PENDING' || targetSub.status === 'CONFIRMED' || targetSub.status === 'PACKED') {
            targetSub.status = 'SHIPPED';
          }
          targetSub.updatedAt = nowIso;
        }
        const targetOrder = draft.orders.find((o) => o.id === order.id);
        if (targetOrder) {
          targetOrder.timeline.push({
            status: 'SHIPPED',
            note: `Dispatched via ${courier.name} (${mode === 'live' ? 'Live API' : 'Sandbox Preview'}) · Consignment #${consignmentId}`,
            at: nowIso,
          });
        }
      });

      res.status(201).json({ dispatch: dispatchRecord });
    }
  );

  // ---------------------------------------------------------------------------
  // Courier Invoice Print Settings & Confined Logo Upload
  // ---------------------------------------------------------------------------
  router.put(
    '/admin/courier-invoice-settings',
    requirePermission('logistics.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = (req.body || {}) as {
        businessName?: string;
        businessAddress?: string;
        businessEmail?: string;
        businessNumber?: string;
        termsAndConditions?: string;
      };

      const validation = validateCourierInvoiceSettingsInput({
        businessName: body.businessName ?? '',
        businessAddress: body.businessAddress ?? '',
        businessEmail: body.businessEmail ?? '',
        businessNumber: body.businessNumber ?? '',
        termsAndConditions: body.termsAndConditions ?? '',
      });

      if (!validation.valid) {
        res.status(400).json({
          error: Object.values(validation.fieldErrors)[0] || 'Invalid invoice settings.',
          fieldErrors: validation.fieldErrors,
        });
        return;
      }

      const updated = store.mutate((draft) => {
        draft.courierInvoiceSettings = {
          ...draft.courierInvoiceSettings,
          businessName: (body.businessName ?? '').trim().slice(0, 120),
          businessAddress: (body.businessAddress ?? '').trim().slice(0, 300),
          businessEmail: (body.businessEmail ?? '').trim().slice(0, 120),
          businessNumber: (body.businessNumber ?? '').trim().slice(0, 40),
          termsAndConditions: (body.termsAndConditions ?? '').trim().slice(0, 1500),
          updatedAt: new Date().toISOString(),
        };
        return draft.courierInvoiceSettings;
      });

      res.json({ invoiceSettings: updated });
    }
  );

  router.post(
    '/admin/courier-invoice-logo',
    express.json({ limit: '2mb' }),
    requirePermission('logistics.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { filename, dataBase64 } = (req.body || {}) as {
        filename?: string;
        dataBase64?: string;
      };

      if (typeof dataBase64 !== 'string' || !dataBase64.trim()) {
        res.status(400).json({ error: 'Logo image payload is required.' });
        return;
      }

      const rawBase64 = dataBase64.includes(',') ? dataBase64.split(',').pop() || '' : dataBase64;
      let buffer: Buffer;
      try {
        buffer = Buffer.from(rawBase64.trim(), 'base64');
      } catch {
        res.status(400).json({ error: 'Invalid base64 image encoding.' });
        return;
      }

      if (buffer.length === 0 || buffer.length > MAX_LOGO_BYTES) {
        res.status(400).json({ error: 'Business logo must be smaller than 1 MB.' });
        return;
      }

      const detected = detectAllowedImageFormat(buffer);
      if (!detected) {
        res.status(400).json({
          error: 'Only PNG, JPEG, or WebP images are supported for Business Logo.',
        });
        return;
      }

      const safeFilename = `logo_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.${detected.ext}`;
      const logoDir = storage.resolveSafePath('courier-logos');
      if (!fs.existsSync(logoDir)) {
        fs.mkdirSync(logoDir, { recursive: true });
      }
      const targetPath = storage.resolveSafePath(path.posix.join('courier-logos', safeFilename));
      fs.writeFileSync(targetPath, buffer);

      const previousUrl = store.snapshot().courierInvoiceSettings.businessLogoUrl;
      if (previousUrl && previousUrl.startsWith('/api/v1/media/courier-logos/')) {
        const oldName = previousUrl.slice('/api/v1/media/courier-logos/'.length);
        if (SAFE_LOGO_FILENAME_REGEX.test(oldName)) {
          try {
            const oldPath = storage.resolveSafePath(path.posix.join('courier-logos', oldName));
            if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
          } catch {
            // Non-fatal cleanup
          }
        }
      }

      const displayName = (filename || `business-logo.${detected.ext}`)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 80);

      const updated = store.mutate((draft) => {
        draft.courierInvoiceSettings.businessLogoUrl = `/api/v1/media/courier-logos/${safeFilename}`;
        draft.courierInvoiceSettings.businessLogoName = displayName;
        draft.courierInvoiceSettings.updatedAt = new Date().toISOString();
        return draft.courierInvoiceSettings;
      });

      res.status(201).json({ invoiceSettings: updated });
    }
  );

  router.delete(
    '/admin/courier-invoice-logo',
    requirePermission('logistics.manage'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const previousUrl = store.snapshot().courierInvoiceSettings.businessLogoUrl;
      if (previousUrl && previousUrl.startsWith('/api/v1/media/courier-logos/')) {
        const oldName = previousUrl.slice('/api/v1/media/courier-logos/'.length);
        if (SAFE_LOGO_FILENAME_REGEX.test(oldName)) {
          try {
            const oldPath = storage.resolveSafePath(path.posix.join('courier-logos', oldName));
            if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
          } catch {
            // Non-fatal cleanup
          }
        }
      }

      const updated = store.mutate((draft) => {
        draft.courierInvoiceSettings.businessLogoUrl = null;
        draft.courierInvoiceSettings.businessLogoName = null;
        draft.courierInvoiceSettings.updatedAt = new Date().toISOString();
        return draft.courierInvoiceSettings;
      });

      res.json({ invoiceSettings: updated });
    }
  );
}
