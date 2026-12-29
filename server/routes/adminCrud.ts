import type { Request, Response, Router } from 'express';
import type { CommerceStore } from '../db/store';
import type { ICacheProvider } from '../providers/interfaces';
import type { AuthenticatedRequest, SessionClaims } from '../auth/security';
import {
  getProductType,
  getVariantFormatKind,
  getVariantFulfillmentMode,
  isVariantUnlimitedStock,
  sanitizeDownloadFilename,
  validateBdPhone,
  type OrderStatus,
  type PaymentMethod,
  type ProductLandingConfig,
  type ProductPageLayout,
  type ProductRecord,
  type ProductType,
  type ProductVariant,
} from '../../src/shared/commerce';
import {
  normalizeProductPageLayout,
  sanitizeProductLandingConfig,
} from '../../src/shared/productLanding';
import { applySubOrderInventoryTransition } from '../../src/shared/inventoryLifecycle';
import { assertOrderStatusTransition } from '../../src/shared/orderStateMachine';
import { PimRepository } from '../db/pimRepository';
import { sanitizeRichTextHtml } from '../../src/shared/pimEngine';
import { generateSecureId } from '../security/crypto';
import {
  cascadeDeleteCustomer,
  cascadeDeleteEvent,
  cascadeDeleteOffer,
  cascadeDeleteOrder,
  cascadeDeleteProduct,
  cascadeDeleteTag,
  cascadeDeleteTopic,
  isSafeMediaUrl,
  normalizeSlug,
  type CustomerRecord,
  type CustomerStatus,
  type EventRecord,
  type OfferDiscountType,
  type OfferRecord,
  type PageRecord,
  type PageTemplate,
  type PostRecord,
  type TagRecord,
  type TopicRecord,
} from '../../src/shared/cms';
import { cleanupProductCatalogRelations } from '../../src/shared/productCatalogMeta';

import type { PermissionKey } from '../../src/shared/financeAndAccess';

type RequireRoleMiddleware = (
  role: SessionClaims['role']
) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;

type RequirePermissionMiddleware = (
  perm: PermissionKey
) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;

type RecordActivityFn = (
  req: AuthenticatedRequest,
  action: string,
  resource: string,
  summary: string,
  resourceId?: string
) => void;

const ALLOWED_ORDER_STATUSES = new Set<OrderStatus>([
  'PENDING',
  'CONFIRMED',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'RETURN_REQUESTED',
  'REFUNDED',
  'CANCELLED',
]);

const ALLOWED_PAYMENT_METHODS = new Set<PaymentMethod>(['COD', 'BKASH', 'NAGAD', 'SSLCOMMERZ']);
const ALLOWED_PAYMENT_STATUSES = new Set([
  'PENDING_COD',
  'PAYMENT_PENDING',
  'PARTIAL_PAID',
  'PAID',
  'REFUNDED',
  'FAILED',
]);
const ALLOWED_CUSTOMER_STATUSES = new Set<CustomerStatus>(['ACTIVE', 'VIP', 'BLOCKED']);
const ALLOWED_PAGE_TEMPLATES = new Set<PageTemplate>(['STANDARD', 'POLICY', 'LANDING']);

function uniqueValidIds(ids: unknown, validSet: Set<string>): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of ids) {
    if (typeof item === 'string' && validSet.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function uniqueStrings(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (typeof v === 'string') {
      const cleaned = v.trim();
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned);
        out.push(cleaned);
      }
    }
  }
  return out;
}

