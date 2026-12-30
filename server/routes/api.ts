import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Router, type Request, type Response } from 'express';
import {
  getAllDivisions,
  getCityCorporationsByDistrict,
  getDistrictsByDivision,
  getThanasByCityCorporation,
  getUnionsByUpazila,
  getUpazilasByDistrict,
} from 'bangladesh-geo-data';
import {
  getProductType,
  isProductPublishable,
  isVariantUnlimitedStock,
  parseWooCommerceImport,
  parseWordPressWxrImport,
  sanitizeDownloadFilename,
  splitCartIntoVendorOrders,
  validateBdPhone,
  validateCheckoutInput,
  type CartItemInput,
  type DigitalDeliverableRecord,
  type OrderStatus,
  type PaymentMethod,
  type ProductLandingConfig,
  type ProductPageLayout,
  type ProductRecord,
  type ProductType,
  type ProductVariant,
} from '../../src/shared/commerce';
import { bdtToPoisha } from '../../src/shared/money';
import { assertOrderStatusTransition } from '../../src/shared/orderStateMachine';
import {
  normalizeProductPageLayout,
  sanitizeProductLandingConfig,
  sanitizeSafeUrl,
} from '../../src/shared/productLanding';
import { rankPublicSellers } from '../../src/shared/vendorPerformance';
import { applySubOrderInventoryTransition } from '../../src/shared/inventoryLifecycle';
import { sanitizeBdAddressSelection } from '../../src/shared/customerAutofill';
import { generateVendorOrderNumber } from '../../src/shared/orderIdFormat';
import { slugifyTag } from '../../src/shared/router';
import {
  autocompleteCatalog,
  computeDeliveryEstimateForDivision,
  queryCatalogProducts,
  type CatalogSortKey,
} from '../../src/shared/catalogDiscovery';
import {
  createAuthGuards,
  extractBearerToken,
  hashPasswordScryptAsync,
  signSessionToken,
  validatePasswordPolicy,
  verifyLiveSessionClaims,
  verifyPasswordScryptAsync,
  type AuthenticatedRequest,
} from '../auth/security';
import {
  executeAndVerifyBkashPayment,
  isPaymentGatewayConfigured,
  verifyNagadPayment,
  verifySslCommerzTransaction,
  type PaymentVerificationResult,
} from '../providers/payments';
import {
  decryptSecret,
  encryptSecret,
  generateSecureId,
  generateSecureLicenseKeyCode,
  hashOtpChallengeCode,
  sha256Hex,
  signScopedCapabilityToken,
  timingSafeStringEqual,
  verifyScopedCapabilityToken,
} from '../security/crypto';
import { asyncHandler } from './asyncHandler';
import { createTotpEnrollment, verifyTotpOrRecoveryCode } from '../security/mfa';
import { emitStructuredAuditLog } from '../security/logger';
import {
  authRateLimiter,
  orderRateLimiter,
  trackRateLimiter,
  verifyTurnstileChallenge,
} from '../security/rateLimiters';
import { OutboxWorkerService } from '../services/outboxWorkerService';
import { reconcileCodRemittance } from '../services/codRemittanceService';
import {
  assertSellerEligibleForPayout,
  reviewSellerKycProfile,
  sanitizeSellerKycForResponse,
  submitSellerKycProfile,
} from '../services/sellerKycService';
import type { CommerceStore } from '../db/store';
import type { LocalDiskStorageProvider } from '../providers/defaults';
import type {
  ICacheProvider,
  IJobQueueProvider,
  ILogisticsProvider,
  INotificationProvider,
  IPaymentProvider,
  ISearchProvider,
} from '../providers/interfaces';
import { registerAdminCrudRoutes } from './adminCrud';
import { registerCustomerRoutes } from './customerRoutes';
import {
  getSanitizedCouriersForClient,
  registerCourierRoutes,
} from './courierRoutes';
import { registerCourierDashboardRoutes } from './courierDashboardRoutes';
import { registerProductCatalogCrudRoutes } from './productCatalogCrud';
import { registerFinanceAndLogisticsRoutes } from './financeAndLogisticsRoutes';
import { registerStudioAndContentRoutes } from './studioAndContentRoutes';
import { registerMarketingAndSeoRoutes } from './marketingAndSeoRoutes';
import { registerSystemAndAccessRoutes } from './systemAndAccessRoutes';
import { registerFraudAndCheckoutRoutes } from './fraudAndCheckoutRoutes';
import { registerPimRoutes } from './pimRoutes';
import {
  buildAdminPrincipalProfile,
  registerBrandingAndProfileRoutes,
} from './brandingAndProfileRoutes';
import { normalizeBrandingSettings } from '../../src/shared/contentAndSystem';
import { PimRepository } from '../db/pimRepository';
import {
  calculatePromotionsForCart,
  computeBundleAvailabilityAndPricing,
  type PromotionEvaluationLine,
} from '../../src/shared/merchandisingEngine';
import {
  evaluatePhoneRisk,
  markIncompleteCheckoutsConverted,
} from '../../src/shared/fraudRisk';

export interface ApiDependencies {
  store: CommerceStore;
  storage: LocalDiskStorageProvider;
  cache: ICacheProvider;
  search: ISearchProvider;
  queue: IJobQueueProvider;
  payment: IPaymentProvider;
  logistics: ILogisticsProvider;
  notifications: INotificationProvider;
}

const SELLER_ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PACKED', 'CANCELLED'],
  PACKED: ['SHIPPED'],
  SHIPPED: [],
  DELIVERED: [],
  RETURN_REQUESTED: [],
  REFUNDED: [],
  CANCELLED: [],
};

