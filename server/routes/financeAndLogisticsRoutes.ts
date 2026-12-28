import type { Response, Router } from 'express';
import type { AuthenticatedRequest } from '../auth/security';
import type { CommerceStore } from '../db/store';
import type { ICacheProvider } from '../providers/interfaces';
import type { PermissionKey } from '../../src/shared/financeAndAccess';
import type { ProductType } from '../../src/shared/commerce';
import { isPaymentGatewayConfigured } from '../providers/payments';
import { generateSecureLicenseKeyCode } from '../security/crypto';

export interface RouteDeps {
  store: CommerceStore;
  cache: ICacheProvider;
  requirePermission: (perm: PermissionKey) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
  recordActivity: (req: AuthenticatedRequest, action: string, resource: string, summary: string, resourceId?: string) => void;
}

export function registerFinanceAndLogisticsRoutes(router: Router, deps: RouteDeps): void {
  const { store, cache, requirePermission, recordActivity } = deps;

  // Payment Gateways (CRIT-01: cannot enable unconfigured online gateways or spoof hasCredentials)
  router.patch('/admin/payment-gateways/:id', requirePermission('finance.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<{
      enabled: boolean;
      sandboxMode: boolean;
      minOrderBdt: number;
      maxOrderBdt: number | null;
      surchargePct: number;
      merchantLabel: string;
      instructionsEn: string;
      instructionsBn: string;
    }>;

    try {
      const updated = store.mutate((draft) => {
        const gw = draft.paymentGateways.find((g) => g.id === id);
        if (!gw) throw new Error('Payment gateway not found');
        const configured = isPaymentGatewayConfigured(gw.id);
        gw.hasCredentials = configured;
        if (typeof body.enabled === 'boolean') {
          if (body.enabled && gw.id !== 'COD' && !configured) {
            throw new Error(
              `Cannot enable ${gw.nameEn}: configure official merchant credentials in server environment variables first.`
            );
          }
          gw.enabled = body.enabled;
        }
        if (typeof body.sandboxMode === 'boolean') {
          if (body.sandboxMode && process.env.NODE_ENV === 'production' && gw.id !== 'COD') {
            throw new Error(
              `Cannot enable sandbox mode for ${gw.nameEn} in production. Configure live merchant credentials.`
            );
          }
          gw.sandboxMode = body.sandboxMode;
        }
        if (typeof body.minOrderBdt === 'number' && Number.isFinite(body.minOrderBdt)) {
          gw.minOrderBdt = Math.max(0, Math.round(body.minOrderBdt));
        }
        if (body.maxOrderBdt === null) gw.maxOrderBdt = null;
        else if (typeof body.maxOrderBdt === 'number' && Number.isFinite(body.maxOrderBdt)) {
          gw.maxOrderBdt = Math.max(0, Math.round(body.maxOrderBdt));
        }
        if (typeof body.surchargePct === 'number' && Number.isFinite(body.surchargePct)) {
          gw.surchargePct = Math.max(0, Math.min(10, Number(body.surchargePct)));
        }
        if (typeof body.merchantLabel === 'string') gw.merchantLabel = body.merchantLabel.trim().slice(0, 120);
        if (typeof body.instructionsEn === 'string') gw.instructionsEn = body.instructionsEn.trim().slice(0, 300);
        if (typeof body.instructionsBn === 'string') gw.instructionsBn = body.instructionsBn.trim().slice(0, 300);
        gw.updatedAt = new Date().toISOString();
        return gw;
      });
      recordActivity(req, 'UPDATE', 'payment_gateway', `Updated gateway ${updated.nameEn}`, updated.id);
      res.json({ paymentGateway: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gateway update failed';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  // Tax & VAT Rules
  router.post('/admin/tax-rules', requirePermission('finance.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<{
      name: string;
      ratePct: number;
      appliesTo: 'all' | ProductType;
      division: string;
      taxInclusive: boolean;
      enabled: boolean;
    }>;
    if (!body.name || body.name.trim().length < 2) {
      res.status(400).json({ error: 'Tax rule name is required' });
      return;
    }
    const rate = Number(body.ratePct ?? 0);
    if (!Number.isFinite(rate) || rate < 0 || rate > 50) {
      res.status(400).json({ error: 'Tax rate must be between 0% and 50%' });
      return;
    }
    const created = store.mutate((draft) => {
      const rule = {
        id: `tax-${Date.now().toString(36)}`,
        name: body.name!.trim().slice(0, 120),
        ratePct: Number(rate.toFixed(2)),
        appliesTo: body.appliesTo === 'book' || body.appliesTo === 'digital' || body.appliesTo === 'physical' ? body.appliesTo : ('all' as const),
        division: (body.division || 'ALL').trim(),
        taxInclusive: Boolean(body.taxInclusive),
        enabled: body.enabled !== false,
        createdAt: new Date().toISOString(),
      };
      draft.taxRules.unshift(rule);
      return rule;
    });
    recordActivity(req, 'CREATE', 'tax_rule', `Added tax rule "${created.name}" (${created.ratePct}%)`, created.id);
    res.status(201).json({ taxRule: created });
  });

  router.patch('/admin/tax-rules/:id', requirePermission('finance.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<{ name: string; ratePct: number; enabled: boolean; taxInclusive: boolean }>;
    try {
      const updated = store.mutate((draft) => {
        const r = draft.taxRules.find((item) => item.id === id);
        if (!r) throw new Error('Tax rule not found');
        if (typeof body.name === 'string' && body.name.trim()) r.name = body.name.trim().slice(0, 120);
        if (typeof body.ratePct === 'number' && Number.isFinite(body.ratePct)) {
          r.ratePct = Math.max(0, Math.min(50, Number(body.ratePct)));
        }
        if (typeof body.enabled === 'boolean') r.enabled = body.enabled;
        if (typeof body.taxInclusive === 'boolean') r.taxInclusive = body.taxInclusive;
        return r;
      });
      res.json({ taxRule: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Tax rule update failed' });
    }
  });

  router.delete('/admin/tax-rules/:id', requirePermission('finance.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const removed = store.mutate((draft) => {
      const idx = draft.taxRules.findIndex((item) => item.id === id);
      if (idx === -1) return false;
      draft.taxRules.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Tax rule not found' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // Financial Ledger Entries
  router.post('/admin/transactions', requirePermission('finance.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<{
      orderNumber: string;
      gatewayMethod: 'COD' | 'BKASH' | 'NAGAD' | 'SSLCOMMERZ' | 'BANK_SETTLEMENT';
      type: 'CHARGE' | 'COD_PENDING' | 'REFUND' | 'COMMISSION' | 'SETTLEMENT';
      amountBdt: number;
      feeBdt: number;
      status: 'CLEARED' | 'PENDING' | 'REFUNDED' | 'FAILED';
      reference: string;
      note: string;
    }>;
    const amount = Math.round(Number(body.amountBdt ?? 0));
    const fee = Math.max(0, Math.round(Number(body.feeBdt ?? 0)));
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Positive transaction amount is required' });
      return;
    }
    const created = store.mutate((draft) => {
      const tx = {
        id: `tx-${Date.now().toString(36)}`,
        txNumber: `TX-${Date.now().toString().slice(-6)}`,
        orderNumber: body.orderNumber?.trim() || undefined,
        gatewayMethod: body.gatewayMethod || 'COD',
        type: body.type || 'CHARGE',
        amountBdt: amount,
        feeBdt: fee,
        netAmountBdt: Math.max(0, amount - fee),
        status: body.status || 'CLEARED',
        reference: (body.reference || 'MANUAL-LEDGER').trim().slice(0, 80),
        note: (body.note || '').trim().slice(0, 240),
        createdAt: new Date().toISOString(),
      };
      draft.transactions.unshift(tx);
      return tx;
    });
    recordActivity(req, 'CREATE', 'transaction', `Recorded ${created.type} ৳${created.amountBdt}`, created.id);
    res.status(201).json({ transaction: created });
  });

  // Shipping Zones & Delivery Charge Rules
  router.post('/admin/shipping-zones', requirePermission('logistics.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<{
      name: string;
      regions: string[];
      baseFeeBdt: number;
      freeOverBdt: number;
      estimatedDays: string;
      codAllowed: boolean;
      active: boolean;
    }>;
    if (!body.name || body.name.trim().length < 2) {
      res.status(400).json({ error: 'Shipping zone name is required' });
      return;
    }
    const created = store.mutate((draft) => {
      const zone = {
        id: `zone-${Date.now().toString(36)}`,
        name: body.name!.trim().slice(0, 120),
        regions: Array.isArray(body.regions) && body.regions.length > 0 ? body.regions.map((r) => r.trim()).filter(Boolean) : ['*'],
        baseFeeBdt: Math.max(0, Math.round(Number(body.baseFeeBdt ?? 100))),
        freeOverBdt: Math.max(0, Math.round(Number(body.freeOverBdt ?? 1500))),
        estimatedDays: (body.estimatedDays || '2-4 business days').trim().slice(0, 60),
        codAllowed: body.codAllowed !== false,
        active: body.active !== false,
        sortOrder: draft.shippingZones.length + 1,
      };
      draft.shippingZones.push(zone);
      return zone;
    });
    cache.invalidatePrefix('catalog:');
    recordActivity(req, 'CREATE', 'shipping_zone', `Created shipping zone "${created.name}"`, created.id);
    res.status(201).json({ shippingZone: created });
  });

  router.patch('/admin/shipping-zones/:id', requirePermission('logistics.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<{
      name: string;
      regions: string[];
      baseFeeBdt: number;
      freeOverBdt: number;
      estimatedDays: string;
      codAllowed: boolean;
      active: boolean;
    }>;
    try {
      const updated = store.mutate((draft) => {
        const zone = draft.shippingZones.find((z) => z.id === id);
        if (!zone) throw new Error('Shipping zone not found');
        if (typeof body.name === 'string' && body.name.trim()) zone.name = body.name.trim().slice(0, 120);
        if (Array.isArray(body.regions) && body.regions.length > 0) {
          zone.regions = body.regions.map((r) => r.trim()).filter(Boolean);
        }
        if (typeof body.baseFeeBdt === 'number' && Number.isFinite(body.baseFeeBdt)) {
          zone.baseFeeBdt = Math.max(0, Math.round(body.baseFeeBdt));
        }
        if (typeof body.freeOverBdt === 'number' && Number.isFinite(body.freeOverBdt)) {
          zone.freeOverBdt = Math.max(0, Math.round(body.freeOverBdt));
        }
        if (typeof body.estimatedDays === 'string' && body.estimatedDays.trim()) {
          zone.estimatedDays = body.estimatedDays.trim().slice(0, 60);
        }
        if (typeof body.codAllowed === 'boolean') zone.codAllowed = body.codAllowed;
        if (typeof body.active === 'boolean') zone.active = body.active;
        return zone;
      });
      recordActivity(req, 'UPDATE', 'shipping_zone', `Updated shipping zone "${updated.name}"`, updated.id);
      res.json({ shippingZone: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Shipping zone update failed' });
    }
  });

  router.delete('/admin/shipping-zones/:id', requirePermission('logistics.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const removed = store.mutate((draft) => {
      const idx = draft.shippingZones.findIndex((z) => z.id === id);
      if (idx === -1) return false;
      draft.shippingZones.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Shipping zone not found' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // Digital License Keys
  router.post('/admin/license-keys', requirePermission('integrations.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<{
      orderNumber: string;
      productId: string;
      customerPhone: string;
      customerEmail: string;
      maxActivations: number;
    }>;
    const db = store.snapshot();
    const product = db.products.find((p) => p.id === body.productId);
    const created = store.mutate((draft) => {
      const rec = {
        id: `lic-${Date.now().toString(36)}`,
        keyCode: generateSecureLicenseKeyCode('BM'),
        orderNumber: (body.orderNumber || 'MANUAL').trim(),
        productId: product?.id || body.productId || 'custom',
        productTitle: product?.titleEn || 'Digital Deliverable',
        customerPhone: (body.customerPhone || '').trim(),
        customerEmail: (body.customerEmail || '').trim(),
        status: 'ACTIVE' as const,
        activationsUsed: 0,
        maxActivations: Math.max(1, Math.min(100, Math.round(Number(body.maxActivations ?? 3)))),
        issuedAt: new Date().toISOString(),
        expiresAt: null,
      };
      draft.licenseKeys.unshift(rec);
      return rec;
    });
    recordActivity(req, 'CREATE', 'license_key', `Issued license key ${created.keyCode}`, created.id);
    res.status(201).json({ licenseKey: created });
  });

  router.patch('/admin/license-keys/:id', requirePermission('integrations.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const { status } = req.body as { status?: 'ACTIVE' | 'REVOKED' | 'EXPIRED' };
    try {
      const updated = store.mutate((draft) => {
        const key = draft.licenseKeys.find((l) => l.id === id);
        if (!key) throw new Error('License key not found');
        if (status === 'ACTIVE' || status === 'REVOKED' || status === 'EXPIRED') {
          key.status = status;
        }
        return key;
      });
      res.json({ licenseKey: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'License update failed' });
    }
  });
}