export function registerAdminCrudRoutes(
  router: Router,
  deps: {
    store: CommerceStore;
    cache: ICacheProvider;
    requireRole: RequireRoleMiddleware;
    requirePermission: RequirePermissionMiddleware;
    recordActivity?: RecordActivityFn;
  }
): void {
  const { store, cache, requirePermission, recordActivity } = deps;
  const audit = (
    req: AuthenticatedRequest,
    action: string,
    resource: string,
    summary: string,
    resourceId?: string
  ) => recordActivity?.(req, action, resource, summary, resourceId);

  // ---------------------------------------------------------------------------
  // Public Relational CMS Endpoint (Published / Active Items Only — No PII)
  // ---------------------------------------------------------------------------
  router.get('/cms/public', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = store.snapshot();
    res.json({
      tags: db.tags,
      topics: db.topics.filter((t) => t.status === 'ACTIVE'),
      events: db.events.filter((e) => e.status === 'ACTIVE'),
      offers: db.offers.filter((o) => o.active),
      posts: db.posts.filter((p) => p.status === 'PUBLISHED'),
      pages: db.pages.filter((p) => p.status === 'PUBLISHED'),
    });
  });

  // ---------------------------------------------------------------------------
  // ORDERS — Full Edit & Cascading Delete
  // ---------------------------------------------------------------------------
  router.patch('/admin/orders/:orderId', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { orderId } = req.params;
    const body = req.body as {
      customerName?: string;
      phone?: string;
      email?: string;
      division?: string;
      address?: string;
      billingAddress?: string;
      adminNotes?: string;
      paymentMethod?: PaymentMethod;
      paymentStatus?: 'PENDING_COD' | 'PAYMENT_PENDING' | 'PARTIAL_PAID' | 'PAID' | 'REFUNDED' | 'FAILED';
      paidAmountBdt?: number;
      status?: OrderStatus;
      note?: string;
      restock?: boolean;
    };

    try {
      const result = store.mutate((draft) => {
        const order = draft.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
        if (!order) throw new Error('Order not found');
        const nowIso = new Date().toISOString();

        if (typeof body.customerName === 'string' && body.customerName.trim().length >= 2) {
          order.customerName = body.customerName.trim();
        }
        if (typeof body.phone === 'string' && body.phone.trim()) {
          const phoneCheck = validateBdPhone(body.phone);
          if (!phoneCheck.valid) {
            throw new Error('Phone must be a valid 11-digit Bangladesh number (e.g. 017XXXXXXXX)');
          }
          order.phone = phoneCheck.normalized;
        }
        if (typeof body.email === 'string') {
          order.email = body.email.trim() || undefined;
        }
        if (typeof body.division === 'string' && body.division.trim()) {
          order.division = body.division.trim();
        }
        if (typeof body.address === 'string' && body.address.trim()) {
          order.address = body.address.trim();
        }
        if (typeof body.billingAddress === 'string') {
          order.billingAddress = body.billingAddress.trim() || 'Same as shipping address';
        }
        if (typeof body.adminNotes === 'string') {
          order.adminNotes = body.adminNotes.trim().slice(0, 600);
        }
        const originalPaymentMethod = order.paymentMethod;
        if (body.paymentMethod && ALLOWED_PAYMENT_METHODS.has(body.paymentMethod)) {
          order.paymentMethod = body.paymentMethod;
        }

        const hasFinancePerm =
          Array.isArray(req.auth?.permissions) &&
          (req.auth!.permissions.includes('*') || req.auth!.permissions.includes('finance.manage'));
        const wantsPaymentEdit =
          typeof body.paidAmountBdt === 'number' ||
          (body.paymentStatus !== undefined && body.paymentStatus !== order.paymentStatus);
        if (wantsPaymentEdit && !hasFinancePerm) {
          const err = new Error('Changing payment status or collected amount requires finance.manage permission');
          (err as Error & { statusCode?: number }).statusCode = 403;
          throw err;
        }

        const isOnlineGateway = originalPaymentMethod !== 'COD';
        let paymentCollectedNote = '';
        if (typeof body.paidAmountBdt === 'number' && Number.isFinite(body.paidAmountBdt)) {
          const prevPaid =
            typeof order.paidAmountBdt === 'number'
              ? order.paidAmountBdt
              : order.paymentStatus === 'PAID' || order.paymentStatus === 'PAID_SANDBOX'
                ? order.totalPayableBdt
                : 0;
          const clampedPaid = Math.max(0, Math.min(order.totalPayableBdt, Math.round(body.paidAmountBdt)));
          if (isOnlineGateway && clampedPaid > prevPaid && order.paymentStatus !== 'PAID') {
            throw new Error(
              `Cannot manually mark online gateway (${originalPaymentMethod}) order as paid. Payment must be verified via gateway callback.`
            );
          }
          order.paidAmountBdt = clampedPaid;
          if (clampedPaid >= order.totalPayableBdt) {
            order.paymentStatus = 'PAID';
          } else if (clampedPaid > 0) {
            order.paymentStatus = 'PARTIAL_PAID';
          } else if (order.paymentStatus !== 'REFUNDED') {
            order.paymentStatus = order.paymentMethod === 'COD' ? 'PENDING_COD' : 'PAYMENT_PENDING';
          }
          const delta = clampedPaid - prevPaid;
          if (delta > 0) {
            paymentCollectedNote = `Collected ৳${delta.toLocaleString('en-US')} (${order.paymentMethod}); total paid ৳${clampedPaid.toLocaleString('en-US')} of ৳${order.totalPayableBdt.toLocaleString('en-US')}`;
            draft.transactions.unshift({
              id: `tx-pay-${Date.now().toString(36)}`,
              txNumber: `TX-${order.orderNumber}-${draft.transactions.length + 1}`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              gatewayMethod: order.paymentMethod,
              type: 'CHARGE',
              amountBdt: delta,
              feeBdt: 0,
              netAmountBdt: delta,
              status: 'CLEARED',
              reference: `COLLECT-${Date.now().toString(36).toUpperCase()}`,
              note: paymentCollectedNote,
              createdAt: nowIso,
            });
          }
          if (Array.isArray(order.digitalDeliverables)) {
            for (const dl of order.digitalDeliverables) {
              dl.unlocked = order.paymentStatus === 'PAID';
            }
          }
        } else if (body.paymentStatus && ALLOWED_PAYMENT_STATUSES.has(body.paymentStatus)) {
          if (
            isOnlineGateway &&
            (body.paymentStatus === 'PAID' || body.paymentStatus === 'PARTIAL_PAID') &&
            order.paymentStatus !== 'PAID'
          ) {
            throw new Error(
              `Cannot manually forge ${body.paymentStatus} on online gateway (${order.paymentMethod}) order. Payment must be verified via gateway callback.`
            );
          }
          order.paymentStatus = body.paymentStatus;
          if (body.paymentStatus === 'PAID') {
            order.paidAmountBdt = order.totalPayableBdt;
          } else if (
            body.paymentStatus === 'PENDING_COD' ||
            body.paymentStatus === 'PAYMENT_PENDING' ||
            body.paymentStatus === 'REFUNDED' ||
            body.paymentStatus === 'FAILED'
          ) {
            order.paidAmountBdt = 0;
          }
          if (Array.isArray(order.digitalDeliverables)) {
            for (const dl of order.digitalDeliverables) {
              dl.unlocked = order.paymentStatus === 'PAID';
            }
          }
        }

        const relatedSubs = draft.subOrders.filter((s) => s.orderId === order.id);
        let inventoryChanged = false;
        const effectiveStatus: OrderStatus | undefined = body.restock
          ? 'CANCELLED'
          : body.status && ALLOWED_ORDER_STATUSES.has(body.status)
            ? body.status
            : undefined;

        if (effectiveStatus) {
          for (const sub of relatedSubs) {
            assertOrderStatusTransition(sub.status, effectiveStatus);
          }
          for (const sub of relatedSubs) {
            const prevStatus = sub.status;
            if (applySubOrderInventoryTransition(draft.products, sub.items, prevStatus, effectiveStatus)) {
              inventoryChanged = true;
            }
            sub.status = effectiveStatus;
            if (effectiveStatus === 'DELIVERED' && !sub.deliveredAt) {
              sub.deliveredAt = nowIso;
            }
            sub.updatedAt = nowIso;
          }
          if (effectiveStatus === 'DELIVERED' && order.paymentMethod === 'COD' && order.paymentStatus !== 'REFUNDED') {
            order.paymentStatus = 'PAID';
            order.paidAmountBdt = order.totalPayableBdt;
          } else if (effectiveStatus === 'REFUNDED') {
            order.paymentStatus = 'REFUNDED';
            order.paidAmountBdt = 0;
          }
        }

        // Sync linked relational customer record if present
        const cust = draft.customers.find(
          (c) => c.id === order.customerId || c.phone === order.phone || c.customerCode === order.phone
        );
        if (cust) {
          cust.name = order.customerName;
          cust.phone = order.phone;
          cust.customerCode = order.phone;
          if (order.email) cust.email = order.email;
          cust.updatedAt = nowIso;
        }

        const timelineNote =
          body.note?.trim() ||
          (body.restock
            ? 'Items restocked to inventory and order marked cancelled'
            : paymentCollectedNote || 'Admin updated order details');

        order.timeline.push({
          status: effectiveStatus || (paymentCollectedNote ? 'PAYMENT_COLLECTED' : relatedSubs[0]?.status || 'UPDATED'),
          note: timelineNote,
          at: nowIso,
        });

        return { order, subOrders: relatedSubs, inventoryChanged };
      });
      if (result.inventoryChanged) {
        cache.invalidatePrefix('catalog:');
      }
      audit(req, 'UPDATE', 'order', `Updated order ${result.order.orderNumber}`, result.order.id);
      res.json({ order: result.order, subOrders: result.subOrders });
    } catch (err) {
      const statusCode =
        err instanceof Error && typeof (err as Error & { statusCode?: number }).statusCode === 'number'
          ? (err as Error & { statusCode?: number }).statusCode!
          : 400;
      res.status(statusCode).json({ error: err instanceof Error ? err.message : 'Unable to update order' });
    }
  });

  router.post('/admin/orders/:orderId/timeline', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { orderId } = req.params;
    const body = req.body as { note?: string; status?: string };
    const cleanNote = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
    if (!cleanNote) {
      res.status(400).json({ error: 'Comment text is required' });
      return;
    }
    try {
      const updated = store.mutate((draft) => {
        const order = draft.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
        if (!order) throw new Error('Order not found');
        const entry = {
          status: (body.status || 'COMMENT').trim().toUpperCase().slice(0, 32),
          note: cleanNote,
          at: new Date().toISOString(),
        };
        order.timeline.push(entry);
        return { order, entry };
      });
      res.status(201).json(updated);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Order not found' });
    }
  });

  router.delete('/admin/orders/:orderId', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { orderId } = req.params;
    const snap = store.snapshot();
    const targetOrder = snap.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!targetOrder) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const targetSubs = snap.subOrders.filter((s) => s.orderId === targetOrder.id);
    const hasFinancialActivity =
      targetOrder.paymentStatus === 'PAID' ||
      targetOrder.paymentStatus === 'PARTIAL_PAID' ||
      targetOrder.paymentStatus === 'REFUNDED' ||
      (targetOrder.paidAmountBdt ?? 0) > 0 ||
      targetSubs.some((s) =>
        ['SHIPPED', 'DELIVERED', 'RETURN_REQUESTED', 'REFUNDED'].includes(s.status)
      );
    // B11: Preserve accounting & audit integrity — paid/fulfilled orders cannot be hard-deleted
    if (hasFinancialActivity) {
      res.status(409).json({
        error:
          'Paid, shipped, delivered, or refunded orders cannot be hard-deleted to preserve accounting audit trails. Use cancellation or refund workflows instead.',
      });
      return;
    }

    const deleted = store.mutate((draft) => cascadeDeleteOrder(draft, orderId));
    if (!deleted) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    audit(req, 'DELETE', 'order', `Deleted unpaid order ${orderId}`, orderId);
    res.json({ deleted: true, id: orderId });
  });

  // ---------------------------------------------------------------------------
  // PRODUCTS — Full Edit (including relational tags/topics) & Cascading Delete
  // ---------------------------------------------------------------------------
  router.put('/admin/products/:productId', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { productId } = req.params;
    const body = req.body as {
      productType?: ProductType;
      slug?: string;
      titleEn?: string;
      titleBn?: string;
      subtitleEn?: string;
      subtitleBn?: string;
      descriptionEn?: string;
      descriptionBn?: string;
      categorySlug?: string;
      categoryEn?: string;
      categoryBn?: string;
      originEn?: string;
      originBn?: string;
      sellerId?: string;
      imageUrl?: string | null;
      active?: boolean;
      priceBdt?: number;
      compareAtBdt?: number | null;
      stock?: number;
      sku?: string;
      variantLabelEn?: string;
      weightGrams?: number;
      tagIds?: string[];
      topicIds?: string[];
      brandId?: string | null;
      attributeIds?: string[];
      sizeGuideId?: string | null;
      keywords?: string[];
      bookMeta?: ProductRecord['bookMeta'];
      digitalMeta?: ProductRecord['digitalMeta'];
      physicalMeta?: ProductRecord['physicalMeta'];
      pageLayout?: ProductPageLayout;
      landingConfig?: ProductLandingConfig | null;
      variants?: Array<Partial<ProductVariant>>;
    };

    if (body.imageUrl !== undefined && !isSafeMediaUrl(body.imageUrl)) {
      res.status(400).json({ error: 'Invalid image URL scheme' });
      return;
    }

    try {
      let changedSlug: { from: string; to: string; id: string } | null = null;
      const updated = store.mutate((draft) => {
        const product = draft.products.find((p) => p.id === productId);
        if (!product) throw new Error('Product not found');

        const oldSlug = product.slug;
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid product slug');
          if (draft.products.some((p) => p.id !== productId && p.slug === nextSlug)) {
            throw new Error(`Product slug "${nextSlug}" already exists`);
          }
          product.slug = nextSlug;
          if (oldSlug && oldSlug !== nextSlug) {
            changedSlug = { from: oldSlug, to: nextSlug, id: product.id };
          }
        }
        if (typeof body.titleEn === 'string' && body.titleEn.trim().length >= 2) {
          product.titleEn = body.titleEn.trim();
        }
        if (typeof body.titleBn === 'string') {
          product.titleBn = body.titleBn.trim() || product.titleEn;
        }
        if (typeof body.subtitleEn === 'string') product.subtitleEn = body.subtitleEn.trim();
        if (typeof body.subtitleBn === 'string') product.subtitleBn = body.subtitleBn.trim();
        if (typeof body.descriptionEn === 'string') {
          product.descriptionEn = body.descriptionEn.includes('<')
            ? sanitizeRichTextHtml(body.descriptionEn)
            : body.descriptionEn.trim();
        }
        if (typeof body.descriptionBn === 'string') {
          product.descriptionBn = body.descriptionBn.includes('<')
            ? sanitizeRichTextHtml(body.descriptionBn)
            : body.descriptionBn.trim();
        }
        if (typeof body.originEn === 'string') product.originEn = body.originEn.trim();
        if (typeof body.originBn === 'string') product.originBn = body.originBn.trim();
        if (typeof body.categorySlug === 'string' && body.categorySlug.trim()) {
          product.categorySlug = normalizeSlug(body.categorySlug);
        }
        if (typeof body.categoryEn === 'string' && body.categoryEn.trim()) {
          product.categoryEn = body.categoryEn.trim();
        }
        if (typeof body.categoryBn === 'string' && body.categoryBn.trim()) {
          product.categoryBn = body.categoryBn.trim();
        }
        if (body.sellerId) {
          const seller = draft.sellers.find((s) => s.id === body.sellerId);
          if (!seller) throw new Error('Selected vendor not found');
          product.sellerId = seller.id;
          product.sellerName = seller.storeName;
        }
        if (body.imageUrl !== undefined) {
          product.imageUrl = body.imageUrl ? body.imageUrl.trim() : null;
        }
        if (typeof body.active === 'boolean') {
          product.active = body.active;
        }
        if (body.productType === 'book' || body.productType === 'digital' || body.productType === 'physical') {
          product.productType = body.productType;
        }
        if (body.pageLayout !== undefined) {
          product.pageLayout = normalizeProductPageLayout(body.pageLayout);
        }
        if (body.landingConfig === null) {
          delete product.landingConfig;
        } else if (body.landingConfig !== undefined) {
          const sanitizedLanding = sanitizeProductLandingConfig(body.landingConfig);
          if (sanitizedLanding) {
            product.landingConfig = sanitizedLanding;
          } else {
            delete product.landingConfig;
          }
        }

        // Full multi-variant matrix preservation (Unified Product Editor)
        if (Array.isArray(body.variants) && body.variants.length > 0) {
          const existingById = new Map(product.variants.map((v) => [v.id, v]));
          const nextVariants: ProductVariant[] = [];
          const seenSkus = new Set<string>();

          for (let i = 0; i < body.variants.length; i++) {
            const incoming = body.variants[i];
            const prev = incoming.id ? existingById.get(incoming.id) : undefined;
            const id = prev?.id || (typeof incoming.id === 'string' && incoming.id.trim() ? incoming.id.trim() : `var-${Date.now().toString(36)}-${i}`);
            const priceBdt =
              typeof incoming.priceBdt === 'number' && Number.isFinite(incoming.priceBdt) && incoming.priceBdt > 0
                ? Math.round(incoming.priceBdt)
                : prev?.priceBdt ?? 100;
            const rawSku = (incoming.sku || prev?.sku || `${product.slug.slice(0, 12)}-${i + 1}`)
              .trim()
              .toUpperCase();
            const sku = seenSkus.has(rawSku) ? `${rawSku}-${i + 1}` : rawSku;
            seenSkus.add(sku);
            const reservedStock = prev?.reservedStock ?? 0;
            const requestedStock =
              typeof incoming.stock === 'number' && Number.isFinite(incoming.stock) && incoming.stock >= 0
                ? Math.round(incoming.stock)
                : prev?.stock ?? 0;
            const safeStock = Math.max(requestedStock, reservedStock);
            const labelEn = (incoming.labelEn || prev?.labelEn || 'Standard').trim();
            const labelBn = (incoming.labelBn || prev?.labelBn || labelEn).trim();
            const nextVar: ProductVariant = {
              ...(prev || {}),
              id,
              sku,
              labelEn,
              labelBn,
              priceBdt,
              stock: safeStock,
              reservedStock,
              weightGrams:
                typeof incoming.weightGrams === 'number' && incoming.weightGrams >= 0
                  ? Math.round(incoming.weightGrams)
                  : prev?.weightGrams ?? 0,
              fulfillmentMode: incoming.fulfillmentMode || prev?.fulfillmentMode,
              formatKind: incoming.formatKind || prev?.formatKind,
              unlimitedStock: incoming.unlimitedStock ?? prev?.unlimitedStock,
              downloadFileName: incoming.downloadFileName ?? prev?.downloadFileName,
            };
            if (
              typeof incoming.compareAtBdt === 'number' &&
              Number.isFinite(incoming.compareAtBdt) &&
              incoming.compareAtBdt > priceBdt
            ) {
              nextVar.compareAtBdt = Math.round(incoming.compareAtBdt);
            } else {
              delete nextVar.compareAtBdt;
            }
            nextVar.fulfillmentMode = getVariantFulfillmentMode(product, nextVar);
            nextVar.formatKind = getVariantFormatKind(product, nextVar);
            nextVar.unlimitedStock = isVariantUnlimitedStock(product, nextVar);
            if (nextVar.fulfillmentMode === 'digital') {
              nextVar.weightGrams = 0;
              nextVar.downloadFileName = sanitizeDownloadFilename(nextVar.downloadFileName || `${product.slug}.txt`);
            }
            nextVariants.push(nextVar);
          }

          // Never drop an existing variant that still holds active reserved stock
          const nextIdSet = new Set(nextVariants.map((v) => v.id));
          for (const prev of product.variants) {
            if (!nextIdSet.has(prev.id) && (prev.reservedStock ?? 0) > 0) {
              throw new Error(
                `Cannot remove variant "${prev.labelEn}" (${prev.sku}) while ${prev.reservedStock} unit(s) are reserved in active checkouts.`
              );
            }
          }
          product.variants = nextVariants;
        } else {
          // Legacy single-variant fallback (updates primary variant without dropping sibling variants)
          const v0 = product.variants[0];
          if (v0) {
            if (typeof body.priceBdt === 'number' && Number.isFinite(body.priceBdt) && body.priceBdt > 0) {
              v0.priceBdt = Math.round(body.priceBdt);
            }
            if (body.compareAtBdt === null) {
              delete v0.compareAtBdt;
            } else if (typeof body.compareAtBdt === 'number' && body.compareAtBdt > v0.priceBdt) {
              v0.compareAtBdt = Math.round(body.compareAtBdt);
            }
            if (typeof body.stock === 'number' && Number.isFinite(body.stock) && body.stock >= 0) {
              v0.stock = Math.max(Math.round(body.stock), v0.reservedStock ?? 0);
            }
            if (typeof body.sku === 'string' && body.sku.trim()) {
              v0.sku = body.sku.trim().toUpperCase();
            }
            if (typeof body.variantLabelEn === 'string' && body.variantLabelEn.trim()) {
              v0.labelEn = body.variantLabelEn.trim();
            }
            if (typeof body.weightGrams === 'number' && body.weightGrams >= 0) {
              v0.weightGrams = Math.round(body.weightGrams);
            }
            v0.fulfillmentMode = getVariantFulfillmentMode(product, v0);
            v0.formatKind = getVariantFormatKind(product, v0);
            v0.unlimitedStock = isVariantUnlimitedStock(product, v0);
            if (v0.fulfillmentMode === 'digital') {
              v0.weightGrams = 0;
              v0.downloadFileName = sanitizeDownloadFilename(v0.downloadFileName || `${product.slug}.txt`);
            }
          }
        }

        if (body.bookMeta && getProductType(product) === 'book') {
          product.bookMeta = {
            ...product.bookMeta,
            ...body.bookMeta,
            authorSlug: normalizeSlug(body.bookMeta.authorSlug || body.bookMeta.authorName || 'author'),
            publisherSlug: normalizeSlug(body.bookMeta.publisherSlug || body.bookMeta.publisherName || 'publisher'),
          };
        }
        if (body.digitalMeta && (getProductType(product) === 'digital' || getProductType(product) === 'book')) {
          product.digitalMeta = {
            ...product.digitalMeta,
            ...body.digitalMeta,
            downloadFileName: sanitizeDownloadFilename(body.digitalMeta.downloadFileName || `${product.slug}.txt`),
          };
        }
        if (body.physicalMeta && getProductType(product) === 'physical') {
          product.physicalMeta = {
            ...product.physicalMeta,
            ...body.physicalMeta,
          };
        }

        // Sync relational tags & keywords
        if (Array.isArray(body.tagIds)) {
          const validTags = new Set(draft.tags.map((t) => t.id));
          product.tagIds = uniqueValidIds(body.tagIds, validTags);
          const tagSlugs = draft.tags
            .filter((t) => product.tagIds?.includes(t.id))
            .flatMap((t) => [t.slug, t.nameEn.toLowerCase(), t.nameBn]);
          const baseKeywords = Array.isArray(body.keywords) ? uniqueStrings(body.keywords) : product.keywords;
          product.keywords = Array.from(new Set([...baseKeywords, ...tagSlugs]));
        } else if (Array.isArray(body.keywords)) {
          product.keywords = uniqueStrings(body.keywords);
        }

        // Sync relational topics bidirectionally
        if (Array.isArray(body.topicIds)) {
          const validTopics = new Set(draft.topics.map((t) => t.id));
          product.topicIds = uniqueValidIds(body.topicIds, validTopics);
          for (const topic of draft.topics) {
            const shouldLink = product.topicIds.includes(topic.id);
            const hasLink = topic.productIds.includes(product.id);
            if (shouldLink && !hasLink) {
              topic.productIds.push(product.id);
            } else if (!shouldLink && hasLink) {
              topic.productIds = topic.productIds.filter((pid) => pid !== product.id);
            }
          }
        }

        // Sync relational brand, attributes & size guide
        if (body.brandId !== undefined) {
          product.brandId =
            body.brandId && draft.brands.some((b) => b.id === body.brandId) ? body.brandId : null;
        }
        if (Array.isArray(body.attributeIds)) {
          const validAttrs = new Set(draft.attributes.map((a) => a.id));
          product.attributeIds = uniqueValidIds(body.attributeIds, validAttrs);
        }
        if (body.sizeGuideId !== undefined) {
          product.sizeGuideId =
            body.sizeGuideId && draft.sizeGuides.some((sg) => sg.id === body.sizeGuideId)
              ? body.sizeGuideId
              : null;
        }

        return product;
      });
      if (changedSlug) {
        const pim = new PimRepository(store.sql);
        const slugChange = changedSlug as { from: string; to: string; id: string };
        pim.upsertCatalogRedirect({
          id: generateSecureId('redir'),
          entityType: 'PRODUCT',
          entityId: slugChange.id,
          sourcePath: `/product/${slugChange.from}`,
          targetPath: `/product/${slugChange.to}`,
          statusCode: 301,
        });
      }
      cache.invalidatePrefix('catalog:');
      res.json({ product: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update product';
      const status = /reserved in active checkouts/i.test(msg) ? 409 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.delete('/admin/products/:productId', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { productId } = req.params;
    const deleted = store.mutate((draft) => {
      const ok = cascadeDeleteProduct(draft, productId);
      if (ok) cleanupProductCatalogRelations(draft, productId);
      return ok;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    audit(req, 'DELETE', 'product', `Deleted product ${productId}`, productId);
    res.json({ deleted: true, id: productId });
  });

  // ---------------------------------------------------------------------------
  // CUSTOMERS — Add, Edit, Delete
  // ---------------------------------------------------------------------------
  router.post('/admin/customers', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<CustomerRecord>;
    if (!body.name?.trim() || body.name.trim().length < 2) {
      res.status(400).json({ error: 'Customer name is required (at least 2 characters)' });
      return;
    }
    const phoneCheck = validateBdPhone(body.phone || '');
    if (!phoneCheck.valid) {
      res.status(400).json({ error: 'Valid 11-digit Bangladesh phone is required (e.g. 017XXXXXXXX)' });
      return;
    }
    try {
      const created = store.mutate((draft) => {
        if (draft.customers.some((c) => c.phone === phoneCheck.normalized)) {
          throw new Error('A customer with this phone number already exists');
        }
        const nowIso = new Date().toISOString();
        const customer: CustomerRecord = {
          id: `cust-${Date.now().toString(36)}`,
          name: body.name!.trim(),
          phone: phoneCheck.normalized,
          email: (body.email || '').trim(),
          division: (body.division || 'Dhaka Metro').trim(),
          address: (body.address || '').trim(),
          notes: (body.notes || '').trim(),
          status: body.status && ALLOWED_CUSTOMER_STATUSES.has(body.status) ? body.status : 'ACTIVE',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.customers.unshift(customer);
        return customer;
      });
      audit(req, 'CREATE', 'customer', `Added customer ${created.phone}`, created.id);
      res.status(201).json({ customer: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create customer' });
    }
  });

  router.patch('/admin/customers/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<CustomerRecord>;
    try {
      const updated = store.mutate((draft) => {
        const cust = draft.customers.find((c) => c.id === id);
        if (!cust) throw new Error('Customer not found');
        if (typeof body.name === 'string' && body.name.trim().length >= 2) cust.name = body.name.trim();
        if (typeof body.phone === 'string' && body.phone.trim()) {
          const phoneCheck = validateBdPhone(body.phone);
          if (!phoneCheck.valid) throw new Error('Invalid Bangladesh phone number');
          if (draft.customers.some((c) => c.id !== id && c.phone === phoneCheck.normalized)) {
            throw new Error('Another customer already uses this phone number');
          }
          cust.phone = phoneCheck.normalized;
        }
        if (typeof body.email === 'string') cust.email = body.email.trim();
        if (typeof body.division === 'string' && body.division.trim()) cust.division = body.division.trim();
        if (typeof body.address === 'string') cust.address = body.address.trim();
        if (typeof body.notes === 'string') cust.notes = body.notes.trim();
        if (body.status && ALLOWED_CUSTOMER_STATUSES.has(body.status)) cust.status = body.status;
        cust.updatedAt = new Date().toISOString();
        return cust;
      });
      if (updated.status === 'BLOCKED') {
        store.sql.bumpTokenVersion('CUSTOMER', updated.phone);
      }
      audit(req, 'UPDATE', 'customer', `Updated customer ${updated.phone} (${updated.status})`, updated.id);
      res.json({ customer: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update customer' });
    }
  });

  router.delete('/admin/customers/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const existing = store.snapshot().customers.find((c) => c.id === req.params.id);
    const deleted = store.mutate((draft) => {
      const ok = cascadeDeleteCustomer(draft, req.params.id);
      if (ok && existing) {
        // C15: Purge orphaned password credentials so deleted customer accounts cannot log in
        draft.customerCredentials = draft.customerCredentials.filter(
          (cred) => cred.customerPhone !== existing.phone
        );
      }
      return ok;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Customer not found' });
      return;
    }
    if (existing) {
      store.sql.bumpTokenVersion('CUSTOMER', existing.phone);
    }
    audit(req, 'DELETE', 'customer', `Deleted customer ${req.params.id}`, req.params.id);
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // TAGS — Add, Edit, Delete (Relational)
  // ---------------------------------------------------------------------------
  router.post('/admin/tags', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<TagRecord>;
    if (!body.nameEn?.trim() && !body.nameBn?.trim()) {
      res.status(400).json({ error: 'Tag name is required' });
      return;
    }
    try {
      const created = store.mutate((draft) => {
        const slug = normalizeSlug(body.slug || body.nameEn || body.nameBn || '');
        if (!slug) throw new Error('Valid slug is required');
        if (draft.tags.some((t) => t.slug === slug)) throw new Error(`Tag slug "${slug}" already exists`);
        const nowIso = new Date().toISOString();
        const tag: TagRecord = {
          id: `tag-${Date.now().toString(36)}`,
          slug,
          nameEn: (body.nameEn || body.nameBn || '').trim(),
          nameBn: (body.nameBn || body.nameEn || '').trim(),
          descriptionEn: (body.descriptionEn || '').trim(),
          descriptionBn: (body.descriptionBn || '').trim(),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.tags.unshift(tag);
        return tag;
      });
      res.status(201).json({ tag: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create tag' });
    }
  });

  router.patch('/admin/tags/:id', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<TagRecord>;
    try {
      const updated = store.mutate((draft) => {
        const tag = draft.tags.find((t) => t.id === id);
        if (!tag) throw new Error('Tag not found');
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid tag slug');
          if (draft.tags.some((t) => t.id !== id && t.slug === nextSlug)) {
            throw new Error(`Tag slug "${nextSlug}" already exists`);
          }
          tag.slug = nextSlug;
        }
        if (typeof body.nameEn === 'string' && body.nameEn.trim()) tag.nameEn = body.nameEn.trim();
        if (typeof body.nameBn === 'string' && body.nameBn.trim()) tag.nameBn = body.nameBn.trim();
        if (typeof body.descriptionEn === 'string') tag.descriptionEn = body.descriptionEn.trim();
        if (typeof body.descriptionBn === 'string') tag.descriptionBn = body.descriptionBn.trim();
        tag.updatedAt = new Date().toISOString();
        return tag;
      });
      res.json({ tag: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update tag' });
    }
  });

  router.delete('/admin/tags/:id', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => cascadeDeleteTag(draft, req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Tag not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // TOPICS — Add, Edit, Delete (Relational with Products, Categories & Tags)
  // ---------------------------------------------------------------------------
  router.post('/admin/topics', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<TopicRecord>;
    if (!body.titleEn?.trim() && !body.titleBn?.trim()) {
      res.status(400).json({ error: 'Topic title is required' });
      return;
    }
    try {
      const created = store.mutate((draft) => {
        const slug = normalizeSlug(body.slug || body.titleEn || body.titleBn || '');
        if (!slug) throw new Error('Valid slug is required');
        if (draft.topics.some((t) => t.slug === slug)) throw new Error(`Topic slug "${slug}" already exists`);
        const validTags = new Set(draft.tags.map((t) => t.id));
        const validProds = new Set(draft.products.map((p) => p.id));
        const nowIso = new Date().toISOString();
        const topic: TopicRecord = {
          id: `topic-${Date.now().toString(36)}`,
          slug,
          titleEn: (body.titleEn || body.titleBn || '').trim(),
          titleBn: (body.titleBn || body.titleEn || '').trim(),
          descEn: (body.descEn || '').trim(),
          descBn: (body.descBn || '').trim(),
          categorySlugs: uniqueStrings(body.categorySlugs).map(normalizeSlug).filter(Boolean),
          tagIds: uniqueValidIds(body.tagIds, validTags),
          productIds: uniqueValidIds(body.productIds, validProds),
          featured: Boolean(body.featured),
          status: body.status === 'DRAFT' ? 'DRAFT' : 'ACTIVE',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.topics.unshift(topic);
        return topic;
      });
      res.status(201).json({ topic: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create topic' });
    }
  });

  router.patch('/admin/topics/:id', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<TopicRecord>;
    try {
      const updated = store.mutate((draft) => {
        const topic = draft.topics.find((t) => t.id === id);
        if (!topic) throw new Error('Topic not found');
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid topic slug');
          if (draft.topics.some((t) => t.id !== id && t.slug === nextSlug)) {
            throw new Error(`Topic slug "${nextSlug}" already exists`);
          }
          topic.slug = nextSlug;
        }
        if (typeof body.titleEn === 'string' && body.titleEn.trim()) topic.titleEn = body.titleEn.trim();
        if (typeof body.titleBn === 'string' && body.titleBn.trim()) topic.titleBn = body.titleBn.trim();
        if (typeof body.descEn === 'string') topic.descEn = body.descEn.trim();
        if (typeof body.descBn === 'string') topic.descBn = body.descBn.trim();
        if (Array.isArray(body.categorySlugs)) {
          topic.categorySlugs = uniqueStrings(body.categorySlugs).map(normalizeSlug).filter(Boolean);
        }
        if (Array.isArray(body.tagIds)) {
          topic.tagIds = uniqueValidIds(body.tagIds, new Set(draft.tags.map((t) => t.id)));
        }
        if (Array.isArray(body.productIds)) {
          topic.productIds = uniqueValidIds(body.productIds, new Set(draft.products.map((p) => p.id)));
        }
        if (typeof body.featured === 'boolean') topic.featured = body.featured;
        if (body.status === 'ACTIVE' || body.status === 'DRAFT') topic.status = body.status;
        topic.updatedAt = new Date().toISOString();
        return topic;
      });
      res.json({ topic: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update topic' });
    }
  });

  router.delete('/admin/topics/:id', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => cascadeDeleteTopic(draft, req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Topic not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // EVENTS — Add, Edit, Delete (Relational with Products, Categories & Offer)
  // ---------------------------------------------------------------------------
  router.post('/admin/events', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<EventRecord>;
    if (!body.titleEn?.trim() && !body.titleBn?.trim()) {
      res.status(400).json({ error: 'Event title is required' });
      return;
    }
    if (body.image && !isSafeMediaUrl(body.image)) {
      res.status(400).json({ error: 'Invalid event image URL' });
      return;
    }
    try {
      const created = store.mutate((draft) => {
        const slug = normalizeSlug(body.slug || body.titleEn || body.titleBn || '');
        if (!slug) throw new Error('Valid slug is required');
        if (draft.events.some((e) => e.slug === slug)) throw new Error(`Event slug "${slug}" already exists`);
        const validProds = new Set(draft.products.map((p) => p.id));
        const validOfferId =
          body.offerId && draft.offers.some((o) => o.id === body.offerId) ? body.offerId : null;
        const nowIso = new Date().toISOString();
        const event: EventRecord = {
          id: `event-${Date.now().toString(36)}`,
          slug,
          kickerEn: (body.kickerEn || 'BahariMart Campaign').trim(),
          kickerBn: (body.kickerBn || body.kickerEn || 'বাহারিমার্ট ক্যাম্পেইন').trim(),
          titleEn: (body.titleEn || body.titleBn || '').trim(),
          titleBn: (body.titleBn || body.titleEn || '').trim(),
          descEn: (body.descEn || '').trim(),
          descBn: (body.descBn || '').trim(),
          ctaEn: (body.ctaEn || 'Explore Event').trim(),
          ctaBn: (body.ctaBn || 'ইভেন্ট দেখুন').trim(),
          dateLabelEn: (body.dateLabelEn || 'Active Campaign').trim(),
          dateLabelBn: (body.dateLabelBn || 'চলমান ক্যাম্পেইন').trim(),
          startsAt: body.startsAt || null,
          endsAt: body.endsAt || null,
          image: (body.image || '/src/assets/images/hero_bahari_editorial_1796528093056.jpg').trim(),
          imageAlt: (body.imageAlt || body.titleEn || 'BahariMart Event').trim(),
          categorySlugs: uniqueStrings(body.categorySlugs).map(normalizeSlug).filter(Boolean),
          productIds: uniqueValidIds(body.productIds, validProds),
          offerId: validOfferId,
          featuredOnHero: body.featuredOnHero !== false,
          status: body.status === 'DRAFT' ? 'DRAFT' : 'ACTIVE',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.events.unshift(event);
        return event;
      });
      res.status(201).json({ event: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create event' });
    }
  });

  router.patch('/admin/events/:id', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<EventRecord>;
    if (body.image !== undefined && !isSafeMediaUrl(body.image)) {
      res.status(400).json({ error: 'Invalid event image URL' });
      return;
    }
    try {
      const updated = store.mutate((draft) => {
        const ev = draft.events.find((e) => e.id === id);
        if (!ev) throw new Error('Event not found');
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid event slug');
          if (draft.events.some((e) => e.id !== id && e.slug === nextSlug)) {
            throw new Error(`Event slug "${nextSlug}" already exists`);
          }
          ev.slug = nextSlug;
        }
        if (typeof body.kickerEn === 'string') ev.kickerEn = body.kickerEn.trim();
        if (typeof body.kickerBn === 'string') ev.kickerBn = body.kickerBn.trim();
        if (typeof body.titleEn === 'string' && body.titleEn.trim()) ev.titleEn = body.titleEn.trim();
        if (typeof body.titleBn === 'string' && body.titleBn.trim()) ev.titleBn = body.titleBn.trim();
        if (typeof body.descEn === 'string') ev.descEn = body.descEn.trim();
        if (typeof body.descBn === 'string') ev.descBn = body.descBn.trim();
        if (typeof body.ctaEn === 'string') ev.ctaEn = body.ctaEn.trim();
        if (typeof body.ctaBn === 'string') ev.ctaBn = body.ctaBn.trim();
        if (typeof body.dateLabelEn === 'string') ev.dateLabelEn = body.dateLabelEn.trim();
        if (typeof body.dateLabelBn === 'string') ev.dateLabelBn = body.dateLabelBn.trim();
        if (body.startsAt !== undefined) ev.startsAt = body.startsAt || null;
        if (body.endsAt !== undefined) ev.endsAt = body.endsAt || null;
        if (typeof body.image === 'string' && body.image.trim()) ev.image = body.image.trim();
        if (typeof body.imageAlt === 'string') ev.imageAlt = body.imageAlt.trim();
        if (Array.isArray(body.categorySlugs)) {
          ev.categorySlugs = uniqueStrings(body.categorySlugs).map(normalizeSlug).filter(Boolean);
        }
        if (Array.isArray(body.productIds)) {
          ev.productIds = uniqueValidIds(body.productIds, new Set(draft.products.map((p) => p.id)));
        }
        if (body.offerId !== undefined) {
          ev.offerId =
            body.offerId && draft.offers.some((o) => o.id === body.offerId) ? body.offerId : null;
        }
        if (typeof body.featuredOnHero === 'boolean') ev.featuredOnHero = body.featuredOnHero;
        if (body.status === 'ACTIVE' || body.status === 'DRAFT') ev.status = body.status;
        ev.updatedAt = new Date().toISOString();
        return ev;
      });
      res.json({ event: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update event' });
    }
  });

  router.delete('/admin/events/:id', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => cascadeDeleteEvent(draft, req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // OFFERS — Add, Edit, Delete (Live Checkout Engine Rules)
  // ---------------------------------------------------------------------------
  router.post('/admin/offers', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<OfferRecord>;
    const cleanCode = (body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3) {
      res.status(400).json({ error: 'Offer code must be at least 3 alphanumeric characters' });
      return;
    }
    const discountType: OfferDiscountType = body.discountType === 'PERCENT' ? 'PERCENT' : 'FIXED';
    const discountValue = Number(body.discountValue ?? 0);
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      res.status(400).json({ error: 'Discount value must be greater than 0' });
      return;
    }
    if (discountType === 'PERCENT' && discountValue > 90) {
      res.status(400).json({ error: 'Percentage discount cannot exceed 90%' });
      return;
    }
    try {
      const created = store.mutate((draft) => {
        if (draft.offers.some((o) => o.code.toUpperCase() === cleanCode)) {
          throw new Error(`Offer code "${cleanCode}" already exists`);
        }
        const nowIso = new Date().toISOString();
        const validProds = new Set(draft.products.map((p) => p.id));
        const validEventId =
          body.eventId && draft.events.some((e) => e.id === body.eventId) ? body.eventId : null;
        const offer: OfferRecord = {
          id: `offer-${Date.now().toString(36)}`,
          code: cleanCode,
          titleEn: (body.titleEn || body.titleBn || cleanCode).trim(),
          titleBn: (body.titleBn || body.titleEn || cleanCode).trim(),
          descriptionEn: (body.descriptionEn || '').trim(),
          descriptionBn: (body.descriptionBn || '').trim(),
          discountType,
          discountValue: Math.round(discountValue),
          minOrderBdt: Math.max(0, Math.round(Number(body.minOrderBdt ?? 0))),
          maxDiscountBdt:
            body.maxDiscountBdt !== null && body.maxDiscountBdt !== undefined && Number(body.maxDiscountBdt) > 0
              ? Math.round(Number(body.maxDiscountBdt))
              : null,
          appliesToProductType:
            body.appliesToProductType === 'book' ||
            body.appliesToProductType === 'digital' ||
            body.appliesToProductType === 'physical'
              ? body.appliesToProductType
              : 'all',
          productIds: uniqueValidIds(body.productIds, validProds),
          eventId: validEventId,
          startsAt: body.startsAt || null,
          endsAt: body.endsAt || null,
          usageLimit:
            body.usageLimit !== null && body.usageLimit !== undefined && Number(body.usageLimit) > 0
              ? Math.round(Number(body.usageLimit))
              : null,
          usageCount: 0,
          active: body.active !== false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.offers.unshift(offer);
        return offer;
      });
      res.status(201).json({ offer: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create offer' });
    }
  });

  router.patch('/admin/offers/:id', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<OfferRecord>;
    try {
      const updated = store.mutate((draft) => {
        const offer = draft.offers.find((o) => o.id === id);
        if (!offer) throw new Error('Offer not found');
        if (typeof body.code === 'string' && body.code.trim()) {
          const cleanCode = body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
          if (cleanCode.length < 3) throw new Error('Offer code must be at least 3 characters');
          if (draft.offers.some((o) => o.id !== id && o.code.toUpperCase() === cleanCode)) {
            throw new Error(`Offer code "${cleanCode}" already exists`);
          }
          offer.code = cleanCode;
        }
        if (typeof body.titleEn === 'string' && body.titleEn.trim()) offer.titleEn = body.titleEn.trim();
        if (typeof body.titleBn === 'string' && body.titleBn.trim()) offer.titleBn = body.titleBn.trim();
        if (typeof body.descriptionEn === 'string') offer.descriptionEn = body.descriptionEn.trim();
        if (typeof body.descriptionBn === 'string') offer.descriptionBn = body.descriptionBn.trim();
        if (body.discountType === 'FIXED' || body.discountType === 'PERCENT') {
          offer.discountType = body.discountType;
        }
        if (typeof body.discountValue === 'number' && Number.isFinite(body.discountValue) && body.discountValue > 0) {
          if (offer.discountType === 'PERCENT' && body.discountValue > 90) {
            throw new Error('Percentage discount cannot exceed 90%');
          }
          offer.discountValue = Math.round(body.discountValue);
        }
        if (typeof body.minOrderBdt === 'number' && Number.isFinite(body.minOrderBdt) && body.minOrderBdt >= 0) {
          offer.minOrderBdt = Math.round(body.minOrderBdt);
        }
        if (body.maxDiscountBdt !== undefined) {
          offer.maxDiscountBdt =
            body.maxDiscountBdt !== null && Number(body.maxDiscountBdt) > 0
              ? Math.round(Number(body.maxDiscountBdt))
              : null;
        }
        if (
          body.appliesToProductType === 'all' ||
          body.appliesToProductType === 'book' ||
          body.appliesToProductType === 'digital' ||
          body.appliesToProductType === 'physical'
        ) {
          offer.appliesToProductType = body.appliesToProductType;
        }
        if (Array.isArray(body.productIds)) {
          offer.productIds = uniqueValidIds(body.productIds, new Set(draft.products.map((p) => p.id)));
        }
        if (body.eventId !== undefined) {
          offer.eventId =
            body.eventId && draft.events.some((e) => e.id === body.eventId) ? body.eventId : null;
        }
        if (body.startsAt !== undefined) offer.startsAt = body.startsAt || null;
        if (body.endsAt !== undefined) offer.endsAt = body.endsAt || null;
        if (body.usageLimit !== undefined) {
          offer.usageLimit =
            body.usageLimit !== null && Number(body.usageLimit) > 0
              ? Math.round(Number(body.usageLimit))
              : null;
        }
        if (typeof body.active === 'boolean') offer.active = body.active;
        offer.updatedAt = new Date().toISOString();
        return offer;
      });
      res.json({ offer: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update offer' });
    }
  });

  router.delete('/admin/offers/:id', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => cascadeDeleteOffer(draft, req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Offer not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // POSTS — Add, Edit, Delete (Relational with Tags, Topics & Products)
  // ---------------------------------------------------------------------------
  router.post('/admin/posts', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<PostRecord>;
    if (!body.titleEn?.trim() && !body.titleBn?.trim()) {
      res.status(400).json({ error: 'Post title is required' });
      return;
    }
    if (body.coverImage && !isSafeMediaUrl(body.coverImage)) {
      res.status(400).json({ error: 'Invalid cover image URL' });
      return;
    }
    try {
      const created = store.mutate((draft) => {
        const slug = normalizeSlug(body.slug || body.titleEn || body.titleBn || '');
        if (!slug) throw new Error('Valid slug is required');
        if (draft.posts.some((p) => p.slug === slug)) throw new Error(`Post slug "${slug}" already exists`);
        const nowIso = new Date().toISOString();
        const status = body.status === 'DRAFT' ? 'DRAFT' : 'PUBLISHED';
        const post: PostRecord = {
          id: `post-${Date.now().toString(36)}`,
          slug,
          titleEn: (body.titleEn || body.titleBn || '').trim(),
          titleBn: (body.titleBn || body.titleEn || '').trim(),
          excerptEn: (body.excerptEn || '').trim(),
          excerptBn: (body.excerptBn || '').trim(),
          contentEn: (body.contentEn || '').trim(),
          contentBn: (body.contentBn || '').trim(),
          authorName: (body.authorName || 'BahariMart Editorial').trim(),
          coverImage: body.coverImage ? body.coverImage.trim() : null,
          status,
          tagIds: uniqueValidIds(body.tagIds, new Set(draft.tags.map((t) => t.id))),
          topicIds: uniqueValidIds(body.topicIds, new Set(draft.topics.map((t) => t.id))),
          relatedProductIds: uniqueValidIds(
            body.relatedProductIds,
            new Set(draft.products.map((p) => p.id))
          ),
          publishedAt: status === 'PUBLISHED' ? nowIso : null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.posts.unshift(post);
        return post;
      });
      res.status(201).json({ post: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create post' });
    }
  });

  router.patch('/admin/posts/:id', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<PostRecord>;
    if (body.coverImage !== undefined && !isSafeMediaUrl(body.coverImage)) {
      res.status(400).json({ error: 'Invalid cover image URL' });
      return;
    }
    try {
      const updated = store.mutate((draft) => {
        const post = draft.posts.find((p) => p.id === id);
        if (!post) throw new Error('Post not found');
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid post slug');
          if (draft.posts.some((p) => p.id !== id && p.slug === nextSlug)) {
            throw new Error(`Post slug "${nextSlug}" already exists`);
          }
          post.slug = nextSlug;
        }
        if (typeof body.titleEn === 'string' && body.titleEn.trim()) post.titleEn = body.titleEn.trim();
        if (typeof body.titleBn === 'string' && body.titleBn.trim()) post.titleBn = body.titleBn.trim();
        if (typeof body.excerptEn === 'string') post.excerptEn = body.excerptEn.trim();
        if (typeof body.excerptBn === 'string') post.excerptBn = body.excerptBn.trim();
        if (typeof body.contentEn === 'string') post.contentEn = body.contentEn.trim();
        if (typeof body.contentBn === 'string') post.contentBn = body.contentBn.trim();
        if (typeof body.authorName === 'string' && body.authorName.trim()) {
          post.authorName = body.authorName.trim();
        }
        if (body.coverImage !== undefined) {
          post.coverImage = body.coverImage ? body.coverImage.trim() : null;
        }
        if (Array.isArray(body.tagIds)) {
          post.tagIds = uniqueValidIds(body.tagIds, new Set(draft.tags.map((t) => t.id)));
        }
        if (Array.isArray(body.topicIds)) {
          post.topicIds = uniqueValidIds(body.topicIds, new Set(draft.topics.map((t) => t.id)));
        }
        if (Array.isArray(body.relatedProductIds)) {
          post.relatedProductIds = uniqueValidIds(
            body.relatedProductIds,
            new Set(draft.products.map((p) => p.id))
          );
        }
        if (body.status === 'PUBLISHED' || body.status === 'DRAFT') {
          post.status = body.status;
          if (body.status === 'PUBLISHED' && !post.publishedAt) {
            post.publishedAt = new Date().toISOString();
          }
        }
        post.updatedAt = new Date().toISOString();
        return post;
      });
      res.json({ post: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update post' });
    }
  });

  router.delete('/admin/posts/:id', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => {
      const idx = draft.posts.findIndex((p) => p.id === req.params.id);
      if (idx === -1) return false;
      draft.posts.splice(idx, 1);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // PAGES — Add, Edit, Delete (Dynamic CMS Pages)
  // ---------------------------------------------------------------------------
  router.post('/admin/pages', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<PageRecord>;
    if (!body.titleEn?.trim() && !body.titleBn?.trim()) {
      res.status(400).json({ error: 'Page title is required' });
      return;
    }
    try {
      const created = store.mutate((draft) => {
        const slug = normalizeSlug(body.slug || body.titleEn || body.titleBn || '');
        if (!slug) throw new Error('Valid slug is required');
        if (draft.pages.some((p) => p.slug === slug)) throw new Error(`Page slug "${slug}" already exists`);
        const nowIso = new Date().toISOString();
        const page: PageRecord = {
          id: `page-${Date.now().toString(36)}`,
          slug,
          titleEn: (body.titleEn || body.titleBn || '').trim(),
          titleBn: (body.titleBn || body.titleEn || '').trim(),
          subtitleEn: (body.subtitleEn || '').trim(),
          subtitleBn: (body.subtitleBn || '').trim(),
          contentEn: (body.contentEn || '').trim(),
          contentBn: (body.contentBn || '').trim(),
          template: body.template && ALLOWED_PAGE_TEMPLATES.has(body.template) ? body.template : 'STANDARD',
          showInFooter: Boolean(body.showInFooter),
          status: body.status === 'DRAFT' ? 'DRAFT' : 'PUBLISHED',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.pages.unshift(page);
        return page;
      });
      res.status(201).json({ page: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create page' });
    }
  });

  router.patch('/admin/pages/:id', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<PageRecord>;
    try {
      const updated = store.mutate((draft) => {
        const page = draft.pages.find((p) => p.id === id);
        if (!page) throw new Error('Page not found');
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid page slug');
          if (draft.pages.some((p) => p.id !== id && p.slug === nextSlug)) {
            throw new Error(`Page slug "${nextSlug}" already exists`);
          }
          page.slug = nextSlug;
        }
        if (typeof body.titleEn === 'string' && body.titleEn.trim()) page.titleEn = body.titleEn.trim();
        if (typeof body.titleBn === 'string' && body.titleBn.trim()) page.titleBn = body.titleBn.trim();
        if (typeof body.subtitleEn === 'string') page.subtitleEn = body.subtitleEn.trim();
        if (typeof body.subtitleBn === 'string') page.subtitleBn = body.subtitleBn.trim();
        if (typeof body.contentEn === 'string') page.contentEn = body.contentEn.trim();
        if (typeof body.contentBn === 'string') page.contentBn = body.contentBn.trim();
        if (body.template && ALLOWED_PAGE_TEMPLATES.has(body.template)) page.template = body.template;
        if (typeof body.showInFooter === 'boolean') page.showInFooter = body.showInFooter;
        if (body.status === 'PUBLISHED' || body.status === 'DRAFT') page.status = body.status;
        page.updatedAt = new Date().toISOString();
        return page;
      });
      res.json({ page: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update page' });
    }
  });

  router.delete('/admin/pages/:id', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => {
      const idx = draft.pages.findIndex((p) => p.id === req.params.id);
      if (idx === -1) return false;
      draft.pages.splice(idx, 1);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Page not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });
}