export function resolveConfiguredEnvAdminPasscode(
  rawInput: string | undefined = process.env.ADMIN_PASSCODE
): { raw: string; unquoted: string } | null {
  const raw = rawInput?.trim();
  if (!raw) return null;
  const unquoted = raw.replace(/^["']|["']$/g, '').trim();
  if (!unquoted) return null;
  if (
    /^(0|false|off|none|null|undefined|my_admin_passcode|your_admin_passcode|change_me|placeholder)$/i.test(
      unquoted
    )
  ) {
    return null;
  }
  return { raw, unquoted };
}

export function createApiRouter(deps: ApiDependencies): Router {
  const router = Router();
  const { store, storage, cache, search, queue, payment, logistics, notifications } = deps;
  const { requireRole, requirePermission, requireSuperAdmin } = createAuthGuards(store);
  const pim = new PimRepository(store.sql);

  const parsePimAttributeFilters = (
    query: Request['query']
  ): Record<string, string[]> | undefined => {
    const filters: Record<string, string[]> = {};
    if (typeof query.attrs === 'string' && query.attrs.trim()) {
      try {
        const parsed = JSON.parse(query.attrs);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            const cleanKey = k.trim().toLowerCase();
            if (!cleanKey) continue;
            const vals = Array.isArray(v)
              ? v.map((x) => String(x).trim()).filter(Boolean)
              : typeof v === 'string'
                ? v.split(',').map((x) => x.trim()).filter(Boolean)
                : [];
            if (vals.length > 0) filters[cleanKey] = vals;
          }
        }
      } catch {
        // Ignore malformed JSON attrs param
      }
    }
    for (const [k, rawVal] of Object.entries(query)) {
      if (!k.startsWith('attr_')) continue;
      const attrKey = k.slice(5).trim().toLowerCase();
      if (!attrKey || typeof rawVal !== 'string') continue;
      const vals = rawVal
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (vals.length > 0) {
        filters[attrKey] = Array.from(new Set([...(filters[attrKey] || []), ...vals]));
      }
    }
    return Object.keys(filters).length > 0 ? filters : undefined;
  };

  const evaluatePimCheckoutSupport = (params: {
    db: ReturnType<CommerceStore['snapshot']>;
    items: CartItemInput[];
    division: string;
    promoCode?: string;
    paymentMethod?: string;
    customerPhone?: string | null;
  }) => {
    const { db, items, division, promoCode, paymentMethod, customerPhone } = params;
    const sellerOffers = pim.listSellerOffers();
    const offerMap = new Map(sellerOffers.map((o) => [o.id, o]));
    const productMap = new Map(db.products.map((p) => [p.id, p]));

    // 1. Validate bundle component availability & compute component reservation plan
    const bundleComponentReservations: Array<{
      bundleProductId: string;
      productId: string;
      variantId: string;
      quantity: number;
    }> = [];
    for (const item of items) {
      const qty = Math.floor(Number(item.quantity));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const bundle = pim.getBundleByProductId(item.productId);
      if (bundle) {
        const avail = computeBundleAvailabilityAndPricing({
          bundle,
          products: db.products,
          sellers: db.sellers,
        });
        if (!avail.available || avail.virtualStock < qty) {
          throw new Error(
            `Bundle "${bundle.titleEn}" does not have sufficient component stock (available: ${avail.virtualStock}).`
          );
        }
        for (const comp of avail.resolvedComponents) {
          bundleComponentReservations.push({
            bundleProductId: bundle.bundleProductId,
            productId: comp.productId,
            variantId: comp.variantId,
            quantity: comp.quantity * qty,
          });
        }
      }
    }

    // 2. Evaluate centralized PIM promotion_rules (exact same engine as Admin Eligibility Simulator)
    const promotionRules = pim.listPromotionRules();
    let externalPromoOverride:
      | {
          discountBdt: number;
          shippingDiscountBdt?: number;
          codeApplied: string | null;
          eligibleProductIds?: string[];
        }
      | undefined;
    let appliedPromotionRules: ReturnType<typeof calculatePromotionsForCart>['appliedPromotions'] = [];

    if (promotionRules.length > 0) {
      const allPavs = pim.listProductAttributeValues();
      const allCollections = pim.listCollections();
      const evalLines: PromotionEvaluationLine[] = [];
      let subtotalPoisha = 0;

      for (const item of items) {
        const prod = productMap.get(item.productId);
        const variant = prod?.variants.find((v) => v.id === item.variantId);
        if (!prod || !variant) continue;
        const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
        const offer = item.sellerOfferId ? offerMap.get(item.sellerOfferId) : undefined;
        const unitPricePoisha = offer ? offer.pricePoisha : bdtToPoisha(variant.priceBdt);
        const lineTotalPoisha = unitPricePoisha * qty;
        subtotalPoisha += lineTotalPoisha;

        const attrTokens = allPavs
          .filter(
            (v) =>
              v.productId === prod.id &&
              (v.variantId === null || v.variantId === variant.id)
          )
          .map((v) => `${v.attributeId}:${v.normalizedValue || v.rawValue}`);
        const collectionIds = allCollections
          .filter((c) => c.manualProductIds.includes(prod.id))
          .map((c) => c.id);

        evalLines.push({
          productId: prod.id,
          variantId: variant.id,
          sellerId: offer ? offer.sellerId : prod.sellerId,
          categorySlug: prod.categorySlug,
          brandId: prod.brandId ?? null,
          tagIds: prod.tagIds ?? [],
          collectionIds,
          attributeTokens: attrTokens,
          quantity: qty,
          unitPricePoisha,
          lineTotalPoisha,
        });
      }

      const cleanPhone = (customerPhone || '').trim();
      const customerUsageByPromoId = cleanPhone
        ? pim.getCustomerPromotionUsageCounts(cleanPhone)
        : {};
      const customerOrderCount = cleanPhone
        ? db.orders.filter(
            (o) =>
              o.phone === cleanPhone &&
              o.paymentStatus !== 'FAILED' &&
              o.paymentStatus !== 'REFUNDED'
          ).length
        : 0;

      const deliveryEst = computeDeliveryEstimateForDivision(
        division || 'Dhaka Metro',
        db.shippingZones
      );
      const promoSummary = calculatePromotionsForCart(promotionRules, {
        lines: evalLines,
        subtotalPoisha,
        deliveryFeePoisha: bdtToPoisha(deliveryEst.feeBdt),
        deliveryZone: division || 'Dhaka Metro',
        paymentMethod: paymentMethod || 'COD',
        couponCode: promoCode?.trim() || null,
        customerPhone: cleanPhone || null,
        customerOrderCount,
        customerUsageByPromoId,
      });

      if (promoSummary.appliedPromotions.length > 0) {
        appliedPromotionRules = promoSummary.appliedPromotions;
        const primaryCode =
          promoSummary.appliedPromotions.find((p) => p.code)?.code ||
          promoSummary.appliedPromotions[0]?.slug.toUpperCase() ||
          null;
        externalPromoOverride = {
          discountBdt: promoSummary.totalDiscountBdt,
          shippingDiscountBdt: promoSummary.totalShippingDiscountBdt,
          codeApplied: primaryCode,
        };
      }
    }

    return {
      sellerOffers,
      bundleComponentReservations,
      externalPromoOverride,
      appliedPromotionRules,
    };
  };

  const getSessionTtlSeconds = () => {
    const hours = Number(store.snapshot().systemSettings?.security?.sessionTtlHours ?? 12);
    return Math.max(1, Math.min(168, hours)) * 3600;
  };

  const getSellerPayoutHoldDays = () => {
    const raw = process.env.SELLER_PAYOUT_HOLD_DAYS;
    if (raw === undefined || raw.trim() === '') return 7;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 7;
  };

  const recordActivity = (
    req: AuthenticatedRequest,
    action: string,
    resource: string,
    summary: string,
    resourceId?: string,
    outcome: 'SUCCESS' | 'FAILURE' | 'DENIED' = 'SUCCESS'
  ) => {
    const nowIso = new Date().toISOString();
    const actorName = req.auth?.staffName || req.auth?.email || 'Store Admin';
    const actorRole = req.auth?.roleId || req.auth?.role || 'ADMIN';
    const actorId = req.auth?.staffId || req.auth?.sellerId || req.auth?.customerId || 'super-admin';
    store.appendAuditLog({
      id: generateSecureId('act'),
      actorId,
      actorName,
      actorRole,
      action,
      resource,
      resourceId,
      outcome,
      ip: req.ip || undefined,
      summary,
      at: nowIso,
    });
    emitStructuredAuditLog({
      actorId,
      actorRole,
      action,
      resource,
      resourceId,
      outcome,
      ip: req.ip || undefined,
      summary,
    });
  };

  const hasPerm = (req: AuthenticatedRequest, perm: string): boolean => {
    const perms = Array.isArray(req.auth?.permissions) ? req.auth!.permissions : [];
    return perms.includes('*') || perms.includes(perm);
  };

  // ---------------------------------------------------------------------------
  // Health & OpenAPI Documentation (MED-08: minimized public health, prod-gated docs)
  // ---------------------------------------------------------------------------
  router.get('/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
    });
  });

  router.get(
    '/admin/system/health',
    requirePermission('system.manage'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const db = store.snapshot();
      res.json({
        status: 'ok',
        service: 'baharimart-commerce-engine',
        timestamp: new Date().toISOString(),
        providers: {
          database: 'sqlite-acid-wal',
          cache: cache.driverName,
          search: search.driverName,
          queue: queue.driverName,
          payment: payment.driverName,
          logistics: logistics.driverName,
        },
        counts: {
          products: db.products.length,
          sellers: db.sellers.length,
          orders: db.orders.length,
          pendingJobs: db.jobs.filter((j) => j.status === 'PENDING').length,
          auditLogsTotal: store.sql.countAuditLogs(),
        },
        cacheStats: cache.stats(),
      });
    }
  );

  router.get('/docs', (_req: Request, res: Response) => {
    if (process.env.NODE_ENV === 'production') {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'BahariMart Headless Commerce API',
        version: '2.0.0',
        description:
          'Hardened multi-vendor REST API for BahariMart storefront, seller center, admin console, and bounded cron jobs.',
      },
      paths: {
        '/api/v1/health': { get: { summary: 'Minimal liveness probe' } },
        '/api/v1/catalog/products': { get: { summary: 'Search & paginate bilingual catalog' } },
        '/api/v1/catalog/products/{slug}': { get: { summary: 'Get product detail by slug' } },
        '/api/v1/checkout/quote': { post: { summary: 'Calculate multi-vendor split & BD delivery fee' } },
        '/api/v1/orders': { post: { summary: 'Place idempotent multi-vendor order' } },
        '/api/v1/orders/track': { get: { summary: 'Track order status & sub-order shipments' } },
        '/api/v1/orders/{orderNumber}/return': { post: { summary: 'Submit customer return request' } },
      },
    });
  });

  // ---------------------------------------------------------------------------
  // Bangladesh Hierarchical Geo Database (Division -> District -> Upazila -> Union)
  // ---------------------------------------------------------------------------
  router.get('/geo/divisions', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const items = getAllDivisions().map((d) => ({
      id: d.id,
      name: d.name,
      nameBn: d.nameBn,
    }));
    res.json({ items });
  });

  router.get('/geo/districts', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const divisionId = typeof req.query.divisionId === 'string' ? req.query.divisionId.trim() : '';
    if (!divisionId) {
      res.status(400).json({ error: 'divisionId is required' });
      return;
    }
    const items = getDistrictsByDivision(divisionId).map((d) => ({
      id: d.id,
      name: d.name,
      nameBn: d.nameBn,
    }));
    res.json({ items });
  });

  router.get('/geo/upazilas', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const districtId = typeof req.query.districtId === 'string' ? req.query.districtId.trim() : '';
    if (!districtId) {
      res.status(400).json({ error: 'districtId is required' });
      return;
    }
    const cityCorps = getCityCorporationsByDistrict(districtId).map((cc) => ({
      id: cc.id,
      name: cc.name,
      nameBn: cc.nameBn,
      kind: 'city_corp' as const,
    }));
    const upazilas = getUpazilasByDistrict(districtId).map((u) => ({
      id: u.id,
      name: u.name,
      nameBn: u.nameBn,
      kind: 'upazila' as const,
    }));
    res.json({ items: [...cityCorps, ...upazilas] });
  });

  router.get('/geo/unions', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const upazilaId = typeof req.query.upazilaId === 'string' ? req.query.upazilaId.trim() : '';
    if (!upazilaId) {
      res.status(400).json({ error: 'upazilaId is required' });
      return;
    }
    if (upazilaId.startsWith('cc-')) {
      const thanas = getThanasByCityCorporation(upazilaId).map((t) => ({
        id: t.id,
        name: t.name,
        nameBn: t.nameBn,
        kind: 'thana' as const,
      }));
      res.json({ items: thanas });
      return;
    }
    const unions = getUnionsByUpazila(upazilaId).map((u) => ({
      id: u.id,
      name: u.name,
      nameBn: u.nameBn,
      kind: 'union' as const,
      postOffice: u.postOffice || undefined,
      postalCode: u.postalCode || undefined,
    }));
    if (unions.length === 0) {
      res.json({
        items: [
          {
            id: `sadar-${upazilaId}`,
            name: 'Pourashava / Sadar',
            nameBn: 'পৌরসভা / সদর',
            kind: 'union' as const,
          },
        ],
      });
      return;
    }
    res.json({ items: unions });
  });

  // ---------------------------------------------------------------------------
  // Public Catalog & Search (Safely Cached)
  // ---------------------------------------------------------------------------
  router.get('/catalog/products', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const productTypeFilter =
      req.query.productType === 'book' ||
      req.query.productType === 'digital' ||
      req.query.productType === 'physical'
        ? req.query.productType
        : 'all';
    const brandId = typeof req.query.brandId === 'string' ? req.query.brandId : 'all';
    const brandSlug = typeof req.query.brandSlug === 'string' ? req.query.brandSlug : undefined;
    const sellerId = typeof req.query.sellerId === 'string' ? req.query.sellerId : 'all';
    const sellerSlug = typeof req.query.sellerSlug === 'string' ? req.query.sellerSlug : undefined;
    const authorSlug = typeof req.query.authorSlug === 'string' ? req.query.authorSlug : undefined;
    const publisherSlug =
      typeof req.query.publisherSlug === 'string' ? req.query.publisherSlug : undefined;
    const tagSlug = typeof req.query.tagSlug === 'string' ? req.query.tagSlug : undefined;
    const topicSlug = typeof req.query.topicSlug === 'string' ? req.query.topicSlug : undefined;
    const eventSlug = typeof req.query.eventSlug === 'string' ? req.query.eventSlug : undefined;
    const rawAttr =
      typeof req.query.attributeIds === 'string' ? req.query.attributeIds.trim() : '';
    const attributeIds = rawAttr
      ? rawAttr
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const attributeFilters = parsePimAttributeFilters(req.query);
    const minPrice =
      typeof req.query.minPrice === 'string' && req.query.minPrice.trim() !== ''
        ? Number(req.query.minPrice)
        : undefined;
    const maxPrice =
      typeof req.query.maxPrice === 'string' && req.query.maxPrice.trim() !== ''
        ? Number(req.query.maxPrice)
        : undefined;
    const minRating =
      typeof req.query.minRating === 'string' && req.query.minRating.trim() !== ''
        ? Number(req.query.minRating)
        : undefined;
    const minDiscountPct =
      typeof req.query.minDiscountPct === 'string' && req.query.minDiscountPct.trim() !== ''
        ? Number(req.query.minDiscountPct)
        : undefined;
    const sort: CatalogSortKey =
      req.query.sort === 'price_asc' ||
      req.query.sort === 'price_desc' ||
      req.query.sort === 'newest' ||
      req.query.sort === 'rating'
        ? req.query.sort
        : 'featured';
    const inStock = req.query.inStock === 'true';
    const includeFacets = req.query.includeFacets === 'true';
    const page = Number(req.query.page || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 48)));

    const attrFilterKey = attributeFilters ? JSON.stringify(attributeFilters) : '';
    const cacheKey = `catalog:list:${q}:${category}:${productTypeFilter}:${brandId}:${brandSlug || ''}:${sellerId}:${sellerSlug || ''}:${authorSlug || ''}:${publisherSlug || ''}:${tagSlug || ''}:${topicSlug || ''}:${eventSlug || ''}:${rawAttr}:${attrFilterKey}:${minPrice ?? ''}:${maxPrice ?? ''}:${minRating ?? ''}:${minDiscountPct ?? ''}:${sort}:${inStock}:${includeFacets}:${page}:${limit}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const db = store.snapshot();
    const result = queryCatalogProducts(
      {
        products: db.products,
        sellers: db.sellers,
        categories: db.categories,
        brands: db.brands,
        attributes: db.attributes,
        reviews: db.reviews,
        tags: db.tags,
        topics: db.topics,
        events: db.events,
        pimAttributeDefinitions: pim.listAttributeDefinitions(),
        pimAttributeValues: pim.listAttributeValues(),
        pimProductAttrValues: pim.listProductAttributeValues(),
        pimSellerOffers: pim.listSellerOffers(),
      },
      {
        q,
        category,
        productType: productTypeFilter,
        brandId,
        brandSlug,
        sellerId,
        sellerSlug,
        authorSlug,
        publisherSlug,
        tagSlug,
        topicSlug,
        eventSlug,
        attributeIds,
        attributeFilters,
        minPrice,
        maxPrice,
        minRating,
        minDiscountPct,
        inStockOnly: inStock,
        sort,
        page: Number.isFinite(page) ? page : 1,
        limit: Number.isFinite(limit) ? limit : 24,
        includeFacets,
      }
    );

    cache.set(cacheKey, result, 30);
    res.json(result);
  });

  router.get('/catalog/autocomplete', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=20');
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limit = Math.min(12, Math.max(1, Number(req.query.limit || 6)));
    if (!q) {
      res.json({ query: '', products: [], categories: [], brands: [], authors: [], sellers: [] });
      return;
    }
    const cacheKey = `catalog:ac:${q.toLowerCase()}:${limit}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
    const db = store.snapshot();
    const payload = autocompleteCatalog(
      {
        products: db.products,
        sellers: db.sellers,
        categories: db.categories,
        brands: db.brands,
        attributes: db.attributes,
        reviews: db.reviews,
      },
      q,
      Number.isFinite(limit) ? limit : 6
    );
    cache.set(cacheKey, payload, 20);
    res.json(payload);
  });

  router.get('/catalog/delivery-estimate', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    const division =
      typeof req.query.division === 'string' && req.query.division.trim()
        ? req.query.division.trim()
        : 'Dhaka Metro';
    const subtotalBdt =
      typeof req.query.subtotalBdt === 'string' && req.query.subtotalBdt.trim() !== ''
        ? Math.max(0, Number(req.query.subtotalBdt) || 0)
        : 0;
    const isDigitalOnly = req.query.digitalOnly === 'true';
    const db = store.snapshot();
    const estimate = computeDeliveryEstimateForDivision(
      division,
      db.shippingZones,
      subtotalBdt,
      isDigitalOnly
    );
    res.json(estimate);
  });

  // D01: Hydrate arbitrary cart SKU IDs beyond initial storefront catalog page
  router.post('/catalog/products/by-ids', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const cleanIds = Array.from(
      new Set(
        rawIds
          .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id: string) => id.trim())
      )
    ).slice(0, 100);
    if (cleanIds.length === 0) {
      res.json({ items: [] });
      return;
    }
    const idSet = new Set(cleanIds);
    const db = store.snapshot();
    const items = db.products.filter((p) => idSet.has(p.id) && isProductPublishable(p, db.sellers));
    res.json({ items });
  });

  router.get('/catalog/products/:slug', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    const slug = req.params.slug;
    const cacheKey = `catalog:detail:${slug}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const db = store.snapshot();
    const product = db.products.find((p) => p.slug === slug && isProductPublishable(p, db.sellers));
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const sellerRaw = db.sellers.find((s) => s.id === product.sellerId && s.status === 'ACTIVE');
    // HIGH-09: Never expose private seller PII or commercial terms on public product detail API
    const seller = sellerRaw
      ? {
          id: sellerRaw.id,
          slug: sellerRaw.slug,
          storeName: sellerRaw.storeName,
          storeNameBn: sellerRaw.storeNameBn,
          city: sellerRaw.city,
          verified: sellerRaw.verified,
          logoUrl: sellerRaw.logoUrl,
        }
      : undefined;
    const payload = { product, seller };
    cache.set(cacheKey, payload, 30);
    res.json(payload);
  });

  router.get('/catalog/categories', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, must-revalidate');
    const db = store.snapshot();
    const map = new Map<
      string,
      {
        id: string;
        slug: string;
        nameEn: string;
        nameBn: string;
        count: number;
        parentId: string | null;
        imageUrl: string | null;
        fromRegistry: boolean;
      }
    >();

    for (const cat of db.categories) {
      map.set(cat.slug, {
        id: cat.id,
        slug: cat.slug,
        nameEn: cat.nameEn,
        nameBn: cat.nameBn,
        count: 0,
        parentId: cat.parentId ?? null,
        imageUrl: cat.imageUrl ?? null,
        fromRegistry: true,
      });
    }

    for (const product of db.products) {
      if (!isProductPublishable(product, db.sellers)) continue;
      const existing = map.get(product.categorySlug);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(product.categorySlug, {
          id: product.categorySlug,
          slug: product.categorySlug,
          nameEn: product.categoryEn,
          nameBn: product.categoryBn,
          count: 1,
          parentId: null,
          imageUrl: null,
          fromRegistry: false,
        });
      }
    }

    // Roll up child counts so parent categories reflect products inside child categories
    const byId = new Map(Array.from(map.values()).map((c) => [c.id, c]));
    for (const cat of map.values()) {
      if (cat.parentId && cat.count > 0) {
        const parent = byId.get(cat.parentId);
        if (parent) parent.count += cat.count;
      }
    }

    res.json({
      categories: Array.from(map.values())
        .filter((c) => c.fromRegistry || c.count > 0)
        .map(({ fromRegistry: _fromRegistry, ...rest }) => rest),
    });
  });

  router.get('/catalog/sellers', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, must-revalidate');
    const db = store.snapshot();
    const publicSellers = rankPublicSellers(
      db.sellers,
      db.products,
      db.subOrders,
      db.reviews
    );
    res.json({ sellers: publicSellers });
  });

  // ---------------------------------------------------------------------------
  // Checkout Quote, Order Placement & Server-Verified Payment Flows
  // ---------------------------------------------------------------------------
  router.post('/checkout/quote', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { items, division, promoCode, paymentMethod, phone } = req.body as {
        items: CartItemInput[];
        division: string;
        promoCode?: string;
        paymentMethod?: string;
        phone?: string;
      };
      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Cart must contain at least one item' });
        return;
      }
      const db = store.snapshot();
      const enabledPaymentMethods = db.paymentGateways
        .filter((g) => g.enabled && isPaymentGatewayConfigured(g.id))
        .map((g) => g.id);
      const pimSupport = evaluatePimCheckoutSupport({
        db,
        items,
        division: division || 'Dhaka Metro',
        promoCode,
        paymentMethod,
        customerPhone: phone || null,
      });
      const quote = splitCartIntoVendorOrders(
        items,
        db.products,
        db.sellers,
        division || 'Dhaka Metro',
        promoCode,
        db.offers,
        {
          shippingZones: db.shippingZones,
          taxRules: db.taxRules,
          enabledPaymentMethods,
          sellerOffers: pimSupport.sellerOffers,
          externalPromoOverride: pimSupport.externalPromoOverride,
        }
      );
      res.json({
        ...quote,
        appliedPromotionRules: pimSupport.appliedPromotionRules,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to compute quote' });
    }
  });

  // Helper: Atomically finalize a verified online payment inside ONE SQL transaction (B03, B04, B12)
  function finalizeVerifiedOnlinePayment(
    orderNumber: string,
    verification: PaymentVerificationResult
  ): {
    ok: boolean;
    alreadyPaid?: boolean;
    error?: string;
    order?: ReturnType<CommerceStore['snapshot']>['orders'][number];
  } {
    if (!verification.verified || !verification.verifiedTrxId) {
      return { ok: false, error: verification.error || 'Payment verification failed.' };
    }

    const nowIso = new Date().toISOString();
    try {
      const outcome = store.mutateWithSqlHook((draft) => {
        const order = draft.orders.find((o) => o.orderNumber === orderNumber);
        if (!order) throw new Error('Order not found');

        const gw = draft.paymentGateways.find((g) => g.id === verification.gateway);
        const existingIntent = store.sql.findPaymentIntentByOrderOrGatewayId(orderNumber);
        const env: 'sandbox' | 'live' =
          existingIntent?.environment || (gw?.sandboxMode ? 'sandbox' : 'live');

        if (
          existingIntent &&
          existingIntent.status === 'VERIFIED' &&
          existingIntent.verifiedTrxId === verification.verifiedTrxId
        ) {
          return { alreadyPaid: true as const, order, env };
        }

        if (order.paymentStatus === 'PAID' || order.paymentStatus === 'PAID_SANDBOX') {
          return { alreadyPaid: true as const, order, env };
        }
        if (order.paymentStatus === 'REFUNDED') {
          throw new Error('Cannot verify payment for a refunded order');
        }

        // B03: Uniquely enforce trxId replay prevention inside the same SQL transaction
        if (store.sql.isVerifiedTrxUsed(verification.verifiedTrxId!, verification.gateway, env)) {
          throw new Error('Payment transaction reference has already been used.');
        }

        // B04: Sandbox verifications NEVER credit real PAID revenue or unlock commercial deliverables
        const isSandbox = env === 'sandbox';
        order.paymentStatus = isSandbox ? 'PAID_SANDBOX' : 'PAID';
        order.paidAmountBdt = order.totalPayableBdt;
        order.gatewayRef = verification.verifiedTrxId!;

        if (!isSandbox) {
          store.sql.updateOrderReservationsStatus(order.id, 'CONSUMED');

          if (Array.isArray(order.digitalDeliverables) && order.digitalDeliverables.length > 0) {
            order.digitalFulfillmentStatus = 'INSTANT_DELIVERED';
            for (const d of order.digitalDeliverables) {
              d.unlocked = true;
              const alreadyHasKey = draft.licenseKeys.some(
                (lk) => lk.orderNumber === order.orderNumber && lk.productId === d.productId
              );
              if (!alreadyHasKey) {
                draft.licenseKeys.unshift({
                  id: generateSecureId('lic'),
                  keyCode: generateSecureLicenseKeyCode('BM'),
                  orderNumber: order.orderNumber,
                  productId: d.productId,
                  productTitle: d.titleEn,
                  customerPhone: order.phone,
                  customerEmail: order.email || '',
                  status: 'ACTIVE',
                  activationsUsed: 0,
                  maxActivations: 3,
                  issuedAt: nowIso,
                  expiresAt: null,
                });
              }
            }
          }

          for (const sub of draft.subOrders) {
            if (sub.orderId === order.id && sub.fulfillmentType === 'DIGITAL' && sub.status === 'PENDING') {
              sub.status = 'DELIVERED';
              sub.deliveredAt = nowIso;
              sub.updatedAt = nowIso;
            }
          }

          // B12: Post balanced double-entry poisha journal for live verified payment
          const totalPoisha = bdtToPoisha(order.totalPayableBdt);
          if (totalPoisha > 0) {
            const subs = draft.subOrders.filter((s) => s.orderId === order.id);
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
                accountCode: `GATEWAY_RECEIVABLE:${verification.gateway}`,
                direction: 'DEBIT',
                amountPoisha: totalPoisha,
                orderId: order.id,
                referenceId: verification.verifiedTrxId!,
                memo: `Verified ${verification.gateway} capture for ${order.orderNumber}`,
              },
            ];
            let creditedPoisha = 0;
            for (const sub of subs) {
              const commP = bdtToPoisha(Math.max(0, sub.commissionAmountBdt));
              const netP = bdtToPoisha(Math.max(0, sub.netSellerPayoutBdt));
              if (commP > 0) {
                postings.push({
                  accountCode: 'PLATFORM_COMMISSION_REVENUE',
                  direction: 'CREDIT',
                  amountPoisha: commP,
                  sellerId: sub.sellerId,
                  orderId: order.id,
                  referenceId: sub.subOrderNumber,
                  memo: `Marketplace commission for ${sub.subOrderNumber}`,
                });
                creditedPoisha += commP;
              }
              if (netP > 0) {
                postings.push({
                  accountCode: 'SELLER_PAYABLE',
                  direction: 'CREDIT',
                  amountPoisha: netP,
                  sellerId: sub.sellerId,
                  orderId: order.id,
                  referenceId: sub.subOrderNumber,
                  memo: `Net vendor payable for ${sub.subOrderNumber}`,
                });
                creditedPoisha += netP;
              }
            }
            const residualPoisha = totalPoisha - creditedPoisha;
            if (residualPoisha > 0) {
              postings.push({
                accountCode: 'DELIVERY_AND_TAX_CLEARING',
                direction: 'CREDIT',
                amountPoisha: residualPoisha,
                orderId: order.id,
                referenceId: order.orderNumber,
                memo: `Delivery/tax/rounding allocation for ${order.orderNumber}`,
              });
            } else if (residualPoisha < 0) {
              postings.push({
                accountCode: 'PROMO_SUBSIDY_EXPENSE',
                direction: 'DEBIT',
                amountPoisha: Math.abs(residualPoisha),
                orderId: order.id,
                referenceId: order.orderNumber,
                memo: `Platform promo/rounding subsidy for ${order.orderNumber}`,
              });
            }
            store.sql.appendBalancedLedgerJournal(`jrn:pay:${order.id}`, postings);
          }
        }

        const pendingTx = draft.transactions.find(
          (t) => t.orderId === order.id && t.status === 'PENDING'
        );
        if (pendingTx) {
          pendingTx.status = 'CLEARED';
          pendingTx.reference = verification.verifiedTrxId!;
          pendingTx.note = `Server-verified ${verification.gateway} (${env}) payment (TrxID: ${verification.verifiedTrxId})`;
        } else {
          draft.transactions.unshift({
            id: generateSecureId('tx'),
            txNumber: `TX-${order.orderNumber}-VERIFIED`,
            orderId: order.id,
            orderNumber: order.orderNumber,
            gatewayMethod: verification.gateway,
            type: 'CHARGE',
            amountBdt: order.totalPayableBdt,
            feeBdt: 0,
            netAmountBdt: order.totalPayableBdt,
            status: 'CLEARED',
            reference: verification.verifiedTrxId!,
            note: `Server-verified ${verification.gateway} (${env}) payment`,
            createdAt: nowIso,
          });
        }

        order.timeline.push({
          status: order.paymentStatus,
          note: isSandbox
            ? `Sandbox payment verified via ${verification.gateway} (Ref: ${verification.verifiedTrxId}). Sandbox orders are excluded from commercial fulfillment and seller payouts.`
            : `Payment verified server-side via ${verification.gateway} (Ref: ${verification.verifiedTrxId})`,
          at: nowIso,
        });
        if (!isSandbox && order.digitalDeliverables && order.digitalDeliverables.length > 0) {
          order.timeline.push({
            status: 'DIGITAL_DELIVERED',
            note: `${order.digitalDeliverables.length} digital download(s) unlocked after verified payment.`,
            at: nowIso,
          });
        }

        return { alreadyPaid: false as const, order, env, isSandbox, existingIntent };
      }, (outcome, draft) => {
        if (outcome.alreadyPaid) return;
        const { order, env, isSandbox, existingIntent } = outcome;
        if (!isSandbox && Array.isArray(order.digitalDeliverables) && order.digitalDeliverables.length > 0) {
          // Ensure normalized digital_entitlements rows exist and bind immutable asset version/sha256 on unlock
          const subs = draft.subOrders.filter((s) => s.orderId === order.id);
          for (const d of order.digitalDeliverables) {
            const matchedSub = subs.find((s) =>
              s.items.some((i) => i.productId === d.productId && i.variantId === d.variantId)
            );
            const asset = store.sql.getDigitalAsset(d.productId, d.variantId);
            if (matchedSub) {
              store.sql.upsertDigitalEntitlement({
                id: `ent:${order.id}:${d.productId}:${d.variantId}`,
                orderId: order.id,
                orderNumber: order.orderNumber,
                subOrderId: matchedSub.id,
                orderItemId: d.itemId,
                productId: d.productId,
                variantId: d.variantId,
                assetId: asset?.id ?? null,
                assetVersion: asset?.version ?? null,
                assetSha256: asset?.sha256 ?? null,
                status: 'ACTIVE',
                revokedReason: null,
                revokedAt: null,
                createdAt: nowIso,
                updatedAt: nowIso,
              });
            }
          }
          store.sql.unlockDigitalEntitlementsForOrder(order.id, nowIso);
        }
        if (existingIntent) {
          store.sql.upsertPaymentIntent({
            ...existingIntent,
            environment: env,
            status: 'VERIFIED',
            verifiedTrxId: verification.verifiedTrxId!,
            rawVerificationJson: JSON.stringify(verification.rawResponse || {}),
            updatedAt: nowIso,
          });
        } else {
          store.sql.upsertPaymentIntent({
            id: generateSecureId('pi'),
            orderId: order.id,
            orderNumber: order.orderNumber,
            gateway: verification.gateway,
            environment: env,
            gatewayPaymentId: verification.verifiedTrxId!,
            amountBdt: order.totalPayableBdt,
            amountPoisha: bdtToPoisha(order.totalPayableBdt),
            merchantRef: order.orderNumber,
            currency: 'BDT',
            status: 'VERIFIED',
            verifiedTrxId: verification.verifiedTrxId!,
            rawVerificationJson: JSON.stringify(verification.rawResponse || {}),
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      });

      if (!outcome.alreadyPaid) {
        emitStructuredAuditLog({
          actorId: 'payment-gateway',
          actorRole: 'SYSTEM',
          action: 'PAYMENT_VERIFIED',
          resource: 'order',
          resourceId: outcome.order.orderNumber,
          outcome: 'SUCCESS',
          summary: `Verified ${verification.gateway} (${outcome.env}) payment for ${outcome.order.orderNumber} (${verification.verifiedTrxId})`,
        });
      }

      return { ok: true, alreadyPaid: outcome.alreadyPaid, order: outcome.order };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Payment finalization failed.' };
    }
  }

  // Helper: Release reserved inventory for failed/cancelled online gateway sessions (B13)
  function releaseUnpaidOrderReservation(orderNumber: string, reason: 'FAILED' | 'CANCELLED'): void {
    const cleanNum = orderNumber.trim().toUpperCase();
    if (!cleanNum) return;
    let released = false;
    try {
      store.mutate((draft) => {
        const order = draft.orders.find((o) => o.orderNumber.toUpperCase() === cleanNum);
        if (!order || order.paymentStatus !== 'PAYMENT_PENDING') return;
        const activeRes = store.sql.listActiveReservationsForOrder(order.id);
        for (const r of activeRes) {
          const prod = draft.products.find((p) => p.id === r.productId);
          const variant = prod?.variants.find((v) => v.id === r.variantId);
          if (variant) {
            variant.reservedStock = Math.max(0, variant.reservedStock - r.quantity);
          }
        }
        store.sql.updateOrderReservationsStatus(order.id, 'RELEASED');
        const nowIso = new Date().toISOString();
        order.paymentStatus = 'FAILED';
        for (const sub of draft.subOrders) {
          if (sub.orderId === order.id && sub.status === 'PENDING') {
            sub.status = 'CANCELLED';
            sub.updatedAt = nowIso;
          }
        }
        order.timeline.push({
          status: reason,
          note: `Online payment ${reason.toLowerCase()}; reserved stock released back to inventory.`,
          at: nowIso,
        });
        const intent = store.sql.findPaymentIntentByOrderOrGatewayId(order.orderNumber);
        if (intent && intent.status === 'INITIATED') {
          store.sql.upsertPaymentIntent({
            ...intent,
            status: 'FAILED',
            updatedAt: nowIso,
          });
        }
        released = true;
      });
    } catch {
      // Best-effort cleanup; periodic reservation expiry sweep guarantees eventual release
    }
    if (released) {
      cache.invalidatePrefix('catalog:');
    }
  }

  router.post('/orders', orderRateLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const {
        items,
        customerName,
        phone,
        email,
        division,
        address,
        bdAddress,
        paymentMethod,
        promoCode,
        idempotencyKey,
        turnstileToken,
      } = req.body as {
        items: CartItemInput[];
        customerName: string;
        phone: string;
        email?: string;
        division?: string;
        address?: string;
        bdAddress?: unknown;
        paymentMethod: PaymentMethod;
        promoCode?: string;
        idempotencyKey?: string;
        turnstileToken?: string;
      };

      const turnstile = await verifyTurnstileChallenge(turnstileToken, req.ip);
      if (!turnstile.ok) {
        res.status(400).json({ error: turnstile.error || 'Bot verification failed.' });
        return;
      }

      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Cart cannot be empty' });
        return;
      }

      const preSnap = store.snapshot();

      // Check optional Customer Bearer token (for allowGuestCheckout & HIGH-10 profile protection)
      const bearer = extractBearerToken(req);
      let authenticatedCustomerPhone: string | null = null;
      if (bearer) {
        const verified = verifyLiveSessionClaims(store, bearer);
        if (verified.valid && verified.claims.role === 'CUSTOMER' && verified.claims.customerPhone) {
          authenticatedCustomerPhone = verified.claims.customerPhone;
        }
      }

      if (preSnap.systemSettings?.security?.allowGuestCheckout === false && !authenticatedCustomerPhone) {
        res.status(401).json({ error: 'Please sign in to your customer account to place an order.' });
        return;
      }

      // Compute server-authoritative cart composition BEFORE validating shipping/payment rules
      const enabledMethods = preSnap.paymentGateways
        .filter((g) => g.enabled && isPaymentGatewayConfigured(g.id))
        .map((g) => g.id);
      const previewPimSupport = evaluatePimCheckoutSupport({
        db: preSnap,
        items,
        division: division || 'Dhaka Metro',
        promoCode,
        paymentMethod,
        customerPhone: authenticatedCustomerPhone || phone || null,
      });
      const previewQuote = splitCartIntoVendorOrders(
        items,
        preSnap.products,
        preSnap.sellers,
        division || 'Dhaka Metro',
        promoCode,
        preSnap.offers,
        {
          shippingZones: preSnap.shippingZones,
          taxRules: preSnap.taxRules,
          enabledPaymentMethods: enabledMethods,
          sellerOffers: previewPimSupport.sellerOffers,
          externalPromoOverride: previewPimSupport.externalPromoOverride,
        }
      );

      const check = validateCheckoutInput({
        customerName,
        phone,
        email,
        division: previewQuote.requiresShippingAddress ? division : 'Digital Delivery',
        address: previewQuote.requiresShippingAddress ? address : 'Instant Digital Delivery',
        paymentMethod,
        requiresShippingAddress: previewQuote.requiresShippingAddress,
        hasDigitalItems: previewQuote.hasDigitalItems,
        allowedPaymentMethods: previewQuote.allowedPaymentMethods,
      });

      if (!check.valid) {
        res.status(400).json({ error: check.errors.join('. ') });
        return;
      }

      // B01: Buyer-scoped idempotency with request payload fingerprint verification
      const cleanIdemKey =
        typeof idempotencyKey === 'string' && idempotencyKey.trim().length > 0
          ? idempotencyKey.trim().slice(0, 128)
          : crypto.randomUUID();
      const scopeKey = authenticatedCustomerPhone
        ? `cust:${authenticatedCustomerPhone}`
        : `guest:${check.normalizedPhone}`;
      const requestHash = sha256Hex(
        JSON.stringify({
          items: items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            sellerOfferId: i.sellerOfferId || null,
            quantity: Math.floor(Number(i.quantity)),
          })),
          phone: check.normalizedPhone,
          paymentMethod,
          promoCode: (promoCode || '').trim().toUpperCase(),
          division: (division || '').trim(),
          address: (address || '').trim(),
        })
      );

      const existingIdem = store.sql.findIdempotencyRecord(scopeKey, cleanIdemKey);
      if (existingIdem) {
        if (existingIdem.requestHash !== requestHash) {
          res.status(409).json({
            error: 'Idempotency key has already been used with a different checkout payload.',
          });
          return;
        }
        const existingOrder = preSnap.orders.find((o) => o.id === existingIdem.orderId);
        if (existingOrder) {
          const subs = preSnap.subOrders.filter((s) => s.orderId === existingOrder.id);
          res.status(200).json({
            order: existingOrder,
            subOrders: subs,
            idempotentReplay: true,
            trackingToken:
              existingOrder.trackingToken ||
              signScopedCapabilityToken(
                'ORDER_TRACK',
                { orderNumber: existingOrder.orderNumber, phone: existingOrder.phone },
                30 * 86400
              ),
          });
          return;
        }
      }

      // Fraud & abuse check (C12): evaluate risk across all payment methods and enforce decisions server-side
      const existingCustomer = preSnap.customers.find(
        (c) => c.phone === check.normalizedPhone || c.customerCode === check.normalizedPhone
      );
      if (existingCustomer?.status === 'BLOCKED') {
        res.status(403).json({ error: 'This customer account is restricted from placing orders.' });
        return;
      }

      const riskReport = evaluatePhoneRisk({
        phone: check.normalizedPhone,
        subtotalBdt: previewQuote.totalPayableBdt,
        orders: preSnap.orders,
        subOrders: preSnap.subOrders,
        courierDispatches: preSnap.courierDispatches,
        blocklist: preSnap.fraudBlocklist,
        trustedPhones: preSnap.fraudTrustedPhones,
        rules: preSnap.fraudRules,
      });

      if (paymentMethod === 'COD') {
        if (!riskReport.codAllowed) {
          res.status(400).json({
            error:
              'Cash on Delivery is unavailable for this mobile number due to risk policy. Please choose an online payment method or contact support.',
          });
          return;
        }
        const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
        const recentPendingCod = preSnap.orders.filter(
          (o) =>
            o.phone === check.normalizedPhone &&
            o.paymentMethod === 'COD' &&
            o.paymentStatus === 'PENDING_COD' &&
            Date.parse(o.createdAt) >= cutoffMs
        ).length;
        if (recentPendingCod >= 5) {
          res.status(429).json({
            error: 'Too many pending Cash on Delivery orders for this mobile number in the last 24 hours.',
          });
          return;
        }
      }

      // Enforce OTP risk decision when policy explicitly flags phone/order for OTP verification
      const checkoutOtpCode =
        typeof (req.body as { checkoutOtpCode?: unknown }).checkoutOtpCode === 'string'
          ? (req.body as { checkoutOtpCode: string }).checkoutOtpCode.trim()
          : '';
      const isAuthenticatedOwner =
        Boolean(authenticatedCustomerPhone) && authenticatedCustomerPhone === check.normalizedPhone;
      if (riskReport.decision === 'otp' && !isAuthenticatedOwner) {
        if (!checkoutOtpCode) {
          res.status(403).json({
            error: 'OTP verification is required for this checkout due to risk policy.',
            code: 'CHECKOUT_OTP_REQUIRED',
            riskDecision: 'otp',
          });
          return;
        }
        const otpOk = store.sql.verifyAndConsumeOtp(
          check.normalizedPhone,
          'CHECKOUT_RISK',
          hashOtpChallengeCode(check.normalizedPhone, 'CHECKOUT_RISK', checkoutOtpCode)
        );
        if (!otpOk.ok) {
          res.status(403).json({
            error: otpOk.error || 'Invalid or expired checkout verification OTP.',
            code: 'CHECKOUT_OTP_INVALID',
          });
          return;
        }
      }

      const gatewayConfig = preSnap.paymentGateways.find((g) => g.id === paymentMethod);
      if (!gatewayConfig || !gatewayConfig.enabled || !isPaymentGatewayConfigured(paymentMethod)) {
        res.status(400).json({
          error: `Payment method ${paymentMethod} is currently unavailable or not configured on the server.`,
        });
        return;
      }
      if (!previewQuote.allowedPaymentMethods.includes(paymentMethod)) {
        res.status(400).json({
          error: `Payment method ${paymentMethod} is not eligible for this order or delivery zone.`,
        });
        return;
      }
      if (previewQuote.totalPayableBdt < gatewayConfig.minOrderBdt) {
        res.status(400).json({
          error: `${gatewayConfig.nameEn} requires a minimum order of ৳${gatewayConfig.minOrderBdt}`,
        });
        return;
      }
      if (
        gatewayConfig.maxOrderBdt !== null &&
        previewQuote.totalPayableBdt > gatewayConfig.maxOrderBdt
      ) {
        res.status(400).json({
          error: `${gatewayConfig.nameEn} supports orders up to ৳${gatewayConfig.maxOrderBdt}`,
        });
        return;
      }

      const effectiveDivision = previewQuote.requiresShippingAddress
        ? (division || 'Dhaka Metro').trim()
        : 'Instant Digital Delivery';
      const effectiveAddress = previewQuote.requiresShippingAddress
        ? (address || '').trim()
        : email?.trim()
          ? `Instant Digital Download · ${email.trim()}`
          : 'Instant Digital Download (No physical shipping required)';

      const orderId = generateSecureId('ord');
      const nowIso = new Date().toISOString();
      const paymentEnv: 'sandbox' | 'live' = gatewayConfig.sandboxMode ? 'sandbox' : 'live';
      const initialPaymentStatus = paymentMethod === 'COD' ? ('PENDING_COD' as const) : ('PAYMENT_PENDING' as const);
      const initialGatewayRef = paymentMethod === 'COD' ? `COD-${orderId.slice(-8).toUpperCase()}` : `INIT-${orderId.slice(-8).toUpperCase()}`;

      const paymentIntentId = paymentMethod !== 'COD' ? generateSecureId('pi') : null;
      const callbackToken = paymentMethod !== 'COD' ? generateSecureId('cbtok') : null;
      const callbackTokenHash = callbackToken ? sha256Hex(callbackToken) : null;
      const checkoutSessionId = generateSecureId('cs');

      // Regression A / B01 / B02 / B15: Persist order, sub-orders, order items, stock reservations,
      // stock movements, coupon redemptions, idempotency record, payment intent, digital entitlements,
      // COD receivables, checkout session, and transactional outbox inside ONE ACID SQLite transaction
      // BEFORE any outbound external payment gateway call.
      const committed = store.mutateWithSqlHook((draft) => {
        const draftIdem = store.sql.findIdempotencyRecord(scopeKey, cleanIdemKey);
        if (draftIdem) {
          if (draftIdem.requestHash !== requestHash) {
            throw new Error('IDEMPOTENCY_CONFLICT');
          }
          const existingOrder = draft.orders.find((o) => o.id === draftIdem.orderId);
          if (existingOrder) {
            return {
              replayed: true as const,
              order: existingOrder,
              subOrders: draft.subOrders.filter((s) => s.orderId === existingOrder.id),
            };
          }
        }

        const draftEnabledMethods = draft.paymentGateways
          .filter((g) => g.enabled && isPaymentGatewayConfigured(g.id))
          .map((g) => g.id);
        const draftPimSupport = evaluatePimCheckoutSupport({
          db: draft,
          items,
          division: effectiveDivision,
          promoCode,
          paymentMethod,
          customerPhone: check.normalizedPhone,
        });
        const quote = splitCartIntoVendorOrders(
          items,
          draft.products,
          draft.sellers,
          effectiveDivision,
          promoCode,
          draft.offers,
          {
            shippingZones: draft.shippingZones,
            taxRules: draft.taxRules,
            enabledPaymentMethods: draftEnabledMethods,
            sellerOffers: draftPimSupport.sellerOffers,
            externalPromoOverride: draftPimSupport.externalPromoOverride,
          }
        );

        if (!quote.allowedPaymentMethods.includes(paymentMethod)) {
          throw new Error(`Payment method ${paymentMethod} is not eligible for this cart`);
        }

        const primaryVendorName = quote.vendorSplits[0]?.sellerName || 'BahariMart Official';
        const baseOrderNumber = generateVendorOrderNumber({
          siteCode: 'BM',
          vendorName: primaryVendorName,
          date: new Date(),
          existingOrderNumbers: [],
        });
        const dashIdx = baseOrderNumber.lastIndexOf('-');
        const seqPrefix = dashIdx >= 0 ? baseOrderNumber.slice(0, dashIdx + 5) : baseOrderNumber;
        const seqVal = store.sql.nextOrderSequence(seqPrefix);
        let orderNumber = `${seqPrefix}${String(seqVal).padStart(3, '0')}`;
        while (draft.orders.some((o) => o.orderNumber === orderNumber)) {
          const bumped = store.sql.nextOrderSequence(seqPrefix);
          orderNumber = `${seqPrefix}${String(bumped).padStart(3, '0')}`;
        }

        // MED-01: Aggregate duplicate (productId, variantId, sellerOfferId) cart lines before transactional reservation
        const aggregatedByVariant = new Map<
          string,
          { productId: string; variantId: string; sellerOfferId?: string; quantity: number }
        >();
        for (const item of items) {
          const qty = Math.floor(Number(item.quantity));
          if (!Number.isFinite(qty) || qty <= 0 || qty > 100) {
            throw new Error('Each item quantity must be between 1 and 100');
          }
          const cleanOfferId =
            typeof item.sellerOfferId === 'string' && item.sellerOfferId.trim()
              ? item.sellerOfferId.trim()
              : undefined;
          const key = `${item.productId}::${item.variantId}::${cleanOfferId ?? ''}`;
          const prev = aggregatedByVariant.get(key);
          if (prev) {
            prev.quantity += qty;
          } else {
            aggregatedByVariant.set(key, {
              productId: item.productId,
              variantId: item.variantId,
              ...(cleanOfferId ? { sellerOfferId: cleanOfferId } : {}),
              quantity: qty,
            });
          }
        }

        const reservationInputs: Array<{ productId: string; variantId: string; quantity: number }> = [];
        const sellerOfferReservations: Array<{ offerId: string; quantity: number }> = [];
        const bundleProductIds = new Set(
          draftPimSupport.bundleComponentReservations.map((b) => b.bundleProductId)
        );

        for (const line of aggregatedByVariant.values()) {
          const prod = draft.products.find(
            (p) => p.id === line.productId && (line.sellerOfferId ? p.active : isProductPublishable(p, draft.sellers))
          );
          const variant = prod?.variants.find((v) => v.id === line.variantId);
          if (!prod || !variant) {
            throw new Error(`Item ${line.variantId} is unavailable`);
          }
          if (line.sellerOfferId) {
            const offer = draftPimSupport.sellerOffers.find((o) => o.id === line.sellerOfferId);
            if (!offer || offer.status !== 'ACTIVE') {
              throw new Error(`Seller offer ${line.sellerOfferId} is unavailable`);
            }
            if (!isVariantUnlimitedStock(prod, variant) && !offer.unlimitedStock) {
              if (offer.stock - offer.reservedStock < line.quantity) {
                throw new Error(`Insufficient stock for seller offer on ${prod.titleEn}`);
              }
              sellerOfferReservations.push({ offerId: offer.id, quantity: line.quantity });
            }
            continue;
          }
          // Bundle products deduct their underlying component variants atomically below
          if (bundleProductIds.has(prod.id)) {
            continue;
          }
          if (!isVariantUnlimitedStock(prod, variant)) {
            if (variant.stock - variant.reservedStock < line.quantity) {
              throw new Error(`Insufficient stock for ${prod.titleEn} (${variant.labelEn})`);
            }
            variant.reservedStock += line.quantity;
            if (paymentMethod !== 'COD') {
              reservationInputs.push({
                productId: prod.id,
                variantId: variant.id,
                quantity: line.quantity,
              });
            }
          }
        }

        // Reserve bundle component stocks atomically inside the same transaction
        for (const comp of draftPimSupport.bundleComponentReservations) {
          const compProd = draft.products.find((p) => p.id === comp.productId);
          const compVariant = compProd?.variants.find((v) => v.id === comp.variantId);
          if (!compProd || !compVariant) {
            throw new Error(`Bundle component ${comp.productId} is unavailable`);
          }
          if (!isVariantUnlimitedStock(compProd, compVariant)) {
            if (compVariant.stock - compVariant.reservedStock < comp.quantity) {
              throw new Error(`Insufficient bundle component stock for ${compProd.titleEn} (${compVariant.labelEn})`);
            }
            compVariant.reservedStock += comp.quantity;
            reservationInputs.push({
              productId: compProd.id,
              variantId: compVariant.id,
              quantity: comp.quantity,
            });
          }
        }

        const gwCfg = draft.paymentGateways.find((g) => g.id === paymentMethod);
        const gatewayFeeBdt = gwCfg?.surchargePct
          ? Math.round((quote.totalPayableBdt * gwCfg.surchargePct) / 100)
          : 0;

        // CRIT-01: Digital deliverables remain LOCKED until server-verified payment completes
        const digitalDeliverables: DigitalDeliverableRecord[] = [];
        for (const split of quote.vendorSplits) {
          for (const line of split.items) {
            if (line.fulfillmentMode === 'digital') {
              digitalDeliverables.push({
                itemId: `${line.productId}-${line.variantId}`,
                productId: line.productId,
                variantId: line.variantId,
                sku: line.sku,
                titleEn: line.titleEn,
                titleBn: line.titleBn,
                variantLabelEn: line.variantLabelEn,
                variantLabelBn: line.variantLabelBn,
                productType: line.productType,
                fileFormat: line.fileFormat || (line.productType === 'book' ? 'PDF + EPUB' : 'DOCX + PDF'),
                fileSizeMb: line.fileSizeMb ?? 3.8,
                fileName: sanitizeDownloadFilename(line.downloadFileName || `${line.sku}.txt`),
                unlocked: false,
              });
            }
          }
        }

        const timelineEntries = [
          {
            status: initialPaymentStatus === 'PAYMENT_PENDING' ? 'PAYMENT_PENDING' : 'PENDING',
            note:
              paymentMethod === 'COD'
                ? 'Order received (COD). Pay cash in BDT upon parcel verification at delivery.'
                : `Order received (${paymentMethod}). Awaiting verified gateway checkout completion.`,
            at: nowIso,
          },
        ];

        // HIGH-10 + C01: Never overwrite existing customer profile from guest checkout; use opaque customer IDs
        const cleanBdAddress = previewQuote.requiresShippingAddress
          ? sanitizeBdAddressSelection(bdAddress)
          : undefined;
        let linkedCustomer = draft.customers.find(
          (c) => c.phone === check.normalizedPhone || c.customerCode === check.normalizedPhone
        );
        if (!linkedCustomer) {
          linkedCustomer = {
            id: generateSecureId('cust'),
            customerCode: check.normalizedPhone,
            name: customerName.trim(),
            phone: check.normalizedPhone,
            email: email?.trim() || '',
            division: effectiveDivision,
            address: effectiveAddress,
            ...(cleanBdAddress ? { bdAddress: cleanBdAddress } : {}),
            notes: '',
            status: 'ACTIVE',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          draft.customers.unshift(linkedCustomer);
        } else if (authenticatedCustomerPhone === check.normalizedPhone) {
          linkedCustomer.customerCode = check.normalizedPhone;
          linkedCustomer.name = customerName.trim();
          if (email?.trim()) linkedCustomer.email = email.trim();
          if (previewQuote.requiresShippingAddress) {
            linkedCustomer.division = effectiveDivision;
            linkedCustomer.address = effectiveAddress;
            if (cleanBdAddress) {
              linkedCustomer.bdAddress = cleanBdAddress;
            }
          }
          linkedCustomer.updatedAt = nowIso;
        }

        // Increment usageCount on applied relational Offer
        if (quote.promoCodeApplied) {
          const usedOffer = draft.offers.find(
            (o) => o.code.toUpperCase() === quote.promoCodeApplied
          );
          if (usedOffer) {
            usedOffer.usageCount += 1;
            usedOffer.updatedAt = nowIso;
          }
        }

        const trackingToken = signScopedCapabilityToken(
          'ORDER_TRACK',
          { orderNumber, phone: check.normalizedPhone },
          30 * 86400
        );

        const orderRecord = {
          id: orderId,
          orderNumber,
          idempotencyKey: `${scopeKey}:${cleanIdemKey}`,
          customerId: linkedCustomer.id,
          customerName: customerName.trim(),
          phone: check.normalizedPhone,
          email: email?.trim() || undefined,
          division: effectiveDivision,
          address: effectiveAddress,
          billingAddress: 'Same as shipping address',
          adminNotes: '',
          sourceLabel: 'BahariMart Storefront',
          paymentMethod,
          paymentStatus: initialPaymentStatus,
          paidAmountBdt: 0,
          gatewayRef: initialGatewayRef,
          trackingToken,
          cartComposition: quote.cartComposition,
          physicalSubtotalBdt: quote.physicalSubtotalBdt,
          digitalSubtotalBdt: quote.digitalSubtotalBdt,
          subtotalBdt: quote.subtotalBdt,
          promoDiscountBdt: quote.promoDiscountBdt,
          promoCodeApplied: quote.promoCodeApplied,
          deliveryFeeBdt: quote.deliveryFeeBdt,
          totalPayableBdt: quote.totalPayableBdt,
          estimatedDays: quote.estimatedDays,
          digitalFulfillmentStatus: 'NONE' as const,
          digitalDeliverables,
          timeline: timelineEntries,
          createdAt: nowIso,
        };

        draft.orders.unshift(orderRecord);
        draft.incompleteCheckouts = markIncompleteCheckoutsConverted(
          draft.incompleteCheckouts,
          check.normalizedPhone,
          orderNumber,
          nowIso
        );

        // Record Financial Ledger Entry as PENDING until real verification or COD delivery
        draft.transactions.unshift({
          id: generateSecureId('tx'),
          txNumber: `TX-${orderNumber}`,
          orderId,
          orderNumber,
          gatewayMethod: paymentMethod,
          type: initialPaymentStatus === 'PENDING_COD' ? 'COD_PENDING' : 'CHARGE',
          amountBdt: quote.totalPayableBdt,
          feeBdt: gatewayFeeBdt,
          netAmountBdt: Math.max(0, quote.totalPayableBdt - gatewayFeeBdt),
          status: 'PENDING',
          reference: initialGatewayRef,
          note: `Order ${orderNumber} (${paymentMethod} · ${initialPaymentStatus})`,
          createdAt: nowIso,
        });

        const todayKey = nowIso.slice(0, 10);
        draft.telemetryStats.completedOrders += 1;
        let tDay = draft.telemetryStats.dailyTraffic.find((d) => d.dateKey === todayKey);
        if (!tDay) {
          tDay = { dateKey: todayKey, views: 0, searches: 0, orders: 0 };
          draft.telemetryStats.dailyTraffic.push(tDay);
        }
        tDay.orders += 1;
        draft.telemetryStats.updatedAt = nowIso;

        const createdSubOrders = quote.vendorSplits.map((split, idx) => {
          const subOrderNumber = `${orderNumber}-S${idx + 1}`;
          const isDigitalOnlySub = split.fulfillmentType === 'DIGITAL';
          const parcel = isDigitalOnlySub
            ? { courierName: 'Instant Digital Delivery', trackingCode: '' }
            : logistics.createConsignment({
                subOrderNumber,
                division: effectiveDivision,
                recipientName: customerName.trim(),
                phone: check.normalizedPhone,
              });
          const sub = {
            id: `${generateSecureId('sub')}-${idx}`,
            subOrderNumber,
            orderId,
            orderNumber,
            sellerId: split.sellerId,
            sellerName: split.sellerName,
            // Digital sub-orders stay PENDING until server-verified payment completes (CRIT-01)
            status: 'PENDING' as OrderStatus,
            fulfillmentType: split.fulfillmentType,
            subtotalBdt: split.subtotalBdt,
            promoShareBdt: split.promoShareBdt,
            commissionRatePct: split.commissionRatePct,
            commissionAmountBdt: split.commissionAmountBdt,
            netSellerPayoutBdt: split.netSellerPayoutBdt,
            courierName: parcel.courierName,
            trackingCode: parcel.trackingCode,
            items: split.items,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          draft.subOrders.unshift(sub);
          return sub;
        });

        if (riskReport.decision === 'manual_review') {
          timelineEntries.push({
            status: 'MANUAL_REVIEW_HOLD',
            note: 'Order flagged for fraud/risk manual review before courier auto-dispatch.',
            at: nowIso,
          });
        }

        const appliedOfferObj = quote.promoCodeApplied
          ? draft.offers.find((o) => o.code.toUpperCase() === quote.promoCodeApplied)
          : undefined;

        return {
          replayed: false as const,
          order: orderRecord,
          subOrders: createdSubOrders,
          reservationInputs,
          sellerOfferReservations,
          appliedPromotionRules: !appliedOfferObj ? draftPimSupport.appliedPromotionRules : [],
          appliedOfferId: appliedOfferObj?.id ?? null,
        };
      }, (result) => {
        // Everything below executes INSIDE the EXACT SAME SQLite BEGIN IMMEDIATE transaction!
        // Any error here (e.g., saveIdempotencyRecord failure) rolls back 100% of orders, sub-orders, and stock reservations.
        if (result.replayed) return;

        store.sql.saveIdempotencyRecord({
          scopeKey,
          idemKey: cleanIdemKey,
          requestHash,
          orderId: result.order.id,
          createdAt: nowIso,
        });

        for (const r of result.reservationInputs) {
          store.sql.recordInventoryReservation({
            id: generateSecureId('rsv'),
            orderId: result.order.id,
            productId: r.productId,
            variantId: r.variantId,
            quantity: r.quantity,
            ttlMinutes: 30,
          });
          store.sql.recordStockMovement({
            id: generateSecureId('smv'),
            productId: r.productId,
            variantId: r.variantId,
            warehouseId: null,
            orderId: result.order.id,
            subOrderId: null,
            movementType: 'RESERVE',
            deltaStock: 0,
            deltaReserved: r.quantity,
            actorId: result.order.customerId ?? result.order.phone,
            reason: `Checkout reservation for ${result.order.orderNumber}`,
            createdAt: nowIso,
          });
        }

        // Atomically reserve selected multi-vendor seller offer stock inside the same BEGIN IMMEDIATE tx
        for (const sor of result.sellerOfferReservations) {
          pim.reserveSellerOfferStockInTx(sor.offerId, sor.quantity);
        }

        // Atomically record centralized PIM promotion rule usages (enforces global/per-customer/budget limits)
        for (const pr of result.appliedPromotionRules) {
          pim.recordPromotionUsageInTx({
            id: generateSecureId('pmu'),
            promotionId: pr.promotionId,
            orderId: result.order.id,
            customerPhone: result.order.phone,
            discountPoisha: pr.discountPoisha + pr.shippingDiscountPoisha,
            snapshot: {
              slug: pr.slug,
              code: pr.code,
              discountPoisha: pr.discountPoisha,
              shippingDiscountPoisha: pr.shippingDiscountPoisha,
            },
            createdAt: nowIso,
          });
        }

        if (result.order.promoCodeApplied && result.appliedOfferId) {
          store.sql.recordCouponRedemption({
            id: generateSecureId('crd'),
            offerId: result.appliedOfferId,
            offerCode: result.order.promoCodeApplied,
            orderId: result.order.id,
            customerPhone: result.order.phone,
            discountPoisha: bdtToPoisha(result.order.promoDiscountBdt),
            createdAt: nowIso,
          });
        }

        // Create locked item-level digital entitlements bound to exact sub-orders
        for (const sub of result.subOrders) {
          for (let idx = 0; idx < sub.items.length; idx += 1) {
            const item = sub.items[idx];
            if (item.fulfillmentMode === 'digital') {
              const asset = store.sql.getDigitalAsset(item.productId, item.variantId);
              store.sql.upsertDigitalEntitlement({
                id: `ent:${result.order.id}:${item.productId}:${item.variantId}`,
                orderId: result.order.id,
                orderNumber: result.order.orderNumber,
                subOrderId: sub.id,
                orderItemId: `${item.productId}-${item.variantId}`,
                productId: item.productId,
                variantId: item.variantId,
                assetId: asset?.id ?? null,
                assetVersion: asset?.version ?? null,
                assetSha256: asset?.sha256 ?? null,
                status: 'LOCKED',
                revokedReason: null,
                revokedAt: null,
                createdAt: nowIso,
                updatedAt: nowIso,
              });
            }
          }
          // Create independent COD receivable record (status: DUE) for physical COD sub-orders
          if (paymentMethod === 'COD' && sub.fulfillmentType !== 'DIGITAL') {
            const subDueBdt = Math.max(0, sub.subtotalBdt - sub.promoShareBdt);
            store.sql.upsertCodRemittance({
              id: `codr:${sub.id}`,
              orderId: result.order.id,
              subOrderId: sub.id,
              sellerId: sub.sellerId,
              courierSlug: 'pending-courier',
              consignmentRef: null,
              amountDuePoisha: bdtToPoisha(subDueBdt),
              amountCollectedPoisha: 0,
              amountRemittedPoisha: 0,
              status: 'DUE',
              collectedAt: null,
              remittedAt: null,
              reconciledAt: null,
              reconciledBy: null,
              bankOrStatementRef: null,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }

        // Create recoverable payment_intent INSIDE the same ACID checkout transaction (BEFORE external gateway call)
        if (paymentMethod !== 'COD' && paymentIntentId) {
          store.sql.upsertPaymentIntent({
            id: paymentIntentId,
            orderId: result.order.id,
            orderNumber: result.order.orderNumber,
            gateway: paymentMethod,
            environment: paymentEnv,
            gatewayPaymentId: null,
            amountBdt: result.order.totalPayableBdt,
            amountPoisha: bdtToPoisha(result.order.totalPayableBdt),
            merchantRef: result.order.orderNumber,
            callbackTokenHash,
            currency: 'BDT',
            status: 'INITIATED',
            verifiedTrxId: null,
            rawVerificationJson: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }

        // Record checkout_session atomically
        store.sql.upsertCheckoutSession({
          id: checkoutSessionId,
          scopeKey,
          idempotencyKey: cleanIdemKey,
          customerPhone: result.order.phone,
          status: 'COMMITTED',
          orderId: result.order.id,
          riskDecision: riskReport.decision,
          payloadJson: JSON.stringify({
            orderNumber: result.order.orderNumber,
            totalPayableBdt: result.order.totalPayableBdt,
            paymentMethod,
          }),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        // Transactional outbox events written inside the same DB commit
        store.sql.enqueueOutboxEvent({
          id: generateSecureId('obx'),
          topic: 'order.created',
          idempotencyKey: `obx:order.created:${result.order.orderNumber}`,
          payload: {
            orderNumber: result.order.orderNumber,
            totalPayableBdt: result.order.totalPayableBdt,
            paymentMethod: result.order.paymentMethod,
            paymentStatus: result.order.paymentStatus,
            division: result.order.division,
            riskDecision: riskReport.decision,
          },
        });
      });

      if (committed.replayed) {
        res.status(200).json({
          order: committed.order,
          subOrders: committed.subOrders,
          idempotentReplay: true,
          trackingToken:
            committed.order.trackingToken ||
            signScopedCapabilityToken(
              'ORDER_TRACK',
              { orderNumber: committed.order.orderNumber, phone: committed.order.phone },
              30 * 86400
            ),
        });
        return;
      }

      // B15: Initiate external online payment session OUTSIDE the DB transaction using committed payment_intent
      let paymentRedirectUrl: string | undefined;
      if (paymentMethod !== 'COD' && paymentIntentId) {
        const appBaseUrl =
          process.env.APP_URL?.trim() ||
          preSnap.seoConfig?.canonicalBaseUrl?.trim() ||
          'https://baharimart.com';
        try {
          const paymentRes = await payment.initiatePayment({
            orderId: committed.order.id,
            orderNumber: committed.order.orderNumber,
            amountBdt: committed.order.totalPayableBdt,
            customerName: customerName.trim(),
            customerPhone: check.normalizedPhone,
            customerEmail: email?.trim() || undefined,
            customerAddress: effectiveAddress,
            customerDivision: effectiveDivision,
            method: paymentMethod,
            sandboxMode: gatewayConfig.sandboxMode,
            appBaseUrl,
          });

          paymentRedirectUrl = paymentRes.redirectUrl;
          store.mutateWithSqlHook(
            (draft) => {
              const ord = draft.orders.find((o) => o.id === committed.order.id);
              if (ord) {
                ord.gatewayRef = paymentRes.gatewayRef;
              }
              const tx = draft.transactions.find((t) => t.orderId === committed.order.id);
              if (tx) {
                tx.reference = paymentRes.gatewayRef;
              }
            },
            () => {
              store.sql.upsertPaymentIntent({
                id: paymentIntentId,
                orderId: committed.order.id,
                orderNumber: committed.order.orderNumber,
                gateway: paymentMethod,
                environment: paymentEnv,
                gatewayPaymentId: paymentRes.gatewayPaymentId || paymentRes.gatewayRef,
                amountBdt: committed.order.totalPayableBdt,
                amountPoisha: bdtToPoisha(committed.order.totalPayableBdt),
                merchantRef: committed.order.orderNumber,
                callbackTokenHash,
                currency: 'BDT',
                status: 'INITIATED',
                verifiedTrxId: null,
                rawVerificationJson: null,
                createdAt: nowIso,
                updatedAt: new Date().toISOString(),
              });
            }
          );
          committed.order.gatewayRef = paymentRes.gatewayRef;
        } catch (gwErr) {
          releaseUnpaidOrderReservation(committed.order.orderNumber, 'FAILED');
          res.status(502).json({
            error:
              gwErr instanceof Error
                ? gwErr.message
                : 'Payment gateway could not initialize checkout session.',
          });
          return;
        }
      }

      cache.invalidatePrefix('catalog:');
      notifications.queueOrderConfirmation(
        committed.order.orderNumber,
        committed.order.phone,
        committed.order.totalPayableBdt
      );
      queue.enqueue('DISPATCH_WEBHOOK', `wh:created:${committed.order.orderNumber}`, {
        eventName: 'order.created',
        data: {
          orderNumber: committed.order.orderNumber,
          totalPayableBdt: committed.order.totalPayableBdt,
          paymentMethod: committed.order.paymentMethod,
          paymentStatus: committed.order.paymentStatus,
          division: committed.order.division,
        },
      });

      res.status(201).json({
        order: committed.order,
        subOrders: committed.subOrders,
        trackingToken: committed.order.trackingToken,
        ...(paymentRedirectUrl ? { paymentRedirectUrl } : {}),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'IDEMPOTENCY_CONFLICT') {
        res.status(409).json({
          error: 'Idempotency key has already been used with a different checkout payload.',
        });
        return;
      }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Order creation failed' });
    }
  });

  // ---------------------------------------------------------------------------
  // Real Server-Side Payment Gateway Callbacks & Verification (CRIT-01, A09, B13)
  // ---------------------------------------------------------------------------
  const urlEncodedParser = express.urlencoded({ extended: false, limit: '64kb' });

  const handleSslCommerzCallback = async (req: Request, res: Response, isBrowserRedirect: boolean) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, string>;
    const valId = String(body.val_id || req.query.val_id || '').trim();
    const tranId = String(body.tran_id || req.query.tran_id || '').trim();
    if (!valId || !tranId) {
      res.status(400).json({ error: 'Missing SSLCommerz val_id or tran_id.' });
      return;
    }

    const db = store.snapshot();
    const order = db.orders.find((o) => o.orderNumber === tranId);
    if (!order || order.paymentMethod !== 'SSLCOMMERZ') {
      res.status(404).json({ error: 'Matching SSLCommerz order not found.' });
      return;
    }
    const gw = db.paymentGateways.find((g) => g.id === 'SSLCOMMERZ');
    const verification = await verifySslCommerzTransaction({
      valId,
      expectedOrderNumber: order.orderNumber,
      expectedAmountBdt: order.totalPayableBdt,
      sandboxMode: gw?.sandboxMode !== false,
      ipnPayload: body,
    });
    if (!verification.verified) {
      res.status(400).json({ ok: false, error: verification.error });
      return;
    }
    const finalized = finalizeVerifiedOnlinePayment(order.orderNumber, verification);
    if (!finalized.ok) {
      res.status(409).json({ ok: false, error: finalized.error });
      return;
    }
    if (isBrowserRedirect) {
      res.redirect(302, `/track?orderNumber=${encodeURIComponent(order.orderNumber)}&paid=1`);
      return;
    }
    res.json({
      ok: true,
      orderNumber: order.orderNumber,
      paymentStatus: finalized.order?.paymentStatus || 'PAID',
    });
  };

  router.post(
    '/payments/sslcommerz/ipn',
    urlEncodedParser,
    asyncHandler((req, res) => handleSslCommerzCallback(req, res, false))
  );
  router.post(
    '/payments/sslcommerz/success',
    urlEncodedParser,
    asyncHandler((req, res) => handleSslCommerzCallback(req, res, true))
  );
  // B09: Authenticate fail/cancel callbacks via intent-bound callback token before mutating pending orders
  const verifyPaymentFailCancelCallback = (
    orderNumberOrPaymentId: string,
    providedToken: string,
    byGatewayId = false
  ): { ok: boolean; orderNumber?: string } => {
    const intent = byGatewayId
      ? store.sql.findPaymentIntentByOrderOrGatewayId(undefined, orderNumberOrPaymentId)
      : store.sql.findPaymentIntentByOrderOrGatewayId(orderNumberOrPaymentId);
    if (!intent || !intent.callbackTokenHash || !providedToken) {
      return { ok: false };
    }
    const providedHash = sha256Hex(providedToken);
    const a = Buffer.from(providedHash, 'utf8');
    const b = Buffer.from(intent.callbackTokenHash, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false };
    }
    return { ok: true, orderNumber: intent.orderNumber };
  };

  router.post('/payments/sslcommerz/fail', urlEncodedParser, (req, res) => {
    const tranId = String(req.body?.tran_id || '').trim();
    const cbToken = String(req.query.cb_token || req.body?.cb_token || '').trim();
    const authCheck = verifyPaymentFailCancelCallback(tranId, cbToken, false);
    if (!authCheck.ok || !authCheck.orderNumber) {
      res.status(403).json({ error: 'Unauthenticated payment failure callback rejected.' });
      return;
    }
    releaseUnpaidOrderReservation(authCheck.orderNumber, 'FAILED');
    res.redirect(302, `/track?orderNumber=${encodeURIComponent(authCheck.orderNumber)}&payment=failed`);
  });
  router.post('/payments/sslcommerz/cancel', urlEncodedParser, (req, res) => {
    const tranId = String(req.body?.tran_id || '').trim();
    const cbToken = String(req.query.cb_token || req.body?.cb_token || '').trim();
    const authCheck = verifyPaymentFailCancelCallback(tranId, cbToken, false);
    if (!authCheck.ok || !authCheck.orderNumber) {
      res.status(403).json({ error: 'Unauthenticated payment cancellation callback rejected.' });
      return;
    }
    releaseUnpaidOrderReservation(authCheck.orderNumber, 'CANCELLED');
    res.redirect(302, `/track?orderNumber=${encodeURIComponent(authCheck.orderNumber)}&payment=cancelled`);
  });

  const handleBkashCallback = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const paymentId = String(req.query.paymentID || req.body?.paymentID || '').trim();
    const status = String(req.query.status || req.body?.status || '').trim().toLowerCase();
    const cbToken = String(req.query.cb_token || req.body?.cb_token || '').trim();
    if (!paymentId) {
      res.status(400).json({ error: 'Missing bKash paymentID.' });
      return;
    }
    const intent = store.sql.findPaymentIntentByOrderOrGatewayId(undefined, paymentId);
    if (status && status !== 'success') {
      const authCheck = verifyPaymentFailCancelCallback(paymentId, cbToken, true);
      if (!authCheck.ok || !authCheck.orderNumber) {
        res.status(403).json({ error: 'Unauthenticated bKash failure/cancel callback rejected.' });
        return;
      }
      releaseUnpaidOrderReservation(authCheck.orderNumber, status === 'cancel' ? 'CANCELLED' : 'FAILED');
      res.redirect(302, `/track?payment=${encodeURIComponent(status)}`);
      return;
    }
    if (!intent || intent.gateway !== 'BKASH') {
      res.status(404).json({ error: 'Matching bKash payment intent not found.' });
      return;
    }
    const db = store.snapshot();
    const order = db.orders.find((o) => o.orderNumber === intent.orderNumber);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const gw = db.paymentGateways.find((g) => g.id === 'BKASH');
    const verification = await executeAndVerifyBkashPayment({
      paymentId,
      expectedOrderNumber: order.orderNumber,
      expectedAmountBdt: order.totalPayableBdt,
      sandboxMode: gw?.sandboxMode !== false,
    });
    if (!verification.verified) {
      res.status(400).json({ ok: false, error: verification.error });
      return;
    }
    const finalized = finalizeVerifiedOnlinePayment(order.orderNumber, verification);
    if (!finalized.ok) {
      res.status(409).json({ ok: false, error: finalized.error });
      return;
    }
    if (req.method === 'GET') {
      res.redirect(302, `/track?orderNumber=${encodeURIComponent(order.orderNumber)}&paid=1`);
      return;
    }
    res.json({
      ok: true,
      orderNumber: order.orderNumber,
      paymentStatus: finalized.order?.paymentStatus || 'PAID',
    });
  };
  router.get('/payments/bkash/callback', asyncHandler(handleBkashCallback));
  router.post('/payments/bkash/callback', asyncHandler(handleBkashCallback));

  const handleNagadCallback = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const paymentRefId = String(req.query.payment_ref_id || req.body?.payment_ref_id || '').trim();
    if (!paymentRefId) {
      res.status(400).json({ error: 'Missing Nagad payment_ref_id.' });
      return;
    }
    const intent = store.sql.findPaymentIntentByOrderOrGatewayId(undefined, paymentRefId);
    if (!intent || intent.gateway !== 'NAGAD') {
      res.status(404).json({ error: 'Matching Nagad payment intent not found.' });
      return;
    }
    const db = store.snapshot();
    const order = db.orders.find((o) => o.orderNumber === intent.orderNumber);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const gw = db.paymentGateways.find((g) => g.id === 'NAGAD');
    const verification = await verifyNagadPayment({
      paymentRefId,
      expectedOrderNumber: order.orderNumber,
      expectedAmountBdt: order.totalPayableBdt,
      sandboxMode: gw?.sandboxMode !== false,
    });
    if (!verification.verified) {
      res.status(400).json({ ok: false, error: verification.error });
      return;
    }
    const finalized = finalizeVerifiedOnlinePayment(order.orderNumber, verification);
    if (!finalized.ok) {
      res.status(409).json({ ok: false, error: finalized.error });
      return;
    }
    if (req.method === 'GET') {
      res.redirect(302, `/track?orderNumber=${encodeURIComponent(order.orderNumber)}&paid=1`);
      return;
    }
    res.json({
      ok: true,
      orderNumber: order.orderNumber,
      paymentStatus: finalized.order?.paymentStatus || 'PAID',
    });
  };
  router.get('/payments/nagad/callback', asyncHandler(handleNagadCallback));
  router.post('/payments/nagad/callback', asyncHandler(handleNagadCallback));

  // C03: Public Order Tracking with scoped capability token support & strict field projection
  router.get('/orders/track', trackRateLimiter, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const orderNumber = typeof req.query.orderNumber === 'string' ? req.query.orderNumber.trim().toUpperCase() : '';
    const phoneRaw = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    const tokenRaw = typeof req.query.token === 'string' ? req.query.token.trim() : '';

    if (!orderNumber || (!phoneRaw && !tokenRaw)) {
      res.status(400).json({ error: 'Order number and phone number (or tracking token) are required.' });
      return;
    }

    const db = store.snapshot();
    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNumber);
    let authorized = false;

    if (order && tokenRaw) {
      const claims = verifyScopedCapabilityToken(tokenRaw, 'ORDER_TRACK');
      if (claims && claims.orderNumber?.toUpperCase() === order.orderNumber.toUpperCase()) {
        authorized = true;
      }
    }
    if (order && !authorized && phoneRaw) {
      const phoneCheck = validateBdPhone(phoneRaw);
      if (phoneCheck.valid && phoneCheck.normalized === order.phone) {
        authorized = true;
      }
    }

    // Uniform 404 prevents order-number existence oracle (HIGH-06 / C03)
    if (!order || !authorized) {
      res.status(404).json({ error: 'Order not found or verification credentials do not match.' });
      return;
    }

    // Strip internal commercial/admin fields from public tracking response
    const { adminNotes: _omitAdminNotes, idempotencyKey: _omitIdem, ...publicOrder } = order;
    const subOrders = db.subOrders
      .filter((s) => s.orderId === order.id)
      .map(
        ({
          commissionRatePct: _cRate,
          commissionAmountBdt: _cAmt,
          netSellerPayoutBdt: _netPay,
          ...publicSub
        }) => publicSub
      );
    const returns = db.returns
      .filter((r) => r.orderNumber === order.orderNumber)
      .map(({ customerPhone: _cp, ...publicRet }) => publicRet);

    res.json({ order: publicOrder, subOrders, returns });
  });

  // D04: Admin binary digital asset upload (PDF, EPUB, ZIP, DOCX, XLSX, TXT) with SHA-256 verification
  const ALLOWED_DIGITAL_EXTS = new Set(['.pdf', '.epub', '.zip', '.docx', '.xlsx', '.txt']);
  router.post(
    '/admin/products/:productId/digital-asset',
    express.json({ limit: '15mb' }),
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { productId } = req.params;
      const body = (req.body || {}) as {
        variantId?: string;
        fileName?: string;
        mimeType?: string;
        dataBase64?: string;
        version?: string;
      };

      const db = store.snapshot();
      const product = db.products.find((p) => p.id === productId);
      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      const variant = product.variants.find((v) => v.id === body.variantId);
      if (!variant) {
        res.status(400).json({ error: 'Valid variantId is required' });
        return;
      }
      if (!body.dataBase64 || typeof body.dataBase64 !== 'string') {
        res.status(400).json({ error: 'Base64 file payload (dataBase64) is required' });
        return;
      }

      const safeFile = sanitizeDownloadFilename(body.fileName || `${variant.sku}.pdf`);
      const ext = path.extname(safeFile).toLowerCase();
      if (!ALLOWED_DIGITAL_EXTS.has(ext)) {
        res.status(400).json({
          error: `Unsupported digital asset file type (${ext}). Allowed: PDF, EPUB, ZIP, DOCX, XLSX, TXT.`,
        });
        return;
      }

      const cleanB64 = body.dataBase64.replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length === 0 || buf.length > 10 * 1024 * 1024) {
        res.status(400).json({ error: 'Digital asset size must be between 1 byte and 10 MB' });
        return;
      }

      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      const relPath = path.join(
        'private-digital-assets',
        product.id,
        `${variant.id}-${Date.now()}-${safeFile}`
      );
      const absPath = storage.resolveSafePath(relPath);
      fs.mkdirSync(path.dirname(absPath), { recursive: true, mode: 0o700 });
      fs.writeFileSync(absPath, buf, { mode: 0o600 });

      const nowIso = new Date().toISOString();
      const assetRow = {
        id: generateSecureId('dga'),
        productId: product.id,
        variantId: variant.id,
        storageRelPath: relPath,
        originalFilename: safeFile,
        mimeType: (body.mimeType || 'application/octet-stream').trim(),
        byteSize: buf.length,
        sha256,
        version: (body.version || 'v1').trim(),
        uploadedBy: req.auth?.staffName || req.auth?.email || 'admin',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.sql.upsertDigitalAsset(assetRow);
      store.mutate((draft) => {
        const p = draft.products.find((item) => item.id === product.id);
        const v = p?.variants.find((item) => item.id === variant.id);
        if (v) {
          v.downloadFileName = safeFile;
          v.fileSizeMb = Number(Math.max(0.1, buf.length / (1024 * 1024)).toFixed(2));
        }
      });

      recordActivity(
        req,
        'UPLOAD',
        'digital_asset',
        `Uploaded binary digital asset ${safeFile} (${buf.length} bytes, sha256:${sha256.slice(0, 12)})`,
        product.id
      );
      res.status(201).json({
        asset: {
          id: assetRow.id,
          productId: assetRow.productId,
          variantId: assetRow.variantId,
          originalFilename: assetRow.originalFilename,
          mimeType: assetRow.mimeType,
          byteSize: assetRow.byteSize,
          sha256: assetRow.sha256,
          version: assetRow.version,
        },
      });
    }
  );

  // Server-verified Instant Digital & E-Book Download Endpoint (Regression B / B07 / C03 / D04 / D13)
  router.get('/orders/:orderNumber/downloads/:itemId', trackRateLimiter, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const orderNumber = req.params.orderNumber.trim().toUpperCase();
    const itemId = decodeURIComponent(req.params.itemId || '').trim();
    const phoneRaw = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    const tokenRaw = typeof req.query.token === 'string' ? req.query.token.trim() : '';

    const db = store.snapshot();
    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNumber);
    let authorized = false;

    // C03: Strict capability token separation — ONLY DIGITAL_DOWNLOAD tokens grant downloads (NEVER ORDER_TRACK!)
    if (order && tokenRaw) {
      const cap = verifyScopedCapabilityToken(tokenRaw, 'DIGITAL_DOWNLOAD');
      if (cap && cap.orderNumber?.toUpperCase() === order.orderNumber.toUpperCase()) {
        authorized = true;
      }
    }
    if (order && !authorized) {
      const bearer = extractBearerToken(req);
      if (bearer) {
        const verified = verifyLiveSessionClaims(store, bearer);
        if (verified.valid && verified.claims.role === 'CUSTOMER' && verified.claims.customerPhone === order.phone) {
          authorized = true;
        }
      }
    }
    if (order && !authorized && phoneRaw) {
      const phoneCheck = validateBdPhone(phoneRaw);
      if (phoneCheck.valid && phoneCheck.normalized === order.phone) {
        authorized = true;
      }
    }
    if (!order || !authorized) {
      res.status(404).json({ error: 'Order not found or verified credentials do not match.' });
      return;
    }

    if (order.paymentStatus === 'REFUNDED') {
      res.status(403).json({ error: 'Download revoked because this order was fully refunded' });
      return;
    }

    // Regression B fix: PARTIAL_PAID (e.g. after partial refund of a sibling sub-order) MUST NOT block
    // unrefunded sibling digital items — authorize strictly via independent item-level digital_entitlements!
    if (order.paymentStatus !== 'PAID' && order.paymentStatus !== 'PARTIAL_PAID') {
      res.status(403).json({ error: 'Payment must be verified before downloading digital items' });
      return;
    }

    const deliverable = (order.digitalDeliverables || []).find(
      (d) => d.itemId === itemId || d.variantId === itemId
    );
    if (!deliverable) {
      res.status(404).json({ error: 'Digital deliverable not found for this order' });
      return;
    }

    const entitlement = store.sql.findDigitalEntitlement(
      order.id,
      deliverable.productId,
      deliverable.variantId
    );
    if (entitlement?.status === 'REVOKED' || !deliverable.unlocked) {
      res.status(403).json({ error: 'Download revoked because this digital item was refunded' });
      return;
    }
    if (entitlement && entitlement.status !== 'ACTIVE') {
      res.status(403).json({ error: 'Digital entitlement is not active for this item' });
      return;
    }

    // D04: Serve real uploaded binary asset when present in SQL digital_assets
    const binaryAsset = store.sql.getDigitalAsset(deliverable.productId, deliverable.variantId);
    if (binaryAsset) {
      const assetPath = storage.resolveSafePath(binaryAsset.storageRelPath);
      if (fs.existsSync(assetPath)) {
        const safeBinaryName = sanitizeDownloadFilename(binaryAsset.originalFilename);
        res.setHeader('Content-Type', binaryAsset.mimeType || 'application/octet-stream');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Asset-SHA256', entitlement?.assetSha256 || binaryAsset.sha256);
        res.setHeader('X-Asset-Version', entitlement?.assetVersion || binaryAsset.version);
        if (entitlement) {
          res.setHeader('X-Entitlement-Id', entitlement.id);
        }
        res.setHeader('Content-Disposition', `attachment; filename="${safeBinaryName}"`);
        fs.createReadStream(assetPath).pipe(res);
        return;
      }
    }

    if (process.env.NODE_ENV === 'production') {
      res.status(409).json({
        error:
          'Binary digital file is not yet uploaded for this product. Please contact BahariMart support.',
      });
      return;
    }

    const product = db.products.find((p) => p.id === deliverable.productId);
    const safeFileName = sanitizeDownloadFilename(deliverable.fileName || `${deliverable.sku}.txt`);

    const lines: string[] = [
      '====================================================================',
      '  BAHARIMART VERIFIED DIGITAL DELIVERY & LICENSE CERTIFICATE',
      '====================================================================',
      `Order Number   : ${order.orderNumber}`,
      `Buyer Name     : ${order.customerName}`,
      `Verified Phone : ${order.phone}`,
      `Payment Ref    : ${order.paymentMethod} (${order.gatewayRef})`,
      `Issued At      : ${order.createdAt}`,
      '--------------------------------------------------------------------',
      `Product        : ${deliverable.titleEn} / ${deliverable.titleBn}`,
      `Edition / Pack : ${deliverable.variantLabelEn} (${deliverable.sku})`,
      `System Type    : ${deliverable.productType.toUpperCase()}`,
      `Format & Size  : ${deliverable.fileFormat} (${deliverable.fileSizeMb} MB)`,
      '====================================================================',
      '',
    ];

    if (deliverable.productType === 'book' && product?.bookMeta) {
      lines.push(
        `Author         : ${product.bookMeta.authorNameBn} (${product.bookMeta.authorName})`,
        `Publisher      : ${product.bookMeta.publisherNameBn} (${product.bookMeta.publisherName})`,
        `ISBN           : ${product.bookMeta.isbn}`,
        `Edition        : ${product.bookMeta.edition} · ${product.bookMeta.pages} Pages`,
        '',
        '--- E-BOOK UNICODE EDITION CONTENT ---',
        ''
      );
      for (const page of product.bookMeta.previewPages) {
        lines.push(`## ${page.title}`, '', page.content, '');
      }
      lines.push(
        '--------------------------------------------------------------------',
        'DRM-Free Personal Reading Copy · baharimart.com'
      );
    } else {
      lines.push(
        `Version        : ${product?.digitalMeta?.version || 'v2.4 (2026)'}`,
        `Compatibility  : ${product?.digitalMeta?.compatibility || 'MS Word, Excel, PDF Reader'}`,
        `License        : ${product?.digitalMeta?.licenseType || 'Single Institution / Personal License'}`,
        '',
        '--- INCLUDED DIGITAL PACKAGE OVERVIEW ---',
        product?.descriptionBn || product?.descriptionEn || 'BahariMart verified digital asset pack.',
        '',
        product?.digitalMeta?.sampleNotes ||
          'Ready-to-use A4 formatted digital template package with Bangla Unicode support.',
        '',
        '1. Main Editable Template (A4 Print & Office Ready)',
        '2. Bangla Unicode & Official Checklist Reference Sheet',
        '3. Verification & Printing Guidelines for Bangladesh Institutions',
        '',
        '--------------------------------------------------------------------',
        'Verified Official Digital Delivery · baharimart.com'
      );
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.send(lines.join('\n'));
  });

  router.post('/orders/:orderNumber/return', trackRateLimiter, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const orderNumber = req.params.orderNumber.trim().toUpperCase();
    const { phone, subOrderId, reason } = req.body as {
      phone: string;
      subOrderId: string;
      reason: string;
    };

    const phoneCheck = validateBdPhone(phone || '');
    if (!phoneCheck.valid) {
      res.status(400).json({ error: 'Valid phone number required to verify order ownership' });
      return;
    }
    if (!reason || reason.trim().length < 5) {
      res.status(400).json({ error: 'Please specify a return reason (at least 5 characters)' });
      return;
    }

    try {
      const created = store.mutate((draft) => {
        const order = draft.orders.find((o) => o.orderNumber === orderNumber);
        if (!order || order.phone !== phoneCheck.normalized) {
          throw new Error('Order not found or phone mismatch');
        }
        const sub = draft.subOrders.find((s) => s.id === subOrderId && s.orderId === order.id);
        if (!sub) {
          throw new Error('Vendor sub-order not found');
        }
        // MED-05: Only DELIVERED shipments are eligible for return requests
        if (sub.status !== 'DELIVERED') {
          throw new Error('Return requests can only be submitted after the shipment is marked DELIVERED');
        }
        const existingReturn = draft.returns.find((r) => r.subOrderId === sub.id && r.status !== 'REJECTED');
        if (existingReturn) {
          throw new Error('Return request already submitted for this shipment');
        }

        const nowIso = new Date().toISOString();
        sub.status = 'RETURN_REQUESTED';
        sub.updatedAt = nowIso;
        order.timeline.push({
          status: 'RETURN_REQUESTED',
          note: `Return requested for ${sub.subOrderNumber}: ${reason.trim()}`,
          at: nowIso,
        });

        const record = {
          id: generateSecureId('ret'),
          orderNumber: order.orderNumber,
          subOrderId: sub.id,
          sellerId: sub.sellerId,
          customerPhone: order.phone,
          reason: reason.trim(),
          refundAmountBdt: Math.max(0, sub.subtotalBdt - sub.promoShareBdt),
          status: 'PENDING' as const,
          createdAt: nowIso,
          resolvedAt: null,
        };
        draft.returns.unshift(record);
        return record;
      });

      res.status(201).json({ returnRequest: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to submit return' });
    }
  });

  // ---------------------------------------------------------------------------
  // Authentication (Admin, Staff, Seller + TOTP MFA + Revocable Logout)
  // ---------------------------------------------------------------------------
  function getConfiguredEnvAdminPasscode(): { raw: string; unquoted: string } | null {
    return resolveConfiguredEnvAdminPasscode(process.env.ADMIN_PASSCODE);
  }

  router.get('/auth/admin-status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const envPasscode = getConfiguredEnvAdminPasscode();
    const db = store.snapshot();
    res.json({
      configured: Boolean(envPasscode || db.adminPasswordHash),
      envOverride: Boolean(envPasscode),
      claimAllowed: process.env.NODE_ENV !== 'production' && !envPasscode && !db.adminPasswordHash,
    });
  });

  router.post('/auth/admin-claim', authRateLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    // HIGH-01: Disable public first-run admin claim in production
    if (process.env.NODE_ENV === 'production') {
      res.status(403).json({
        error: 'First-run admin claim is disabled in production. Configure ADMIN_PASSCODE via server secrets.',
      });
      return;
    }

    const envPasscode = getConfiguredEnvAdminPasscode();
    if (envPasscode) {
      res.status(409).json({
        error: 'Admin passcode is configured via server secret (ADMIN_PASSCODE). Please sign in.',
      });
      return;
    }

    const { passcode } = req.body as { passcode?: string };
    const normalized = typeof passcode === 'string' ? passcode.trim() : '';
    const policy = validatePasswordPolicy(normalized, 'ADMIN', true);
    if (!policy.valid) {
      res.status(400).json({ error: policy.error });
      return;
    }

    const passwordHash = await hashPasswordScryptAsync(normalized);
    const claimed = store.mutate((draft) => {
      if (draft.adminPasswordHash) {
        return false;
      }
      draft.adminPasswordHash = passwordHash;
      return true;
    });

    if (!claimed) {
      res.status(409).json({ error: 'Admin passcode has already been claimed. Please sign in.' });
      return;
    }

    const sec = store.sql.getAccountSecurity('ADMIN', 'super-admin');
    const token = signSessionToken(
      {
        role: 'ADMIN',
        staffName: 'Store Admin',
        roleId: 'role-super-admin',
        permissions: ['*'],
        email: 'admin@baharimart.com',
        tv: sec.tokenVersion,
      },
      getSessionTtlSeconds()
    );
    emitStructuredAuditLog({
      actorId: 'super-admin',
      actorRole: 'ADMIN',
      action: 'ADMIN_CLAIM',
      resource: 'auth',
      outcome: 'SUCCESS',
      ip: req.ip,
      summary: 'Initial Store Admin passcode claimed',
    });
    res.status(201).json({ token, role: 'ADMIN', roleId: 'role-super-admin', permissions: ['*'] });
  });

  router.post('/auth/admin-login', authRateLimiter, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { passcode, email, password, totpCode } = req.body as {
      passcode?: string;
      email?: string;
      password?: string;
      totpCode?: string;
    };

    // Staff User RBAC Email + Password Sign-In
    if (email && password) {
      const cleanEmail = email.trim().toLowerCase();
      const lockKey = `staff:${cleanEmail}`;
      const lock = store.sql.isIdentifierLocked(lockKey);
      if (lock.locked) {
        res.status(429).json({
          error: `Account temporarily locked due to failed sign-in attempts. Try again in ${lock.retryAfterSec}s.`,
        });
        return;
      }

      const db = store.snapshot();
      const cred = db.staffCredentials.find((c) => c.email.toLowerCase() === cleanEmail);
      const staff = cred ? db.staffUsers.find((u) => u.id === cred.staffId) : undefined;
      const pwValid = cred ? await verifyPasswordScryptAsync(password, cred.passwordHash) : false;
      if (!cred || !staff || !pwValid) {
        store.sql.recordFailedAuthAttempt(lockKey, 5, 15);
        emitStructuredAuditLog({
          actorId: cleanEmail,
          actorRole: 'STAFF',
          action: 'LOGIN',
          resource: 'auth',
          outcome: 'FAILURE',
          ip: req.ip,
          summary: `Failed staff sign-in for ${cleanEmail}`,
        });
        res.status(401).json({ error: 'Invalid staff email or password' });
        return;
      }
      if (staff.status !== 'ACTIVE') {
        res.status(403).json({ error: 'This staff account is suspended' });
        return;
      }

      const sec = store.sql.getAccountSecurity('STAFF', staff.id);
      if (sec.mfaEnabled && sec.mfaSecretEnc) {
        if (!totpCode?.trim()) {
          res.status(202).json({
            mfaRequired: true,
            message: 'Enter your 6-digit authenticator code or a recovery code.',
          });
          return;
        }
        const mfaRes = verifyTotpOrRecoveryCode({
          secretEncrypted: sec.mfaSecretEnc,
          code: totpCode,
          recoveryCodeHashes: sec.mfaRecoveryHashes,
        });
        if (!mfaRes.valid) {
          store.sql.recordFailedAuthAttempt(lockKey, 5, 15);
          res.status(401).json({ error: 'Invalid MFA verification code' });
          return;
        }
        if (mfaRes.usedRecoveryHash) {
          store.sql.saveMfaConfig('STAFF', staff.id, {
            enabled: true,
            secretEnc: sec.mfaSecretEnc,
            recoveryHashes: sec.mfaRecoveryHashes.filter((h) => h !== mfaRes.usedRecoveryHash),
          });
        }
      }

      store.sql.clearAuthLockout(lockKey);
      const role = db.roles.find((r) => r.id === staff.roleId);
      const permissions = Array.isArray(role?.permissions) ? role.permissions : [];
      store.mutate((draft) => {
        const target = draft.staffUsers.find((u) => u.id === staff.id);
        if (target) target.lastLoginAt = new Date().toISOString();
      });
      const staffSessionTtl = getSessionTtlSeconds();
      const staffSessionJti = generateSecureId('ses', 12);
      const token = signSessionToken(
        {
          role: 'ADMIN',
          staffId: staff.id,
          staffName: staff.name,
          roleId: staff.roleId,
          permissions,
          email: staff.email,
          tv: sec.tokenVersion,
          mfaVerified: sec.mfaEnabled,
          jti: staffSessionJti,
        },
        staffSessionTtl
      );
      store.sql.createUserSession({
        jti: staffSessionJti,
        actorType: 'STAFF',
        actorId: staff.id,
        mfaVerified: sec.mfaEnabled,
        ip: req.ip || null,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 240) || null,
        revokedAt: null,
        expiresAt: new Date(Date.now() + staffSessionTtl * 1000).toISOString(),
        createdAt: new Date().toISOString(),
      });
      emitStructuredAuditLog({
        actorId: staff.id,
        actorRole: staff.roleId,
        action: 'LOGIN',
        resource: 'auth',
        outcome: 'SUCCESS',
        ip: req.ip,
        summary: `Staff ${staff.email} signed in`,
      });
      res.json({
        token,
        role: 'ADMIN',
        staffName: staff.name,
        roleId: staff.roleId,
        permissions,
        mfaEnabled: sec.mfaEnabled,
      });
      return;
    }

    const normalized = typeof passcode === 'string' ? passcode.trim() : '';
    if (!normalized) {
      res.status(400).json({ error: 'Passcode is required' });
      return;
    }

    const adminLockKey = 'admin:super-admin';
    const adminLock = store.sql.isIdentifierLocked(adminLockKey);
    if (adminLock.locked) {
      res.status(429).json({
        error: `Admin login temporarily locked. Try again in ${adminLock.retryAfterSec}s.`,
      });
      return;
    }

    const envPasscode = getConfiguredEnvAdminPasscode();
    let authenticated = false;
    if (envPasscode) {
      authenticated =
        timingSafeStringEqual(passcode ?? '', envPasscode.raw) ||
        timingSafeStringEqual(normalized, envPasscode.raw) ||
        timingSafeStringEqual(normalized, envPasscode.unquoted);
      if (!authenticated) {
        store.sql.recordFailedAuthAttempt(adminLockKey, 5, 15);
        emitStructuredAuditLog({
          actorId: 'super-admin',
          actorRole: 'ADMIN',
          action: 'LOGIN',
          resource: 'auth',
          outcome: 'FAILURE',
          ip: req.ip,
          summary: 'Failed Super Admin login attempt (env passcode mismatch)',
        });
        res.status(401).json({ error: 'Invalid admin passcode.' });
        return;
      }
    } else {
      const db = store.snapshot();
      if (!db.adminPasswordHash) {
        res.status(409).json({ error: 'Admin passcode is not set up yet' });
        return;
      }
      authenticated = await verifyPasswordScryptAsync(normalized, db.adminPasswordHash);
      if (!authenticated) {
        store.sql.recordFailedAuthAttempt(adminLockKey, 5, 15);
        emitStructuredAuditLog({
          actorId: 'super-admin',
          actorRole: 'ADMIN',
          action: 'LOGIN',
          resource: 'auth',
          outcome: 'FAILURE',
          ip: req.ip,
          summary: 'Failed Super Admin login attempt',
        });
        res.status(401).json({ error: 'Invalid admin passcode' });
        return;
      }
    }

    const sec = store.sql.getAccountSecurity('ADMIN', 'super-admin');
    if (sec.mfaEnabled && sec.mfaSecretEnc) {
      if (!totpCode?.trim()) {
        res.status(202).json({
          mfaRequired: true,
          message: 'Enter your 6-digit authenticator code or a recovery code.',
        });
        return;
      }
      const mfaRes = verifyTotpOrRecoveryCode({
        secretEncrypted: sec.mfaSecretEnc,
        code: totpCode,
        recoveryCodeHashes: sec.mfaRecoveryHashes,
      });
      if (!mfaRes.valid) {
        store.sql.recordFailedAuthAttempt(adminLockKey, 5, 15);
        res.status(401).json({ error: 'Invalid MFA verification code' });
        return;
      }
      if (mfaRes.usedRecoveryHash) {
        store.sql.saveMfaConfig('ADMIN', 'super-admin', {
          enabled: true,
          secretEnc: sec.mfaSecretEnc,
          recoveryHashes: sec.mfaRecoveryHashes.filter((h) => h !== mfaRes.usedRecoveryHash),
        });
      }
    }

    store.sql.clearAuthLockout(adminLockKey);
    const adminSessionTtl = getSessionTtlSeconds();
    const adminSessionJti = generateSecureId('ses', 12);
    const token = signSessionToken(
      {
        role: 'ADMIN',
        staffName: 'Store Admin',
        roleId: 'role-super-admin',
        permissions: ['*'],
        email: 'admin@baharimart.com',
        tv: sec.tokenVersion,
        mfaVerified: sec.mfaEnabled,
        jti: adminSessionJti,
      },
      adminSessionTtl
    );
    store.sql.createUserSession({
      jti: adminSessionJti,
      actorType: 'ADMIN',
      actorId: 'super-admin',
      mfaVerified: sec.mfaEnabled,
      ip: req.ip || null,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 240) || null,
      revokedAt: null,
      expiresAt: new Date(Date.now() + adminSessionTtl * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    });
    emitStructuredAuditLog({
      actorId: 'super-admin',
      actorRole: 'ADMIN',
      action: 'LOGIN',
      resource: 'auth',
      outcome: 'SUCCESS',
      ip: req.ip,
      summary: 'Super Admin signed in',
    });
    res.json({
      token,
      role: 'ADMIN',
      staffName: 'Store Admin',
      roleId: 'role-super-admin',
      permissions: ['*'],
      mfaEnabled: sec.mfaEnabled,
    });
  }));

  // Revocable server-side logout (HIGH-08 / C02)
  router.post('/auth/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(req);
    if (token) {
      const verified = verifyLiveSessionClaims(store, token);
      if (verified.valid && verified.claims.jti) {
        store.sql.revokeToken(verified.claims.jti, verified.claims.exp);
        store.sql.revokeUserSession(verified.claims.jti);
        emitStructuredAuditLog({
          actorId:
            verified.claims.staffId ||
            verified.claims.sellerId ||
            verified.claims.customerId ||
            'super-admin',
          actorRole: verified.claims.role,
          action: 'LOGOUT',
          resource: 'auth',
          outcome: 'SUCCESS',
          ip: req.ip,
          summary: 'Session revoked via logout',
        });
      }
    }
    res.json({ ok: true });
  });

  // TOTP MFA Enrollment / Confirmation / Disable for Admin, Staff & Seller
  function resolveMfaSubject(req: AuthenticatedRequest): {
    accountType: 'ADMIN' | 'STAFF' | 'SELLER';
    accountId: string;
    label: string;
  } | null {
    if (!req.auth) return null;
    if (req.auth.role === 'ADMIN') {
      if (req.auth.staffId) {
        return {
          accountType: 'STAFF',
          accountId: req.auth.staffId,
          label: req.auth.email || req.auth.staffId,
        };
      }
      return {
        accountType: 'ADMIN',
        accountId: 'super-admin',
        label: req.auth.email || 'admin@baharimart.com',
      };
    }
    if (req.auth.role === 'SELLER' && req.auth.sellerId) {
      return {
        accountType: 'SELLER',
        accountId: req.auth.sellerId,
        label: req.auth.email || req.auth.sellerId,
      };
    }
    return null;
  }

  const requireAdminOrSeller = (req: AuthenticatedRequest, res: Response, next: () => void) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const verified = verifyLiveSessionClaims(store, token);
    if (!verified.valid) {
      res.status(verified.status).json({ error: verified.error });
      return;
    }
    if (verified.claims.role !== 'ADMIN' && verified.claims.role !== 'SELLER') {
      res.status(403).json({ error: 'MFA enrollment is restricted to Admin, Staff, and Seller accounts.' });
      return;
    }
    req.auth = verified.claims;
    next();
  };

  router.post('/auth/mfa/enroll', requireAdminOrSeller, async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const subject = resolveMfaSubject(req);
    if (!subject) {
      res.status(403).json({ error: 'Unsupported account type for MFA' });
      return;
    }
    const enrollment = await createTotpEnrollment(subject.label);
    // Store encrypted secret disabled until user proves possession with a valid TOTP code
    store.sql.saveMfaConfig(subject.accountType, subject.accountId, {
      enabled: false,
      secretEnc: enrollment.secretEncrypted,
      recoveryHashes: enrollment.recoveryCodeHashes,
    });
    res.json({
      otpauthUrl: enrollment.otpauthUri,
      qrDataUrl: enrollment.qrCodeDataUrl,
      secret: enrollment.secretBase32,
      secretBase32: enrollment.secretBase32,
      recoveryCodes: enrollment.recoveryCodes,
    });
  });

  router.post('/auth/mfa/confirm', requireAdminOrSeller, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const subject = resolveMfaSubject(req);
    if (!subject) {
      res.status(403).json({ error: 'Unsupported account type' });
      return;
    }
    const { totpCode, code } = (req.body || {}) as { totpCode?: string; code?: string };
    const sec = store.sql.getAccountSecurity(subject.accountType, subject.accountId);
    if (!sec.mfaSecretEnc) {
      res.status(400).json({ error: 'Start MFA enrollment first.' });
      return;
    }
    const check = verifyTotpOrRecoveryCode({
      secretEncrypted: sec.mfaSecretEnc,
      code: totpCode || code || '',
      recoveryCodeHashes: [],
    });
    if (!check.valid) {
      res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
      return;
    }
    store.sql.saveMfaConfig(subject.accountType, subject.accountId, {
      enabled: true,
      secretEnc: sec.mfaSecretEnc,
      recoveryHashes: sec.mfaRecoveryHashes,
    });
    res.json({ ok: true, mfaEnabled: true });
  });

  router.post('/auth/mfa/disable', requireAdminOrSeller, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const subject = resolveMfaSubject(req);
    if (!subject) {
      res.status(403).json({ error: 'Unsupported account type' });
      return;
    }
    const { totpCode, code } = (req.body || {}) as { totpCode?: string; code?: string };
    const sec = store.sql.getAccountSecurity(subject.accountType, subject.accountId);
    if (sec.mfaEnabled && sec.mfaSecretEnc) {
      const check = verifyTotpOrRecoveryCode({
        secretEncrypted: sec.mfaSecretEnc,
        code: totpCode || code || '',
        recoveryCodeHashes: sec.mfaRecoveryHashes,
      });
      if (!check.valid) {
        res.status(401).json({ error: 'Valid authenticator or recovery code required to disable MFA.' });
        return;
      }
    }
    store.sql.saveMfaConfig(subject.accountType, subject.accountId, {
      enabled: false,
      secretEnc: null,
      recoveryHashes: [],
    });
    res.json({ ok: true, mfaEnabled: false });
  });

  router.post('/auth/seller-register', authRateLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { storeName, storeNameBn, ownerName, email, phone, city, password, turnstileToken } = req.body as {
      storeName: string;
      storeNameBn?: string;
      ownerName: string;
      email: string;
      phone: string;
      city: string;
      password: string;
      turnstileToken?: string;
    };

    const turnstile = await verifyTurnstileChallenge(turnstileToken, req.ip);
    if (!turnstile.ok) {
      res.status(400).json({ error: turnstile.error || 'Bot verification failed.' });
      return;
    }

    if (!storeName || storeName.trim().length < 2) {
      res.status(400).json({ error: 'Store name is required' });
      return;
    }
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid email is required' });
      return;
    }
    const pwPolicy = validatePasswordPolicy(password || '', 'SELLER', true);
    if (!pwPolicy.valid) {
      res.status(400).json({ error: pwPolicy.error });
      return;
    }
    const phoneCheck = validateBdPhone(phone || '');
    if (!phoneCheck.valid) {
      res.status(400).json({ error: 'Valid 11-digit Bangladesh phone number required' });
      return;
    }

    try {
      const passwordHash = await hashPasswordScryptAsync(password);
      const created = store.mutate((draft) => {
        const normalizedEmail = email.trim().toLowerCase();
        if (draft.sellers.some((s) => s.email.toLowerCase() === normalizedEmail)) {
          throw new Error('A seller account with this email already exists');
        }
        const id = generateSecureId('seller');
        const slug = storeName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        // HIGH-02: New sellers default to PENDING until admin KYC approval
        const newSeller = {
          id,
          slug: `${slug || 'vendor'}-${Date.now().toString(36).slice(-4)}`,
          storeName: storeName.trim(),
          storeNameBn: (storeNameBn || storeName).trim(),
          ownerName: (ownerName || storeName).trim(),
          email: normalizedEmail,
          phone: phoneCheck.normalized,
          city: (city || 'Dhaka').trim(),
          commissionRatePct: 10,
          status: 'PENDING' as const,
          verified: false,
          joinedAt: new Date().toISOString(),
        };
        draft.sellers.push(newSeller);
        draft.sellerCredentials.push({
          sellerId: id,
          email: normalizedEmail,
          passwordHash,
        });
        return newSeller;
      });

      cache.invalidatePrefix('catalog:');
      emitStructuredAuditLog({
        actorId: created.id,
        actorRole: 'SELLER',
        action: 'SELLER_REGISTER',
        resource: 'seller',
        resourceId: created.id,
        outcome: 'SUCCESS',
        ip: req.ip,
        summary: `New seller application submitted (${created.storeName}) — status PENDING KYC`,
      });
      res.status(201).json({
        pendingApproval: true,
        message: 'Seller application submitted. An administrator must approve your store before you can sign in.',
        seller: created,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed' });
    }
  });

  router.post('/auth/seller-login', authRateLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { email, password, totpCode } = req.body as {
      email?: string;
      password?: string;
      totpCode?: string;
    };
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const lockKey = `seller:${cleanEmail}`;
    const lock = store.sql.isIdentifierLocked(lockKey);
    if (lock.locked) {
      res.status(429).json({
        error: `Vendor sign-in temporarily locked. Try again in ${lock.retryAfterSec}s.`,
      });
      return;
    }

    const db = store.snapshot();
    const cred = db.sellerCredentials.find((c) => c.email.toLowerCase() === cleanEmail);
    const pwValid = cred ? await verifyPasswordScryptAsync(password, cred.passwordHash) : false;
    if (!cred || !pwValid) {
      store.sql.recordFailedAuthAttempt(lockKey, 5, 15);
      emitStructuredAuditLog({
        actorId: cleanEmail,
        actorRole: 'SELLER',
        action: 'LOGIN',
        resource: 'auth',
        outcome: 'FAILURE',
        ip: req.ip,
        summary: `Failed seller login for ${cleanEmail}`,
      });
      res.status(401).json({ error: 'Invalid seller email or password' });
      return;
    }

    const seller = db.sellers.find((s) => s.id === cred.sellerId);
    if (!seller) {
      res.status(404).json({ error: 'Seller profile not found' });
      return;
    }
    if (seller.status === 'PENDING') {
      res.status(403).json({
        error: 'Your vendor application is pending administrator approval.',
      });
      return;
    }
    if (seller.status !== 'ACTIVE') {
      res.status(403).json({
        error: 'This vendor account is currently suspended. Contact store administration.',
      });
      return;
    }

    const sec = store.sql.getAccountSecurity('SELLER', seller.id);
    if (sec.mfaEnabled && sec.mfaSecretEnc) {
      if (!totpCode?.trim()) {
        res.status(202).json({
          mfaRequired: true,
          message: 'Enter your 6-digit authenticator code or a recovery code.',
        });
        return;
      }
      const mfaRes = verifyTotpOrRecoveryCode({
        secretEncrypted: sec.mfaSecretEnc,
        code: totpCode,
        recoveryCodeHashes: sec.mfaRecoveryHashes,
      });
      if (!mfaRes.valid) {
        store.sql.recordFailedAuthAttempt(lockKey, 5, 15);
        res.status(401).json({ error: 'Invalid MFA verification code' });
        return;
      }
      if (mfaRes.usedRecoveryHash) {
        store.sql.saveMfaConfig('SELLER', seller.id, {
          enabled: true,
          secretEnc: sec.mfaSecretEnc,
          recoveryHashes: sec.mfaRecoveryHashes.filter((h) => h !== mfaRes.usedRecoveryHash),
        });
      }
    }

    store.sql.clearAuthLockout(lockKey);
    const token = signSessionToken(
      {
        role: 'SELLER',
        sellerId: seller.id,
        email: seller.email,
        tv: sec.tokenVersion,
        mfaVerified: sec.mfaEnabled,
      },
      getSessionTtlSeconds()
    );
    emitStructuredAuditLog({
      actorId: seller.id,
      actorRole: 'SELLER',
      action: 'LOGIN',
      resource: 'auth',
      outcome: 'SUCCESS',
      ip: req.ip,
      summary: `Seller ${seller.email} signed in`,
    });
    res.json({ token, seller, mfaEnabled: sec.mfaEnabled });
  });

  // Helper: compute verified withdrawable seller payout (HIGH-02)
  function computeSellerFinancials(
    db: ReturnType<CommerceStore['snapshot']>,
    sellerId: string
  ) {
    const mySubOrders = db.subOrders.filter((s) => s.sellerId === sellerId);
    const mySettlements = db.settlements.filter((st) => st.sellerId === sellerId);
    const orderById = new Map(db.orders.map((o) => [o.id, o]));
    const holdMs = getSellerPayoutHoldDays() * 24 * 60 * 60 * 1000;
    const nowMs = Date.now();

    const validSubOrders = mySubOrders.filter(
      (s) => s.status !== 'REFUNDED' && s.status !== 'CANCELLED'
    );
    const grossSalesBdt = validSubOrders.reduce((sum, s) => sum + s.subtotalBdt, 0);
    const totalCommissionBdt = validSubOrders.reduce((sum, s) => sum + s.commissionAmountBdt, 0);

    // Strictly count DELIVERED + real PAID sub-orders past return holdback window (B04, B10)
    // PAID_SANDBOX orders are NEVER eligible for real vendor disbursement.
    const eligibleForPayout = mySubOrders.filter((s) => {
      if (s.status !== 'DELIVERED') return false;
      const parent = orderById.get(s.orderId);
      if (!parent) return false;
      if (parent.paymentStatus !== 'PAID') {
        return false;
      }
      const deliveredAtMs = Date.parse(s.deliveredAt || s.updatedAt || s.createdAt) || nowMs;
      return nowMs - deliveredAtMs >= holdMs;
    });

    const withdrawableEarnedBdt = eligibleForPayout.reduce(
      (sum, s) => sum + s.netSellerPayoutBdt,
      0
    );
    const pendingClearanceBdt = validSubOrders
      .filter((s) => !eligibleForPayout.includes(s))
      .reduce((sum, s) => sum + s.netSellerPayoutBdt, 0);
    const disbursedBdt = mySettlements.reduce((sum, st) => sum + st.amountBdt, 0);
    const availableBalanceBdt = Math.max(0, withdrawableEarnedBdt - disbursedBdt);

    return {
      mySubOrders,
      mySettlements,
      grossSalesBdt,
      totalCommissionBdt,
      availableBalanceBdt,
      pendingClearanceBdt,
    };
  }

  // ---------------------------------------------------------------------------
  // Seller Center Routes (Strict Vendor Isolation via Live Verified Bearer Token)
  // ---------------------------------------------------------------------------
  router.get('/seller/overview', requireRole('SELLER'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sellerId = req.auth!.sellerId!;
    const db = store.snapshot();
    const seller = db.sellers.find((s) => s.id === sellerId);
    if (!seller) {
      res.status(404).json({ error: 'Seller not found' });
      return;
    }

    const myProducts = db.products.filter((p) => p.sellerId === sellerId);
    const fin = computeSellerFinancials(db, sellerId);

    res.json({
      seller,
      metrics: {
        activeSkus: myProducts.reduce((sum, p) => sum + p.variants.length, 0),
        pendingOrders: fin.mySubOrders.filter((s) => s.status === 'PENDING' || s.status === 'CONFIRMED').length,
        grossSalesBdt: fin.grossSalesBdt,
        totalCommissionBdt: fin.totalCommissionBdt,
        availableBalanceBdt: fin.availableBalanceBdt,
        pendingClearanceBdt: fin.pendingClearanceBdt,
      },
      products: myProducts,
      subOrders: fin.mySubOrders,
      settlements: fin.mySettlements,
    });
  });

  router.patch(
    '/seller/orders/:subOrderId/status',
    requireRole('SELLER'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const sellerId = req.auth!.sellerId!;
      const { subOrderId } = req.params;
      const { status } = req.body as { status: OrderStatus };

      try {
        const updated = store.mutate((draft) => {
          const sub = draft.subOrders.find((s) => s.id === subOrderId && s.sellerId === sellerId);
          if (!sub) {
            throw new Error('Sub-order not found for your store');
          }
          // HIGH-02: Enforce strict state machine; sellers cannot self-mark DELIVERED or mutate terminal states
          const allowedNext = SELLER_ALLOWED_TRANSITIONS[sub.status] || [];
          if (!allowedNext.includes(status)) {
            throw new Error(
              `Invalid transition from ${sub.status} to ${status}. Delivery confirmation requires verified courier webhook or admin action.`
            );
          }
          const nowIso = new Date().toISOString();
          const prevStatus = sub.status;
          applySubOrderInventoryTransition(draft.products, sub.items, prevStatus, status);
          sub.status = status;
          sub.updatedAt = nowIso;

          const parentOrder = draft.orders.find((o) => o.id === sub.orderId);
          if (parentOrder) {
            parentOrder.timeline.push({
              status,
              note: `${sub.sellerName} (${sub.subOrderNumber}) updated status to ${status}`,
              at: nowIso,
            });
          }
          return sub;
        });

        cache.invalidatePrefix('catalog:');
        queue.enqueue('DISPATCH_WEBHOOK', `wh:status:${updated.id}:${status}:${Date.now()}`, {
          eventName: 'order.status_updated',
          data: {
            orderNumber: updated.orderNumber,
            subOrderNumber: updated.subOrderNumber,
            status,
            updatedBy: 'SELLER',
          },
        });
        res.json({ subOrder: updated });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to update status';
        res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
      }
    }
  );

  interface CreateTypedProductBody {
    productType?: ProductType;
    titleEn: string;
    titleBn?: string;
    subtitleEn?: string;
    subtitleBn?: string;
    descriptionEn?: string;
    descriptionBn?: string;
    categorySlug?: string;
    originEn?: string;
    variantLabelEn?: string;
    priceBdt: number;
    stock?: number;
    weightGrams?: number;
    sku?: string;
    sellerId?: string;
    brandId?: string | null;
    sizeGuideId?: string | null;
    attributeIds?: string[];
    // Book-specific fields
    authorName?: string;
    authorNameBn?: string;
    publisherName?: string;
    publisherNameBn?: string;
    isbn?: string;
    pages?: number;
    edition?: string;
    binding?: string;
    includeEbook?: boolean;
    ebookPriceBdt?: number;
    previewExcerpt?: string;
    // Digital-specific fields
    fileFormat?: string;
    fileSizeMb?: number;
    version?: string;
    compatibility?: string;
    licenseType?: string;
    downloadFileName?: string;
    sampleNotes?: string;
    pageLayout?: ProductPageLayout;
    landingConfig?: ProductLandingConfig;
  }

  function createTypedProductForSeller(
    sellerId: string,
    body: CreateTypedProductBody
  ): ProductRecord {
    const productType: ProductType =
      body.productType === 'book' || body.productType === 'digital' || body.productType === 'physical'
        ? body.productType
        : body.categorySlug === 'books'
          ? 'book'
          : body.categorySlug === 'documents-forms' || body.categorySlug === 'e-products'
            ? 'digital'
            : 'physical';

    const titleEn = (body.titleEn || '').trim();
    if (titleEn.length < 3) {
      throw new Error('Product title must be at least 3 characters');
    }
    const cleanPrice = Math.round(Number(body.priceBdt));
    if (!Number.isFinite(cleanPrice) || cleanPrice <= 0) {
      throw new Error('Price must be a positive number in BDT');
    }

    const cleanStock = productType === 'digital' ? 9999 : Math.round(Number(body.stock ?? 20));
    if (!Number.isFinite(cleanStock) || cleanStock < 0) {
      throw new Error('Stock cannot be negative');
    }

    if (productType === 'book') {
      if (!body.authorName || body.authorName.trim().length < 2) {
        throw new Error('Book author name is required');
      }
      if (!body.publisherName || body.publisherName.trim().length < 2) {
        throw new Error('Book publisher name is required');
      }
    }

    const categoryMeta: Record<string, { en: string; bn: string }> = {
      'organic-pantry': { en: 'Organic Pantry', bn: 'অর্গানিক খাদ্য' },
      books: { en: 'Books & Editions', bn: 'বই ও প্রকাশনা' },
      'documents-forms': { en: 'Documents & Forms', bn: 'ডকুমেন্ট ও ফরম' },
      'e-products': { en: 'Digital & e-Products', bn: 'ডিজিটাল পণ্য' },
      'dates-dryfruits': { en: 'Dates & Dry Fruits', bn: 'খেজুর ও ড্রাই ফ্রুটস' },
      'tea-botanicals': { en: 'Tea & Botanicals', bn: 'চা ও ভেষজ' },
      'electronics-care': { en: 'Electronics & Care', bn: 'ইলেকট্রনিক্স ও কেয়ার' },
    };

    const defaultCat =
      productType === 'book'
        ? 'books'
        : productType === 'digital'
          ? 'e-products'
          : 'organic-pantry';

    return store.mutate((draft) => {
      const seller = draft.sellers.find((s) => s.id === sellerId);
      if (!seller) throw new Error('Seller not found');
      const requestedSlug = (body.categorySlug || '').trim().toLowerCase();
      const managedCat = requestedSlug
        ? draft.categories.find((c) => c.slug === requestedSlug)
        : undefined;
      const resolvedCatSlug = managedCat
        ? managedCat.slug
        : requestedSlug && requestedSlug in categoryMeta
          ? requestedSlug
          : defaultCat;
      const cat = managedCat
        ? { en: managedCat.nameEn, bn: managedCat.nameBn }
        : categoryMeta[resolvedCatSlug] || { en: 'General', bn: 'সাধারণ' };
      const nowIso = new Date().toISOString();
      const stamp = Date.now().toString(36);
      const id = `prod-${stamp}`;
      const slugBase =
        titleEn
          .toLowerCase()
          .replace(/[^a-z0-9\u0980-\u09ff]+/g, '-')
          .replace(/^-|-$/g, '') || 'item';
      const slug = `${slugBase}-${stamp.slice(-4)}`;
      const baseSku = (body.sku || `BM-${stamp.toUpperCase().slice(-5)}`).trim();

      const variants: ProductVariant[] = [];
      let bookMeta: ProductRecord['bookMeta'];
      let digitalMeta: ProductRecord['digitalMeta'];
      let physicalMeta: ProductRecord['physicalMeta'];

      if (productType === 'book') {
        const authorEn = body.authorName!.trim();
        const authorBn = (body.authorNameBn || authorEn).trim();
        const pubEn = body.publisherName!.trim();
        const pubBn = (body.publisherNameBn || pubEn).trim();
        const binding = (body.binding || 'Hardcover').trim();
        const pages = Math.max(16, Math.round(Number(body.pages) || 240));
        const excerpt = (body.previewExcerpt || '').trim();

        bookMeta = {
          authorName: authorEn,
          authorNameBn: authorBn,
          authorSlug: slugifyTag(authorEn) || `author-${stamp.slice(-4)}`,
          publisherName: pubEn,
          publisherNameBn: pubBn,
          publisherSlug: slugifyTag(pubEn) || `publisher-${stamp.slice(-4)}`,
          isbn: (body.isbn || `978-984-${Math.floor(100000 + Math.random() * 899999)}`).trim(),
          pages,
          edition: (body.edition || '1st Edition (2026)').trim(),
          language: 'বাংলা (Bengali)',
          binding: body.includeEbook ? `${binding} / E-Book` : binding,
          previewPages: [
            {
              title: 'নমুনা অংশ (Look Inside Preview)',
              content:
                excerpt ||
                `${(body.titleBn || titleEn).trim()} — ${authorBn} রচিত এবং ${pubBn} থেকে প্রকাশিত।`,
            },
          ],
        };

        variants.push({
          id: `var-${stamp}-pr`,
          sku: `${baseSku}-PR`,
          labelEn: (body.variantLabelEn || `Printed ${binding}`).trim(),
          labelBn: `প্রিন্টেড ${binding}`,
          priceBdt: cleanPrice,
          stock: cleanStock,
          reservedStock: 0,
          weightGrams: Math.max(150, Math.round(Number(body.weightGrams) || 400)),
          fulfillmentMode: 'physical',
          formatKind: 'printed',
          unlimitedStock: false,
        });

        if (body.includeEbook) {
          const ebPrice = Math.round(Number(body.ebookPriceBdt) || Math.max(80, Math.round(cleanPrice * 0.45)));
          const ebFile = sanitizeDownloadFilename(`${slug}-ebook.txt`);
          digitalMeta = {
            fileFormat: 'PDF + EPUB (Unicode)',
            fileSizeMb: 3.2,
            version: '2026 e-Edition',
            compatibility: 'Mobile, Tablet, Kindle & Desktop PDF Reader',
            licenseType: 'Personal Reading License',
            downloadFileName: ebFile,
          };
          variants.push({
            id: `var-${stamp}-ebk`,
            sku: `${baseSku}-EBK`,
            labelEn: 'E-Book (PDF + EPUB)',
            labelBn: 'ই-বুক (PDF + EPUB)',
            priceBdt: ebPrice,
            stock: 9999,
            reservedStock: 0,
            weightGrams: 0,
            fulfillmentMode: 'digital',
            formatKind: 'ebook',
            unlimitedStock: true,
            fileFormat: 'PDF + EPUB',
            fileSizeMb: 3.2,
            downloadFileName: ebFile,
          });
        }
      } else if (productType === 'digital') {
        const format = (body.fileFormat || 'DOCX + PDF').trim();
        const sizeMb = Math.max(0.2, Number(body.fileSizeMb) || 3.5);
        const dlFile = sanitizeDownloadFilename(body.downloadFileName || `${slug}.txt`);
        digitalMeta = {
          fileFormat: format,
          fileSizeMb: Number(sizeMb.toFixed(1)),
          version: (body.version || 'v1.0 (2026)').trim(),
          compatibility: (body.compatibility || 'MS Word, Excel, Google Docs & PDF Reader').trim(),
          licenseType: (body.licenseType || 'Single Institution / Personal Use').trim(),
          downloadFileName: dlFile,
          sampleNotes: (body.sampleNotes || '').trim() || undefined,
        };
        variants.push({
          id: `var-${stamp}-dig`,
          sku: baseSku,
          labelEn: (body.variantLabelEn || `Digital Pack (${format})`).trim(),
          labelBn: `ডিজিটাল ফাইল (${format})`,
          priceBdt: cleanPrice,
          stock: 9999,
          reservedStock: 0,
          weightGrams: 0,
          fulfillmentMode: 'digital',
          formatKind: 'download',
          unlimitedStock: true,
          fileFormat: format,
          fileSizeMb: Number(sizeMb.toFixed(1)),
          downloadFileName: dlFile,
        });
      } else {
        const weight = Math.max(50, Math.round(Number(body.weightGrams) || 500));
        physicalMeta = {
          weightLabel: `${weight}g`,
          warrantyText: '7-Day Happy Return Policy',
          returnPolicyDays: 7,
        };
        variants.push({
          id: `var-${stamp}`,
          sku: baseSku,
          labelEn: (body.variantLabelEn || 'Standard Pack').trim(),
          labelBn: (body.variantLabelEn || 'স্ট্যান্ডার্ড প্যাক').trim(),
          priceBdt: cleanPrice,
          stock: cleanStock,
          reservedStock: 0,
          weightGrams: weight,
          fulfillmentMode: 'physical',
          formatKind: 'standard',
          unlimitedStock: false,
        });
      }

      const validBrandId =
        body.brandId && draft.brands.some((b) => b.id === body.brandId) ? body.brandId : null;
      const validSizeGuideId =
        body.sizeGuideId && draft.sizeGuides.some((sg) => sg.id === body.sizeGuideId)
          ? body.sizeGuideId
          : null;
      const validAttrSet = new Set(draft.attributes.map((a) => a.id));
      const validAttributeIds = Array.isArray(body.attributeIds)
        ? Array.from(new Set(body.attributeIds.filter((id) => validAttrSet.has(id))))
        : [];

      const pageLayout = normalizeProductPageLayout(body.pageLayout);
      const landingConfig = sanitizeProductLandingConfig(body.landingConfig);

      const product: ProductRecord = {
        id,
        slug,
        sellerId: seller.id,
        sellerName: seller.storeName,
        productType,
        pageLayout,
        ...(landingConfig ? { landingConfig } : {}),
        categorySlug: resolvedCatSlug,
        categoryEn: cat.en,
        categoryBn: cat.bn,
        brandId: validBrandId,
        attributeIds: validAttributeIds,
        sizeGuideId: validSizeGuideId,
        titleEn,
        titleBn: (body.titleBn || titleEn).trim(),
        subtitleEn: (
          body.subtitleEn ||
          (productType === 'book' && bookMeta
            ? `${bookMeta.authorName} · ${bookMeta.publisherName}`
            : productType === 'digital' && digitalMeta
              ? `${digitalMeta.fileFormat} · Instant Digital Download`
              : `Verified batch from ${seller.storeName}`)
        ).trim(),
        subtitleBn: (
          body.subtitleBn ||
          (productType === 'book' && bookMeta
            ? `${bookMeta.authorNameBn} · ${bookMeta.publisherNameBn}`
            : productType === 'digital' && digitalMeta
              ? `${digitalMeta.fileFormat} · তাৎক্ষণিক ডিজিটাল ডাউনলোড`
              : `${seller.storeNameBn} থেকে সংগৃহীত`)
        ).trim(),
        descriptionEn: (
          body.descriptionEn ||
          `${titleEn} — curated directly from ${seller.storeName} (${seller.city}).`
        ).trim(),
        descriptionBn: (
          body.descriptionBn ||
          `${(body.titleBn || titleEn).trim()} — সরাসরি ${seller.storeNameBn} থেকে সংগৃহীত।`
        ).trim(),
        originEn:
          productType === 'digital'
            ? 'Instant Digital Delivery'
            : (body.originEn || seller.city).trim(),
        originBn:
          productType === 'digital'
            ? 'তাৎক্ষণিক ডিজিটাল ডেলিভারি'
            : (body.originEn || seller.city).trim(),
        imageUrl: null,
        plateKind: 'default',
        keywords: [
          titleEn.toLowerCase(),
          (body.titleBn || '').toLowerCase(),
          productType,
          seller.storeName.toLowerCase(),
          bookMeta?.authorName.toLowerCase() || '',
          bookMeta?.publisherName.toLowerCase() || '',
        ].filter(Boolean),
        featuredRank: 15,
        active: true,
        variants,
        bookMeta,
        digitalMeta,
        physicalMeta,
        createdAt: nowIso,
      };
      draft.products.unshift(product);
      return product;
    });
  }

  router.post('/seller/products', requireRole('SELLER'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sellerId = req.auth!.sellerId!;
    try {
      const created = createTypedProductForSeller(sellerId, req.body as CreateTypedProductBody);
      cache.invalidatePrefix('catalog:');
      queue.enqueue('REINDEX_PRODUCT_SEARCH', `reindex:${created.id}`, { productId: created.id });
      res.status(201).json({ product: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create product' });
    }
  });

  router.patch(
    '/seller/products/:productId/stock',
    requireRole('SELLER'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const sellerId = req.auth!.sellerId!;
      const { productId } = req.params;
      const { variantId, stock, priceBdt } = req.body as {
        variantId: string;
        stock?: number;
        priceBdt?: number;
      };

      try {
        const updated = store.mutate((draft) => {
          const product = draft.products.find((p) => p.id === productId && p.sellerId === sellerId);
          if (!product) throw new Error('Product not found in your store');
          const variant = product.variants.find((v) => v.id === variantId);
          if (!variant) throw new Error('Variant not found');
          if (stock !== undefined) {
            const cleanStock = Math.round(Number(stock));
            if (!Number.isFinite(cleanStock) || cleanStock < variant.reservedStock) {
              throw new Error(`Stock cannot be less than reserved units (${variant.reservedStock})`);
            }
            variant.stock = cleanStock;
          }
          if (priceBdt !== undefined) {
            const cleanPrice = Math.round(Number(priceBdt));
            if (!Number.isFinite(cleanPrice) || cleanPrice <= 0) {
              throw new Error('Price must be positive');
            }
            variant.priceBdt = cleanPrice;
          }
          return product;
        });

        cache.invalidatePrefix('catalog:');
        res.json({ product: updated });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Stock update failed' });
      }
    }
  );

  router.post(
    '/seller/settlements/request',
    requireRole('SELLER'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const sellerId = req.auth!.sellerId!;
      const { bankOrWalletRef } = req.body as { bankOrWalletRef?: string };
      if (!bankOrWalletRef || bankOrWalletRef.trim().length < 4) {
        res.status(400).json({ error: 'Provide a valid Bank Account or bKash Merchant reference' });
        return;
      }

      try {
        // C06: Enforce KYC & payout verification when ENFORCE_SELLER_KYC=true or when a KYC profile exists
        const existingKyc = store.sql.getSellerKycProfile(sellerId);
        if (process.env.ENFORCE_SELLER_KYC === 'true' || existingKyc) {
          try {
            assertSellerEligibleForPayout(store, sellerId);
          } catch (kycErr) {
            res.status(403).json({
              error:
                kycErr instanceof Error
                  ? kycErr.message
                  : 'Seller KYC & payout account verification is required before withdrawal.',
              code: 'SELLER_KYC_REQUIRED',
            });
            return;
          }
        }

        const settlement = store.mutateWithSqlHook(
          (draft) => {
            const seller = draft.sellers.find((s) => s.id === sellerId);
            if (!seller) throw new Error('Seller not found');
            // HIGH-02: Withdraw ONLY cleared, DELIVERED + PAID sub-orders past return holdback window
            const fin = computeSellerFinancials(draft, sellerId);
            if (fin.availableBalanceBdt <= 0) {
              throw new Error(
                'No cleared payout balance available to withdraw yet (orders must be DELIVERED, PAID, and past the return window).'
              );
            }
            const rec = {
              id: generateSecureId('stl'),
              sellerId,
              sellerName: seller.storeName,
              amountBdt: fin.availableBalanceBdt,
              bankOrWalletRef: bankOrWalletRef.trim(),
              status: 'REQUESTED' as const,
              requestedAt: new Date().toISOString(),
              paidAt: null,
            };
            draft.settlements.unshift(rec);
            return rec;
          },
          (rec) => {
            store.sql.upsertSettlementApproval({
              settlementId: rec.id,
              requestedBy: sellerId,
              approvalStatus: 'REQUESTED',
              approvedBy: null,
              approvedAt: null,
              disbursedBy: null,
              disbursedAt: null,
              bankOrWalletRef: rec.bankOrWalletRef,
              rejectionReason: null,
              updatedAt: rec.requestedAt,
            });
          }
        );

        queue.enqueue('SETTLEMENT_DISBURSEMENT', `stl:${settlement.id}`, {
          settlementId: settlement.id,
          amountBdt: settlement.amountBdt,
        });
        res.status(201).json({ settlement });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Settlement request failed' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Seller KYC & Payout Account Verification (C06)
  // ---------------------------------------------------------------------------
  router.get('/seller/kyc', requireRole('SELLER'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sellerId = req.auth!.sellerId!;
    const profile = store.sql.getSellerKycProfile(sellerId);
    res.json({ kyc: profile ? sanitizeSellerKycForResponse(profile) : null });
  });

  router.post('/seller/kyc', requireRole('SELLER'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sellerId = req.auth!.sellerId!;
    try {
      const profile = submitSellerKycProfile(store, sellerId, req.body || {});
      emitStructuredAuditLog({
        actorId: sellerId,
        actorRole: 'SELLER',
        action: 'SELLER_KYC_SUBMIT',
        resource: 'seller_kyc',
        resourceId: sellerId,
        outcome: 'SUCCESS',
        ip: req.ip,
        summary: `Seller ${sellerId} submitted KYC verification profile (${profile.mfsProvider || profile.bankName || 'payout'})`,
      });
      res.status(201).json({ kyc: sanitizeSellerKycForResponse(profile) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'KYC submission failed' });
    }
  });

  // ---------------------------------------------------------------------------
  // Admin Workspace Routes (Granular RBAC — CRIT-04)
  // ---------------------------------------------------------------------------
  router.get('/admin/overview', requirePermission('dashboard.view'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = store.snapshot();
    const gmvBdt = db.orders.reduce((sum, o) => sum + o.totalPayableBdt, 0);
    const commissionRevenueBdt = db.subOrders
      .filter((s) => s.status !== 'REFUNDED' && s.status !== 'CANCELLED')
      .reduce((sum, s) => sum + s.commissionAmountBdt, 0);

    const canCommerce = hasPerm(req, 'commerce.read') || hasPerm(req, 'commerce.write');
    const canMarketplace = hasPerm(req, 'marketplace.manage');
    const canFinance = hasPerm(req, 'finance.manage');
    const canLogistics = hasPerm(req, 'logistics.manage');
    const canContent = hasPerm(req, 'content.manage');
    const canMarketing = hasPerm(req, 'marketing.manage');
    const canAccess = hasPerm(req, 'access.manage');
    const canSystem = hasPerm(req, 'system.manage');
    const canIntegrations = hasPerm(req, 'integrations.manage');

    const pageParam = req.query.page !== undefined ? Math.max(1, Number(req.query.page) || 1) : null;
    const limitParam =
      req.query.limit !== undefined ? Math.min(200, Math.max(1, Number(req.query.limit) || 50)) : null;
    const paginate = <T,>(arr: T[]): T[] => {
      if (pageParam === null && limitParam === null) return arr;
      const p = pageParam ?? 1;
      const l = limitParam ?? 50;
      const start = (p - 1) * l;
      return arr.slice(start, start + l);
    };

    res.json({
      metrics: {
        gmvBdt,
        commissionRevenueBdt,
        activeVendors: db.sellers.filter((s) => s.status === 'ACTIVE').length,
        totalProducts: db.products.length,
        totalOrders: db.orders.length,
        pendingReturns: db.returns.filter((r) => r.status === 'PENDING').length,
        pendingJobs: db.jobs.filter((j) => j.status === 'PENDING').length,
      },
      ...(pageParam !== null || limitParam !== null
        ? {
            pagination: {
              page: pageParam ?? 1,
              limit: limitParam ?? 50,
              totalProducts: db.products.length,
              totalOrders: db.orders.length,
              totalCustomers: db.customers.length,
            },
          }
        : {}),
      products: canCommerce ? paginate(db.products) : [],
      sellers: canMarketplace || canCommerce ? db.sellers : [],
      customers: canCommerce
        ? paginate(db.customers).map((c) => ({
            ...c,
            customerCode: c.customerCode || c.phone,
            hasPassword: db.customerCredentials.some((cred) => cred.customerPhone === c.phone),
          }))
        : [],
      orders: canCommerce ? paginate(db.orders) : [],
      subOrders: canCommerce ? db.subOrders : [],
      returns: canCommerce ? db.returns : [],
      settlements: canFinance || canMarketplace ? db.settlements : [],
      tags: canContent || canCommerce ? db.tags : [],
      topics: canContent || canCommerce ? db.topics : [],
      events: canMarketing || canContent ? db.events : [],
      offers: canMarketing || canCommerce ? db.offers : [],
      posts: canContent ? db.posts : [],
      pages: canContent ? db.pages : [],
      brands: canCommerce ? db.brands : [],
      categories: canCommerce ? db.categories : [],
      attributes: canCommerce ? db.attributes : [],
      sizeGuides: canCommerce ? db.sizeGuides : [],
      reviews: canCommerce ? db.reviews : [],
      wishlists: canCommerce ? db.wishlists : [],
      couriers: canLogistics ? getSanitizedCouriersForClient(store) : [],
      courierInvoiceSettings: canLogistics ? db.courierInvoiceSettings : null,
      courierDispatches: canLogistics ? db.courierDispatches : [],
      courierReturnRequests: canLogistics ? db.courierReturnRequests : [],
      courierPickupRequests: canLogistics ? db.courierPickupRequests : [],
      courierPayments: canLogistics || canFinance ? db.courierPayments : [],
      paymentGateways: canFinance ? db.paymentGateways : [],
      taxRules: canFinance ? db.taxRules : [],
      transactions: canFinance ? db.transactions : [],
      shippingZones: canLogistics ? db.shippingZones : [],
      studioState: canContent ? db.studioState : null,
      mediaLibrary: canContent ? db.mediaLibrary : [],
      comments: canContent ? db.comments : [],
      projects: canContent ? db.projects : [],
      cmsForms: canContent ? db.cmsForms : [],
      formSubmissions: canContent ? db.formSubmissions : [],
      marketingConfig: canMarketing ? db.marketingConfig : null,
      campaigns: canMarketing ? db.campaigns : [],
      socialPosts: canMarketing ? db.socialPosts : [],
      newsletterSubscribers: canMarketing ? db.newsletterSubscribers : [],
      newsletterCampaigns: canMarketing ? db.newsletterCampaigns : [],
      seoConfig: canMarketing || canContent ? db.seoConfig : null,
      redirections: canMarketing || canContent ? db.redirections : [],
      telemetryStats: db.telemetryStats,
      staffUsers: canAccess ? db.staffUsers : [],
      roles: canAccess ? db.roles : [],
      activityLogs: canAccess || canSystem ? db.activityLogs : [],
      extensions: canIntegrations ? db.extensions : [],
      webhooks: canIntegrations ? db.webhooks : [],
      customCode: canSystem ? db.customCode : null,
      licenseKeys: canIntegrations || canCommerce ? db.licenseKeys : [],
      systemSettings: canSystem
        ? {
            ...db.systemSettings,
            branding: normalizeBrandingSettings(db.systemSettings.branding, db.systemSettings.general),
          }
        : null,
      branding: normalizeBrandingSettings(db.systemSettings.branding, db.systemSettings.general),
      currentPrincipal: buildAdminPrincipalProfile(store, req),
      jobs: canSystem ? db.jobs : [],
      cacheStats: canSystem ? cache.stats() : null,
      incompleteCheckouts: canCommerce ? db.incompleteCheckouts : [],
      fraudBlocklist: canCommerce ? db.fraudBlocklist : [],
      fraudTrustedPhones: canCommerce ? db.fraudTrustedPhones : [],
      fraudRules: canCommerce || canSystem ? db.fraudRules : null,
      bundleOffers: canMarketing || canCommerce ? db.bundleOffers : [],
    });
  });

  // F03: Operational metrics endpoint for monitoring & SLO verification
  router.get('/admin/metrics', requirePermission('system.manage'), (_req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = store.snapshot();
    res.json({
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      dbRevision: store.sql.getRevision(),
      counts: {
        products: db.products.length,
        sellers: db.sellers.length,
        orders: db.orders.length,
        subOrders: db.subOrders.length,
        orderItemsSql: store.sql.countOrderItems(),
        ledgerEntries: store.sql.listLedgerEntries(1000).length,
        pendingJobs: db.jobs.filter((j) => j.status === 'PENDING').length,
        failedJobs: db.jobs.filter((j) => j.status === 'FAILED').length,
        auditLogsTotal: store.sql.countAuditLogs(),
      },
      cache: cache.stats(),
    });
  });

  router.post('/admin/products', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = req.body as CreateTypedProductBody;
      const targetSellerId = body.sellerId || 'seller-baharimart-official';
      const created = createTypedProductForSeller(targetSellerId, body);
      cache.invalidatePrefix('catalog:');
      queue.enqueue('REINDEX_PRODUCT_SEARCH', `reindex:${created.id}`, { productId: created.id });
      recordActivity(req, 'CREATE', 'product', `Created product "${created.titleEn}"`, created.id);
      res.status(201).json({ product: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create product' });
    }
  });

  router.patch('/admin/products/:productId', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { productId } = req.params;
    const { active } = req.body as { active?: boolean };
    if (typeof active !== 'boolean') {
      res.status(400).json({ error: 'active boolean is required' });
      return;
    }
    try {
      const updated = store.mutate((draft) => {
        const product = draft.products.find((p) => p.id === productId);
        if (!product) throw new Error('Product not found');
        product.active = active;
        return product;
      });
      cache.invalidatePrefix('catalog:');
      recordActivity(req, 'UPDATE', 'product', `Set product "${updated.titleEn}" active=${active}`, updated.id);
      res.json({ product: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Product update failed' });
    }
  });

  router.patch('/admin/sellers/:sellerId', requirePermission('marketplace.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sellerId } = req.params;
    const { status, commissionRatePct, verified, logoUrl } = req.body as {
      status?: 'ACTIVE' | 'PENDING' | 'SUSPENDED';
      commissionRatePct?: number;
      verified?: boolean;
      logoUrl?: string;
    };

    try {
      const updated = store.mutate((draft) => {
        const seller = draft.sellers.find((s) => s.id === sellerId);
        if (!seller) throw new Error('Seller not found');
        if (status) seller.status = status;
        if (typeof commissionRatePct === 'number' && commissionRatePct >= 0 && commissionRatePct <= 40) {
          seller.commissionRatePct = commissionRatePct;
        }
        if (typeof verified === 'boolean') seller.verified = verified;
        if (typeof logoUrl === 'string') {
          const clean = sanitizeSafeUrl(logoUrl);
          seller.logoUrl = clean || undefined;
        }
        return seller;
      });
      if (status === 'SUSPENDED') {
        store.sql.bumpTokenVersion('SELLER', sellerId);
      }
      cache.invalidatePrefix('catalog:');
      recordActivity(req, 'UPDATE', 'seller', `Updated seller ${updated.storeName} (status=${updated.status})`, updated.id);
      res.json({ seller: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Seller update failed' });
    }
  });

  router.post(
    '/admin/sellers/:sellerId/password',
    requirePermission('marketplace.manage'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { sellerId } = req.params;
      const { password } = (req.body || {}) as { password?: string };
      const pwPolicy = validatePasswordPolicy(password || '', 'SELLER', true);
      if (!pwPolicy.valid) {
        res.status(400).json({ error: pwPolicy.error });
        return;
      }

      try {
        const hash = await hashPasswordScryptAsync(password!);
        const updatedSeller = store.mutate((draft) => {
          const seller = draft.sellers.find((s) => s.id === sellerId);
          if (!seller) throw new Error('Seller not found');
          const normalizedEmail = seller.email.trim().toLowerCase();
          const existingCred = draft.sellerCredentials.find((c) => c.sellerId === seller.id);
          if (existingCred) {
            existingCred.email = normalizedEmail;
            existingCred.passwordHash = hash;
          } else {
            draft.sellerCredentials.push({
              sellerId: seller.id,
              email: normalizedEmail,
              passwordHash: hash,
            });
          }
          return seller;
        });
        store.sql.bumpTokenVersion('SELLER', updatedSeller.id);
        recordActivity(
          req,
          'UPDATE',
          'seller',
          `Reset login credentials for ${updatedSeller.storeName}`,
          updatedSeller.id
        );
        res.json({ ok: true, sellerId: updatedSeller.id, email: updatedSeller.email });
      } catch (err) {
        res.status(404).json({ error: err instanceof Error ? err.message : 'Unable to set vendor password' });
      }
    }
  );

  // Admin Seller KYC Review (C06)
  router.get('/admin/sellers/kyc', requirePermission('marketplace.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : undefined;
    const profiles = store.sql.listSellerKycProfiles(statusFilter).map(sanitizeSellerKycForResponse);
    res.json({ kycProfiles: profiles });
  });

  router.patch('/admin/sellers/:sellerId/kyc', requirePermission('marketplace.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sellerId } = req.params;
    const reviewerId = req.auth?.staffId || req.auth?.email || 'super-admin';
    const body = (req.body || {}) as {
      decision?: 'VERIFIED' | 'REJECTED';
      verifyPayoutAccount?: boolean;
      rejectionReason?: string;
    };
    if (body.decision !== 'VERIFIED' && body.decision !== 'REJECTED') {
      res.status(400).json({ error: 'decision must be VERIFIED or REJECTED' });
      return;
    }
    try {
      const reviewed = reviewSellerKycProfile(store, {
        sellerId,
        decision: body.decision,
        verifyPayoutAccount: body.verifyPayoutAccount,
        rejectionReason: body.rejectionReason,
        reviewerId,
      });
      recordActivity(
        req,
        'UPDATE',
        'seller_kyc',
        `Reviewed KYC for seller ${sellerId}: ${reviewed.kycStatus} (payoutVerified=${reviewed.payoutVerified})`,
        sellerId
      );
      res.json({ kyc: sanitizeSellerKycForResponse(reviewed) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Seller KYC review failed';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  // Admin COD Remittance Reconciliation (B04 / B06)
  router.get('/admin/cod-remittances', requirePermission('finance.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : undefined;
    const validStatuses = ['DUE', 'COLLECTED', 'REMITTED', 'RECONCILED', 'DISPUTED'] as const;
    type ValidRemitStatus = (typeof validStatuses)[number];
    const statusFilter =
      rawStatus && (validStatuses as readonly string[]).includes(rawStatus)
        ? (rawStatus as ValidRemitStatus)
        : undefined;
    res.json({ remittances: store.sql.listCodRemittances(statusFilter) });
  });

  router.post('/admin/cod-remittances/:id/reconcile', requirePermission('finance.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = (req.body || {}) as {
      amountRemittedBdt?: number;
      remittedAmountBdt?: number;
      bankOrStatementRef?: string;
      targetStatus?: 'REMITTED' | 'RECONCILED';
    };
    const actorId = req.auth?.staffId || req.auth?.email || 'super-admin';
    try {
      const remittance = reconcileCodRemittance(store, {
        remittanceIdOrSubOrderId: id,
        remittedAmountBdt: Number(body.remittedAmountBdt ?? body.amountRemittedBdt),
        bankOrStatementRef: String(body.bankOrStatementRef || ''),
        actorId,
        targetStatus: body.targetStatus,
      });
      recordActivity(
        req,
        'RECONCILE',
        'cod_remittance',
        `Reconciled COD remittance ${remittance.id} (${remittance.status}) ref=${body.bankOrStatementRef}`,
        remittance.id
      );
      res.json({ remittance });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'COD remittance reconciliation failed';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  // Admin Outbox Inspection & Worker Drain (D07)
  router.get('/admin/outbox', requirePermission('system.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : undefined;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    res.json({ events: store.sql.listOutboxEvents(limit, statusFilter) });
  });

  router.post(
    '/admin/outbox/process',
    requirePermission('system.manage'),
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const limit = Math.min(100, Math.max(1, Number((req.body as { limit?: number })?.limit) || 25));
      const worker = new OutboxWorkerService(store, `admin:${req.auth?.staffId || 'super-admin'}`);
      const summary = await worker.processNextBatch(limit);
      recordActivity(
        req,
        'PROCESS',
        'outbox',
        `Processed outbox batch: ${summary.completed} completed, ${summary.failed} retried, ${summary.deadLettered} dead-lettered`
      );
      res.json({ summary });
    })
  );

  // Maker-Checker Settlement Approval (Step 1 of 2 — C06 / B04)
  router.post(
    '/admin/settlements/:settlementId/approve',
    requirePermission('finance.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { settlementId } = req.params;
      const approverId = req.auth?.staffId || req.auth?.email || 'super-admin';
      const snap = store.snapshot();
      const stl = snap.settlements.find((s) => s.id === settlementId);
      if (!stl) {
        res.status(404).json({ error: 'Settlement record not found' });
        return;
      }
      if (stl.status === 'PAID') {
        res.status(409).json({ error: 'Settlement is already marked PAID' });
        return;
      }
      const existingKyc = store.sql.getSellerKycProfile(stl.sellerId);
      if (process.env.ENFORCE_SELLER_KYC === 'true' || existingKyc) {
        try {
          assertSellerEligibleForPayout(store, stl.sellerId);
        } catch (kycErr) {
          res.status(403).json({
            error:
              kycErr instanceof Error
                ? kycErr.message
                : 'Seller KYC verification must be VERIFIED before settlement approval.',
            code: 'SELLER_KYC_REQUIRED',
          });
          return;
        }
      }
      const nowIso = new Date().toISOString();
      store.sql.upsertSettlementApproval({
        settlementId: stl.id,
        requestedBy: stl.sellerId,
        approvalStatus: 'APPROVED',
        approvedBy: approverId,
        approvedAt: nowIso,
        disbursedBy: null,
        disbursedAt: null,
        bankOrWalletRef: stl.bankOrWalletRef,
        rejectionReason: null,
        updatedAt: nowIso,
      });
      const approval = store.sql.getSettlementApproval(stl.id);
      recordActivity(req, 'APPROVE', 'settlement', `Approved settlement ৳${stl.amountBdt} for ${stl.sellerName} (maker-checker step 1)`, stl.id);
      res.json({ settlement: stl, approval });
    }
  );

  router.patch('/admin/settlements/:settlementId', requirePermission('finance.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { settlementId } = req.params;
    const { externalReference } = (req.body || {}) as { externalReference?: string };
    const cleanRef = typeof externalReference === 'string' ? externalReference.trim() : '';
    const disburserId = req.auth?.staffId || req.auth?.email || 'super-admin';
    if (process.env.NODE_ENV === 'production' && cleanRef.length < 4) {
      res.status(400).json({
        error: 'External bank/MFS disbursement reference (externalReference) is required in production.',
      });
      return;
    }

    const snap = store.snapshot();
    const targetStl = snap.settlements.find((s) => s.id === settlementId);
    if (!targetStl) {
      res.status(404).json({ error: 'Settlement record not found' });
      return;
    }

    // C06: Enforce KYC & payout verification before disbursement when ENFORCE_SELLER_KYC=true or KYC profile exists
    const existingKyc = store.sql.getSellerKycProfile(targetStl.sellerId);
    if (process.env.ENFORCE_SELLER_KYC === 'true' || existingKyc) {
      try {
        assertSellerEligibleForPayout(store, targetStl.sellerId);
      } catch (kycErr) {
        res.status(403).json({
          error:
            kycErr instanceof Error
              ? kycErr.message
              : 'Seller KYC & payout account verification is required before disbursement.',
          code: 'SELLER_KYC_REQUIRED',
        });
        return;
      }
    }

    // Maker-Checker separation (B04 / C06): enforce approval & dual-operator separation
    const approval = store.sql.getSettlementApproval(settlementId);
    const enforceMakerChecker =
      process.env.ENFORCE_SETTLEMENT_MAKER_CHECKER === 'true' || Boolean(approval?.approvedBy);
    if (enforceMakerChecker) {
      if (!approval || approval.approvalStatus !== 'APPROVED' || !approval.approvedBy) {
        res.status(409).json({
          error: 'Settlement must be explicitly approved via /admin/settlements/:id/approve before disbursement.',
          code: 'APPROVAL_REQUIRED',
        });
        return;
      }
      if (approval.approvedBy === disburserId) {
        res.status(403).json({
          error: 'Maker-checker violation: the same administrator cannot both approve and disburse a settlement.',
          code: 'MAKER_CHECKER_VIOLATION',
        });
        return;
      }
    }

    try {
      const updated = store.mutateWithSqlHook(
        (draft) => {
          const stl = draft.settlements.find((s) => s.id === settlementId);
          if (!stl) throw new Error('Settlement record not found');
          if (stl.status === 'PAID') throw new Error('Settlement is already marked PAID');
          const payoutRef = cleanRef || stl.bankOrWalletRef;
          if (
            cleanRef &&
            draft.transactions.some((t) => t.type === 'SETTLEMENT' && t.reference === cleanRef)
          ) {
            throw new Error('Duplicate external disbursement reference already recorded.');
          }
          stl.status = 'PAID';
          stl.paidAt = new Date().toISOString();
          draft.transactions.unshift({
            id: generateSecureId('tx'),
            txNumber: `TX-STL-${stl.id.slice(-6).toUpperCase()}`,
            gatewayMethod: 'BANK_SETTLEMENT',
            type: 'SETTLEMENT',
            amountBdt: stl.amountBdt,
            feeBdt: 0,
            netAmountBdt: stl.amountBdt,
            status: 'CLEARED',
            reference: payoutRef,
            note: `Disbursed vendor settlement to ${stl.sellerName} (Ref: ${payoutRef})`,
            createdAt: stl.paidAt,
          });
          return { stl, payoutRef };
        },
        ({ stl, payoutRef }) => {
          const amountPoisha = bdtToPoisha(stl.amountBdt);
          if (amountPoisha > 0) {
            store.sql.appendBalancedLedgerJournal(`jrn:stl:${stl.id}`, [
              {
                accountCode: 'SELLER_PAYABLE',
                direction: 'DEBIT',
                amountPoisha,
                sellerId: stl.sellerId,
                referenceId: payoutRef,
                memo: `Vendor payout disbursed to ${stl.sellerName}`,
              },
              {
                accountCode: 'CASH_BANK_DISBURSEMENT',
                direction: 'CREDIT',
                amountPoisha,
                sellerId: stl.sellerId,
                referenceId: payoutRef,
                memo: `Bank/MFS outflow for settlement ${stl.id}`,
              },
            ]);
          }
          const nowIso = stl.paidAt || new Date().toISOString();
          store.sql.upsertSettlementApproval({
            settlementId: stl.id,
            requestedBy: approval?.requestedBy || stl.sellerId,
            approvalStatus: 'PAID',
            approvedBy: approval?.approvedBy || null,
            approvedAt: approval?.approvedAt || null,
            disbursedBy: disburserId,
            disbursedAt: nowIso,
            bankOrWalletRef: payoutRef,
            rejectionReason: null,
            updatedAt: nowIso,
          });
        }
      );
      recordActivity(req, 'UPDATE', 'settlement', `Disbursed ৳${updated.stl.amountBdt} to ${updated.stl.sellerName}`, updated.stl.id);
      res.json({ settlement: updated.stl });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Settlement update failed';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  // B07, B12, D13: Partial sub-order refund with scoped digital revocation & balanced ledger reversal
  router.patch('/admin/returns/:returnId', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { returnId } = req.params;
    const { decision } = req.body as { decision: 'APPROVED' | 'REJECTED' };
    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      res.status(400).json({ error: 'Decision must be APPROVED or REJECTED' });
      return;
    }

    try {
      let inventoryChanged = false;
      const updated = store.mutate((draft) => {
        const ret = draft.returns.find((r) => r.id === returnId);
        if (!ret) throw new Error('Return request not found');
        if (ret.status !== 'PENDING') throw new Error('Return request has already been resolved');
        ret.status = decision;
        ret.resolvedAt = new Date().toISOString();

        const sub = draft.subOrders.find((s) => s.id === ret.subOrderId);
        const order = draft.orders.find((o) => o.orderNumber === ret.orderNumber);
        if (sub && decision === 'APPROVED') {
          if (applySubOrderInventoryTransition(draft.products, sub.items, sub.status, 'REFUNDED')) {
            inventoryChanged = true;
          }
          sub.status = 'REFUNDED';
          sub.updatedAt = ret.resolvedAt;
          if (order) {
            const siblingSubs = draft.subOrders.filter((s) => s.orderId === order.id);
            const allRefundedOrCancelled = siblingSubs.every(
              (s) => s.status === 'REFUNDED' || s.status === 'CANCELLED'
            );
            const nextPaid = Math.max(0, (order.paidAmountBdt ?? 0) - ret.refundAmountBdt);
            order.paidAmountBdt = nextPaid;
            order.paymentStatus =
              allRefundedOrCancelled || nextPaid === 0 ? 'REFUNDED' : 'PARTIAL_PAID';

            // Revoke ONLY digital deliverables, normalized digital_entitlements & license keys belonging to the refunded sub-order
            const refundedProductKeys = new Set(
              sub.items.map((item) => `${item.productId}::${item.variantId}`)
            );
            const refundedProductIds = new Set(sub.items.map((item) => item.productId));
            if (Array.isArray(order.digitalDeliverables)) {
              for (const dl of order.digitalDeliverables) {
                if (refundedProductKeys.has(`${dl.productId}::${dl.variantId}`)) {
                  dl.unlocked = false;
                }
              }
            }
            store.sql.revokeDigitalEntitlementsForSubOrder(
              sub.id,
              `Sub-order ${sub.subOrderNumber} refunded (${ret.id})`,
              ret.resolvedAt
            );
            for (const lk of draft.licenseKeys) {
              if (lk.orderNumber === order.orderNumber && refundedProductIds.has(lk.productId)) {
                lk.status = 'REVOKED';
              }
            }

            draft.transactions.unshift({
              id: generateSecureId('tx'),
              txNumber: `TX-REF-${order.orderNumber}-${ret.id.slice(-6).toUpperCase()}`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              gatewayMethod: order.paymentMethod,
              type: 'REFUND',
              amountBdt: ret.refundAmountBdt,
              feeBdt: 0,
              netAmountBdt: ret.refundAmountBdt,
              status: 'REFUNDED',
              reference: ret.id,
              note: `Approved return refund for ${sub.subOrderNumber}`,
              createdAt: ret.resolvedAt,
            });

            const refundPoisha = bdtToPoisha(Math.max(0, ret.refundAmountBdt));
            if (refundPoisha > 0) {
              const commPoisha = Math.min(
                refundPoisha,
                bdtToPoisha(Math.max(0, sub.commissionAmountBdt))
              );
              const sellerDebitPoisha = refundPoisha - commPoisha;
              const postings: Array<{
                accountCode: string;
                direction: 'DEBIT' | 'CREDIT';
                amountPoisha: number;
                sellerId?: string | null;
                orderId?: string | null;
                referenceId?: string | null;
                memo: string;
              }> = [];
              if (sellerDebitPoisha > 0) {
                postings.push({
                  accountCode: 'SELLER_PAYABLE',
                  direction: 'DEBIT',
                  amountPoisha: sellerDebitPoisha,
                  sellerId: sub.sellerId,
                  orderId: order.id,
                  referenceId: ret.id,
                  memo: `Vendor refund reversal for ${sub.subOrderNumber}`,
                });
              }
              if (commPoisha > 0) {
                postings.push({
                  accountCode: 'PLATFORM_COMMISSION_REVENUE',
                  direction: 'DEBIT',
                  amountPoisha: commPoisha,
                  sellerId: sub.sellerId,
                  orderId: order.id,
                  referenceId: ret.id,
                  memo: `Commission refund reversal for ${sub.subOrderNumber}`,
                });
              }
              postings.push({
                accountCode: 'CUSTOMER_REFUND_PAYABLE',
                direction: 'CREDIT',
                amountPoisha: refundPoisha,
                sellerId: sub.sellerId,
                orderId: order.id,
                referenceId: ret.id,
                memo: `Customer refund approved for ${sub.subOrderNumber}`,
              });
              store.sql.appendBalancedLedgerJournal(`jrn:ref:${ret.id}`, postings);
            }

            order.timeline.push({
              status: allRefundedOrCancelled ? 'REFUNDED' : 'PARTIAL_REFUNDED',
              note: `Refund of ৳${ret.refundAmountBdt} approved for ${sub.subOrderNumber}`,
              at: ret.resolvedAt,
            });
          }
        }
        return ret;
      });
      if (inventoryChanged) {
        cache.invalidatePrefix('catalog:');
      }
      recordActivity(req, 'UPDATE', 'return', `Resolved return ${updated.id} -> ${decision}`, updated.id);
      res.json({ returnRequest: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Return action failed';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  // B08, B10: Enforce authoritative order state machine & set immutable deliveredAt
  router.patch('/admin/orders/:orderId/status', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { orderId } = req.params;
    const { status } = req.body as { status?: string };
    const allowedStatuses = new Set([
      'PENDING',
      'CONFIRMED',
      'PACKED',
      'SHIPPED',
      'DELIVERED',
      'CANCELLED',
      'REFUNDED',
    ]);
    if (!status || !allowedStatuses.has(status)) {
      res.status(400).json({ error: 'Invalid order status' });
      return;
    }

    try {
      let inventoryChanged = false;
      const result = store.mutate((draft) => {
        const order = draft.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
        if (!order) throw new Error('Order not found');
        const nowIso = new Date().toISOString();
        const relatedSubs = draft.subOrders.filter((s) => s.orderId === order.id);
        for (const sub of relatedSubs) {
          assertOrderStatusTransition(sub.status, status as OrderStatus);
        }
        for (const sub of relatedSubs) {
          if (
            applySubOrderInventoryTransition(
              draft.products,
              sub.items,
              sub.status,
              status as OrderStatus
            )
          ) {
            inventoryChanged = true;
          }
          sub.status = status as typeof sub.status;
          if (status === 'DELIVERED' && !sub.deliveredAt) {
            sub.deliveredAt = nowIso;
          }
          sub.updatedAt = nowIso;
        }
        if (status === 'DELIVERED' && order.paymentStatus === 'PENDING_COD') {
          order.paymentStatus = 'PAID';
          order.paidAmountBdt = order.totalPayableBdt;
          const codTx = draft.transactions.find(
            (t) => t.orderId === order.id && t.status === 'PENDING'
          );
          if (codTx) codTx.status = 'CLEARED';
        } else if (status === 'REFUNDED') {
          order.paymentStatus = 'REFUNDED';
          order.paidAmountBdt = 0;
        }
        order.timeline.push({
          status,
          note: `Admin updated order status to ${status}`,
          at: nowIso,
        });
        return { order, subOrders: relatedSubs };
      });
      if (inventoryChanged) {
        cache.invalidatePrefix('catalog:');
      }
      queue.enqueue('DISPATCH_WEBHOOK', `wh:admin-status:${result.order.orderNumber}:${status}:${Date.now()}`, {
        eventName: 'order.status_updated',
        data: {
          orderNumber: result.order.orderNumber,
          status,
          updatedBy: 'ADMIN',
        },
      });
      recordActivity(req, 'UPDATE', 'order', `Updated order ${result.order.orderNumber} status -> ${status}`, result.order.id);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Order status update failed';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  // D11: Require explicit valid seller on import (never silently assign unknown seller IDs)
  router.post(
    '/admin/import/woocommerce',
    express.json({ limit: '10mb' }),
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { jsonPayload, targetSellerId } = req.body as {
        jsonPayload: string;
        targetSellerId?: string;
      };

      try {
        const db = store.snapshot();
        const requestedId = typeof targetSellerId === 'string' ? targetSellerId.trim() : '';
        if (process.env.NODE_ENV === 'production' && !requestedId) {
          res.status(400).json({ error: 'targetSellerId is required for catalog imports in production.' });
          return;
        }
        const targetSeller = requestedId
          ? db.sellers.find((s) => s.id === requestedId)
          : db.sellers.find((s) => s.id === 'seller-dhaka-naturals') || db.sellers[0];
        if (!targetSeller) {
          res.status(400).json({ error: 'Specified targetSellerId does not exist.' });
          return;
        }

        const importedProducts = parseWooCommerceImport(
          jsonPayload,
          targetSeller.id,
          targetSeller.storeName
        );

        store.mutate((draft) => {
          draft.products.unshift(...importedProducts);
        });

        cache.invalidatePrefix('catalog:');
        queue.enqueue('REINDEX_PRODUCT_SEARCH', `wp-import:${Date.now()}`, {
          importedCount: importedProducts.length,
        });
        recordActivity(
          req,
          'IMPORT',
          'product',
          `Imported ${importedProducts.length} products via WooCommerce JSON`
        );

        res.status(201).json({
          importedCount: importedProducts.length,
          products: importedProducts,
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'WooCommerce import failed' });
      }
    }
  );

  router.post(
    '/admin/import/wordpress-xml',
    express.json({ limit: '10mb' }),
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { xmlPayload, targetSellerId } = (req.body || {}) as {
        xmlPayload?: string;
        targetSellerId?: string;
      };

      try {
        const xmlText = typeof xmlPayload === 'string' ? xmlPayload : '';
        if (!xmlText.trim()) {
          res.status(400).json({ error: 'WordPress WXR XML payload is required' });
          return;
        }

        const db = store.snapshot();
        const requestedId = typeof targetSellerId === 'string' ? targetSellerId.trim() : '';
        if (process.env.NODE_ENV === 'production' && !requestedId) {
          res.status(400).json({ error: 'targetSellerId is required for catalog imports in production.' });
          return;
        }
        const targetSeller = requestedId
          ? db.sellers.find((s) => s.id === requestedId)
          : db.sellers.find((s) => s.id === 'seller-dhaka-naturals') || db.sellers[0];
        if (!targetSeller) {
          res.status(400).json({ error: 'Specified targetSellerId does not exist.' });
          return;
        }

        const parsed = parseWordPressWxrImport(
          xmlText,
          targetSeller.id,
          targetSeller.storeName
        );

        let skippedDuplicates = 0;
        const insertedProducts = store.mutate((draft) => {
          const existingIds = new Set(draft.products.map((p) => p.id));
          const existingSlugs = new Set(draft.products.map((p) => p.slug));
          const toInsert = [];

          for (const product of parsed.products) {
            if (existingIds.has(product.id) || existingSlugs.has(product.slug)) {
              skippedDuplicates += 1;
              continue;
            }
            toInsert.push(product);
          }

          if (toInsert.length > 0) {
            draft.products.unshift(...toInsert);
          }
          return toInsert;
        });

        cache.invalidatePrefix('catalog:');
        queue.enqueue('REINDEX_PRODUCT_SEARCH', `wxr-import:${Date.now()}`, {
          importedCount: insertedProducts.length,
          skippedDuplicates,
        });
        recordActivity(
          req,
          'IMPORT',
          'product',
          `Imported ${insertedProducts.length} products via WordPress WXR XML`
        );

        res.status(201).json({
          importedCount: insertedProducts.length,
          skippedDuplicates,
          variationsCount: parsed.variationsCount,
          couponsFound: parsed.couponsFound,
          hasCustomersOrOrders: parsed.hasCustomersOrOrders,
          products: insertedProducts,
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'WordPress XML import failed' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Hostinger Bounded Cron Job Endpoint (x-cron-secret OR system.manage Bearer)
  // ---------------------------------------------------------------------------
  router.post('/cron/process-jobs', async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cronSecret = process.env.CRON_SECRET?.trim();
    const headerSecret = typeof req.headers['x-cron-secret'] === 'string' ? req.headers['x-cron-secret'].trim() : '';

    const authorized = Boolean(
      cronSecret && headerSecret && timingSafeStringEqual(cronSecret, headerSecret)
    );

    if (!authorized) {
      requirePermission('system.manage')(req, res, async () => {
        const result = await queue.processBatch(10);
        res.json({ ...result, executedAt: new Date().toISOString() });
      });
      return;
    }

    const result = await queue.processBatch(10);
    res.json({ ...result, executedAt: new Date().toISOString() });
  });

  registerAdminCrudRoutes(router, { store, cache, requireRole, requirePermission, recordActivity });
  registerCustomerRoutes(router, { store, storage, requireRole, requirePermission, recordActivity });
  registerProductCatalogCrudRoutes(router, { store, cache, requireRole, requirePermission });
  registerCourierRoutes(router, { store, storage, requireRole, requirePermission });
  registerCourierDashboardRoutes(router, { store, requireRole, requirePermission });
  registerFinanceAndLogisticsRoutes(router, { store, cache, requirePermission, recordActivity });
  registerStudioAndContentRoutes(router, { store, storage, cache, requirePermission, recordActivity });
  registerMarketingAndSeoRoutes(router, { store, cache, requirePermission, recordActivity });
  registerSystemAndAccessRoutes(router, { store, cache, requirePermission, requireSuperAdmin, recordActivity });
  registerFraudAndCheckoutRoutes(router, { store, requirePermission, recordActivity });
  registerPimRoutes(router, { store, cache, requireRole, requirePermission, recordActivity });
  registerBrandingAndProfileRoutes(router, {
    store,
    storage,
    cache,
    pim,
    requireRole,
    requirePermission,
    recordActivity,
  });

  return router;
}
