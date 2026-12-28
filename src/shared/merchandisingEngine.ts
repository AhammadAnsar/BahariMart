/**
 * BahariMart Centralized Merchandising Engine
 *
 * Powers:
 *  - Centralized Promotion & Campaign Rule Engine (AND/OR include/exclude, Asia/Dhaka schedules,
 *    stacking/priority, per-customer & budget limits — shared by Checkout & Admin Eligibility Simulator!)
 *  - Product Bundles & Multipacks Engine (DAG cycle prevention, virtual component stock calculation,
 *    integer-poisha pricing, atomic component stock breakdown)
 *  - Manual & Dynamic Collections Engine (automatic membership evaluation from live catalog & real sales)
 */

import { bdtToPoisha, poishaToBdt } from './money';
import { getProductType, isProductPublishable, type ProductRecord, type SellerRecord } from './commerce';
import type { ProductReviewRecord } from './productCatalogMeta';
import type { ProductAttributeValueRecord, SellerOfferRecord } from './pimEngine';

// ============================================================================
// 1. CENTRALIZED PROMOTION ENGINE (CHECKOUT + SIMULATOR SINGLE SOURCE)
// ============================================================================

export type PromotionType =
  | 'PERCENT_OFF'
  | 'FIXED_OFF'
  | 'FREE_SHIPPING'
  | 'BOGO'
  | 'TIERED_SPEND'
  | 'BUNDLE_PROMO'
  | 'FLASH_SALE';

export type RuleConditionField =
  | 'PRODUCT_ID'
  | 'VARIANT_ID'
  | 'CATEGORY_SLUG'
  | 'BRAND_ID'
  | 'TAG_ID'
  | 'COLLECTION_ID'
  | 'ATTRIBUTE_VALUE'
  | 'SELLER_ID'
  | 'MIN_SUBTOTAL_POISHA'
  | 'MAX_SUBTOTAL_POISHA'
  | 'MIN_QUANTITY'
  | 'DELIVERY_ZONE'
  | 'PAYMENT_METHOD'
  | 'FIRST_ORDER_ONLY';

export interface PromotionConditionRule {
  field: RuleConditionField;
  operator: 'IN' | 'NOT_IN' | 'EQ' | 'GTE' | 'LTE';
  values: Array<string | number | boolean>;
  attributeId?: string;
}

export interface PromotionRuleRecord {
  id: string;
  slug: string;
  code: string | null;
  nameEn: string;
  nameBn: string;
  descriptionEn: string;
  descriptionBn: string;
  promotionType: PromotionType;
  discountValue: number; // percent (0-100) for PERCENT_OFF/FLASH_SALE, BDT for FIXED_OFF
  maxDiscountPoisha: number | null;
  minSpendPoisha: number;
  ruleGroupOp: 'AND' | 'OR';
  rules: PromotionConditionRule[];
  exclusions: PromotionConditionRule[];
  stackingPolicy: 'EXCLUSIVE' | 'STACKABLE' | 'BEST_PRICE';
  priority: number; // lower number = higher priority
  usageLimit: number | null;
  usageCount: number;
  perCustomerLimit: number | null;
  budgetPoisha: number | null;
  spentPoisha: number;
  fundingSplitSellerPct: number;
  timezone: string; // default 'Asia/Dhaka'
  startsAt: string | null;
  endsAt: string | null;
  publicVisible: boolean;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'EXPIRED';
  createdAt: string;
  updatedAt: string;
}

export interface PromotionEvaluationLine {
  productId: string;
  variantId: string;
  sellerId: string;
  categorySlug: string;
  brandId: string | null;
  tagIds: string[];
  collectionIds: string[];
  attributeTokens: string[]; // format `${attributeId}:${normalizedValue}`
  quantity: number;
  unitPricePoisha: number;
  lineTotalPoisha: number;
}

export interface PromotionEvaluationContext {
  lines: PromotionEvaluationLine[];
  subtotalPoisha: number;
  deliveryFeePoisha: number;
  deliveryZone: string;
  paymentMethod: string;
  couponCode?: string | null;
  customerPhone?: string | null;
  customerOrderCount?: number;
  customerUsageByPromoId?: Record<string, number>;
  nowIso?: string;
}

export interface SinglePromotionEvalResult {
  promotionId: string;
  slug: string;
  code: string | null;
  nameEn: string;
  eligible: boolean;
  reasons: string[];
  eligibleLineSubtotalPoisha: number;
  discountPoisha: number;
  shippingDiscountPoisha: number;
  stackingPolicy: PromotionRuleRecord['stackingPolicy'];
  priority: number;
}

export interface CartPromotionsSummary {
  appliedPromotions: SinglePromotionEvalResult[];
  rejectedPromotions: SinglePromotionEvalResult[];
  totalDiscountPoisha: number;
  totalShippingDiscountPoisha: number;
  totalDiscountBdt: number;
  totalShippingDiscountBdt: number;
}

function matchesSingleCondition(
  cond: PromotionConditionRule,
  ctx: PromotionEvaluationContext,
  line?: PromotionEvaluationLine
): boolean {
  const strVals = cond.values.map((v) => String(v).trim().toLowerCase());
  const numVal = Number(cond.values[0] ?? 0);

  switch (cond.field) {
    case 'MIN_SUBTOTAL_POISHA':
      return ctx.subtotalPoisha >= numVal;
    case 'MAX_SUBTOTAL_POISHA':
      return ctx.subtotalPoisha <= numVal;
    case 'MIN_QUANTITY': {
      const totalQty = line ? line.quantity : ctx.lines.reduce((s, l) => s + l.quantity, 0);
      return totalQty >= numVal;
    }
    case 'DELIVERY_ZONE': {
      const z = (ctx.deliveryZone || '').trim().toLowerCase();
      return cond.operator === 'NOT_IN' ? !strVals.includes(z) : strVals.includes(z);
    }
    case 'PAYMENT_METHOD': {
      const pm = (ctx.paymentMethod || '').trim().toLowerCase();
      return cond.operator === 'NOT_IN' ? !strVals.includes(pm) : strVals.includes(pm);
    }
    case 'FIRST_ORDER_ONLY': {
      const isFirst = (ctx.customerOrderCount ?? 0) === 0;
      const wantFirst = cond.values[0] !== false && String(cond.values[0]).toLowerCase() !== 'false';
      return wantFirst ? isFirst : !isFirst;
    }
    case 'PRODUCT_ID': {
      const targets = line ? [line.productId.toLowerCase()] : ctx.lines.map((l) => l.productId.toLowerCase());
      const hit = targets.some((t) => strVals.includes(t));
      return cond.operator === 'NOT_IN' ? !hit : hit;
    }
    case 'VARIANT_ID': {
      const targets = line ? [line.variantId.toLowerCase()] : ctx.lines.map((l) => l.variantId.toLowerCase());
      const hit = targets.some((t) => strVals.includes(t));
      return cond.operator === 'NOT_IN' ? !hit : hit;
    }
    case 'CATEGORY_SLUG': {
      const targets = line ? [line.categorySlug.toLowerCase()] : ctx.lines.map((l) => l.categorySlug.toLowerCase());
      const hit = targets.some((t) => strVals.includes(t));
      return cond.operator === 'NOT_IN' ? !hit : hit;
    }
    case 'BRAND_ID': {
      const targets = line
        ? [String(line.brandId || '').toLowerCase()]
        : ctx.lines.map((l) => String(l.brandId || '').toLowerCase());
      const hit = targets.some((t) => t && strVals.includes(t));
      return cond.operator === 'NOT_IN' ? !hit : hit;
    }
    case 'TAG_ID': {
      const targets = line ? line.tagIds.map((t) => t.toLowerCase()) : ctx.lines.flatMap((l) => l.tagIds.map((t) => t.toLowerCase()));
      const hit = targets.some((t) => strVals.includes(t));
      return cond.operator === 'NOT_IN' ? !hit : hit;
    }
    case 'COLLECTION_ID': {
      const targets = line
        ? line.collectionIds.map((c) => c.toLowerCase())
        : ctx.lines.flatMap((l) => l.collectionIds.map((c) => c.toLowerCase()));
      const hit = targets.some((t) => strVals.includes(t));
      return cond.operator === 'NOT_IN' ? !hit : hit;
    }
    case 'SELLER_ID': {
      const targets = line ? [line.sellerId.toLowerCase()] : ctx.lines.map((l) => l.sellerId.toLowerCase());
      const hit = targets.some((t) => strVals.includes(t));
      return cond.operator === 'NOT_IN' ? !hit : hit;
    }
    case 'ATTRIBUTE_VALUE': {
      const tokens = line
        ? line.attributeTokens.map((t) => t.toLowerCase())
        : ctx.lines.flatMap((l) => l.attributeTokens.map((t) => t.toLowerCase()));
      const attrPrefix = cond.attributeId ? `${cond.attributeId.toLowerCase()}:` : '';
      const hit = tokens.some((tok) => {
        if (attrPrefix && !tok.startsWith(attrPrefix)) return false;
        const valPart = attrPrefix ? tok.slice(attrPrefix.length) : tok;
        return strVals.includes(tok) || strVals.includes(valPart);
      });
      return cond.operator === 'NOT_IN' ? !hit : hit;
    }
    default:
      return false;
  }
}

const LINE_SCOPED_FIELDS = new Set<RuleConditionField>([
  'PRODUCT_ID',
  'VARIANT_ID',
  'CATEGORY_SLUG',
  'BRAND_ID',
  'TAG_ID',
  'COLLECTION_ID',
  'ATTRIBUTE_VALUE',
  'SELLER_ID',
]);

export function evaluatePromotionEligibility(
  promo: PromotionRuleRecord,
  ctx: PromotionEvaluationContext
): SinglePromotionEvalResult {
  const reasons: string[] = [];
  const nowMs = Date.parse(ctx.nowIso || new Date().toISOString());

  if (promo.status !== 'ACTIVE') {
    reasons.push(`Promotion status is ${promo.status}`);
  }
  if (promo.startsAt && Number.isFinite(Date.parse(promo.startsAt)) && nowMs < Date.parse(promo.startsAt)) {
    reasons.push('Promotion has not started yet');
  }
  if (promo.endsAt && Number.isFinite(Date.parse(promo.endsAt)) && nowMs > Date.parse(promo.endsAt)) {
    reasons.push('Promotion has expired');
  }
  if (promo.code) {
    const provided = (ctx.couponCode || '').trim().toUpperCase();
    if (provided !== promo.code.trim().toUpperCase()) {
      reasons.push(`Requires coupon code "${promo.code}"`);
    }
  }
  if (promo.usageLimit !== null && promo.usageCount >= promo.usageLimit) {
    reasons.push('Promotion global usage limit reached');
  }
  if (promo.perCustomerLimit !== null) {
    const used = ctx.customerUsageByPromoId?.[promo.id] ?? 0;
    if (used >= promo.perCustomerLimit) {
      reasons.push('Per-customer usage limit reached');
    }
  }
  if (promo.budgetPoisha !== null && promo.spentPoisha >= promo.budgetPoisha) {
    reasons.push('Promotion campaign budget exhausted');
  }

  // Evaluate cart-level rules
  const cartRules = (promo.rules || []).filter((r) => !LINE_SCOPED_FIELDS.has(r.field));
  const lineRules = (promo.rules || []).filter((r) => LINE_SCOPED_FIELDS.has(r.field));
  const cartExclusions = (promo.exclusions || []).filter((r) => !LINE_SCOPED_FIELDS.has(r.field));
  const lineExclusions = (promo.exclusions || []).filter((r) => LINE_SCOPED_FIELDS.has(r.field));

  if (cartRules.length > 0) {
    const cartMatch =
      promo.ruleGroupOp === 'OR'
        ? cartRules.some((r) => matchesSingleCondition(r, ctx))
        : cartRules.every((r) => matchesSingleCondition(r, ctx));
    if (!cartMatch) {
      reasons.push('Cart does not satisfy promotion conditions');
    }
  }
  if (cartExclusions.some((ex) => matchesSingleCondition(ex, ctx))) {
    reasons.push('Excluded by campaign cart exclusion rule');
  }

  // Evaluate line-level eligibility
  const eligibleLines = ctx.lines.filter((line) => {
    if (lineExclusions.some((ex) => matchesSingleCondition(ex, ctx, line))) {
      return false;
    }
    if (lineRules.length === 0) return true;
    return promo.ruleGroupOp === 'OR'
      ? lineRules.some((r) => matchesSingleCondition(r, ctx, line))
      : lineRules.every((r) => matchesSingleCondition(r, ctx, line));
  });

  const eligibleLineSubtotalPoisha = eligibleLines.reduce((sum, l) => sum + l.lineTotalPoisha, 0);
  if (eligibleLines.length === 0) {
    reasons.push('No eligible items in cart match this promotion');
  }
  if (eligibleLineSubtotalPoisha < promo.minSpendPoisha && ctx.subtotalPoisha < promo.minSpendPoisha) {
    reasons.push(`Minimum eligible spend of ৳${poishaToBdt(promo.minSpendPoisha)} not met`);
  }

  if (reasons.length > 0) {
    return {
      promotionId: promo.id,
      slug: promo.slug,
      code: promo.code,
      nameEn: promo.nameEn,
      eligible: false,
      reasons,
      eligibleLineSubtotalPoisha,
      discountPoisha: 0,
      shippingDiscountPoisha: 0,
      stackingPolicy: promo.stackingPolicy,
      priority: promo.priority,
    };
  }

  // Compute integer-poisha discount
  let discountPoisha = 0;
  let shippingDiscountPoisha = 0;

  if (promo.promotionType === 'FREE_SHIPPING') {
    shippingDiscountPoisha = Math.max(0, ctx.deliveryFeePoisha);
  } else if (promo.promotionType === 'PERCENT_OFF' || promo.promotionType === 'FLASH_SALE') {
    const pct = Math.max(0, Math.min(100, promo.discountValue));
    discountPoisha = Math.round((eligibleLineSubtotalPoisha * pct) / 100);
  } else if (promo.promotionType === 'FIXED_OFF' || promo.promotionType === 'TIERED_SPEND' || promo.promotionType === 'BUNDLE_PROMO') {
    discountPoisha = Math.min(eligibleLineSubtotalPoisha, bdtToPoisha(promo.discountValue));
  } else if (promo.promotionType === 'BOGO') {
    // Buy 1 Get 1 (or cheapest eligible unit free per pair)
    const unitPrices: number[] = [];
    for (const l of eligibleLines) {
      for (let i = 0; i < l.quantity; i++) unitPrices.push(l.unitPricePoisha);
    }
    unitPrices.sort((a, b) => a - b);
    const freeCount = Math.floor(unitPrices.length / 2);
    for (let i = 0; i < freeCount; i++) {
      discountPoisha += unitPrices[i];
    }
  }

  if (promo.maxDiscountPoisha !== null) {
    discountPoisha = Math.min(discountPoisha, promo.maxDiscountPoisha);
  }
  // Enforce remaining budget ceiling
  if (promo.budgetPoisha !== null) {
    const remainingBudget = Math.max(0, promo.budgetPoisha - promo.spentPoisha);
    discountPoisha = Math.min(discountPoisha, remainingBudget);
    if (discountPoisha === 0 && shippingDiscountPoisha === 0) {
      return {
        promotionId: promo.id,
        slug: promo.slug,
        code: promo.code,
        nameEn: promo.nameEn,
        eligible: false,
        reasons: ['Remaining campaign budget is insufficient'],
        eligibleLineSubtotalPoisha,
        discountPoisha: 0,
        shippingDiscountPoisha: 0,
        stackingPolicy: promo.stackingPolicy,
        priority: promo.priority,
      };
    }
  }

  return {
    promotionId: promo.id,
    slug: promo.slug,
    code: promo.code,
    nameEn: promo.nameEn,
    eligible: true,
    reasons: [],
    eligibleLineSubtotalPoisha,
    discountPoisha: Math.max(0, Math.min(eligibleLineSubtotalPoisha, discountPoisha)),
    shippingDiscountPoisha,
    stackingPolicy: promo.stackingPolicy,
    priority: promo.priority,
  };
}

export function calculatePromotionsForCart(
  promotions: PromotionRuleRecord[],
  ctx: PromotionEvaluationContext
): CartPromotionsSummary {
  const evaluated = promotions
    .map((p) => evaluatePromotionEligibility(p, ctx))
    .sort((a, b) => a.priority - b.priority || b.discountPoisha - a.discountPoisha);

  const eligible = evaluated.filter((r) => r.eligible);
  const rejected = evaluated.filter((r) => !r.eligible);

  if (eligible.length === 0) {
    return {
      appliedPromotions: [],
      rejectedPromotions: rejected,
      totalDiscountPoisha: 0,
      totalShippingDiscountPoisha: 0,
      totalDiscountBdt: 0,
      totalShippingDiscountBdt: 0,
    };
  }

  const stackable = eligible.filter((e) => e.stackingPolicy === 'STACKABLE');
  const exclusives = eligible.filter((e) => e.stackingPolicy !== 'STACKABLE');

  const stackableTotal = stackable.reduce((s, e) => s + e.discountPoisha + e.shippingDiscountPoisha, 0);
  // Best exclusive by priority (or highest benefit for BEST_PRICE)
  const bestExclusive = exclusives.sort((a, b) => {
    if (a.stackingPolicy === 'BEST_PRICE' || b.stackingPolicy === 'BEST_PRICE') {
      return b.discountPoisha + b.shippingDiscountPoisha - (a.discountPoisha + a.shippingDiscountPoisha);
    }
    return a.priority - b.priority;
  })[0];

  const bestExclusiveTotal = bestExclusive
    ? bestExclusive.discountPoisha + bestExclusive.shippingDiscountPoisha
    : 0;

  let applied: SinglePromotionEvalResult[];
  if (bestExclusive && bestExclusiveTotal >= stackableTotal) {
    applied = [bestExclusive];
  } else if (stackable.length > 0) {
    applied = stackable;
  } else {
    applied = bestExclusive ? [bestExclusive] : [];
  }

  const appliedIds = new Set(applied.map((a) => a.promotionId));
  for (const e of eligible) {
    if (!appliedIds.has(e.promotionId)) {
      rejected.push({
        ...e,
        eligible: false,
        reasons: ['Superseded by higher-priority or non-stackable promotion'],
      });
    }
  }

  const totalDiscountPoisha = Math.min(
    ctx.subtotalPoisha,
    applied.reduce((s, a) => s + a.discountPoisha, 0)
  );
  const totalShippingDiscountPoisha = Math.min(
    ctx.deliveryFeePoisha,
    applied.reduce((s, a) => s + a.shippingDiscountPoisha, 0)
  );

  return {
    appliedPromotions: applied,
    rejectedPromotions: rejected,
    totalDiscountPoisha,
    totalShippingDiscountPoisha,
    totalDiscountBdt: poishaToBdt(totalDiscountPoisha),
    totalShippingDiscountBdt: poishaToBdt(totalShippingDiscountPoisha),
  };
}

// ============================================================================
// 2. PRODUCT BUNDLES & MULTIPACKS ENGINE (DAG CYCLE CHECK + VIRTUAL STOCK)
// ============================================================================

export type BundleType = 'FIXED' | 'CONFIGURABLE' | 'MIX_AND_MATCH' | 'MULTIPACK';
export type BundlePricingMethod =
  | 'FIXED'
  | 'COMPONENT_SUM'
  | 'PERCENT_OFF'
  | 'FIXED_OFF'
  | 'COMPONENT_DISCOUNT';

export interface BundleComponentRecord {
  id: string;
  bundleId: string;
  componentProductId: string;
  defaultVariantId: string | null;
  allowedVariantIds: string[];
  isRequired: boolean;
  defaultQty: number;
  minQty: number;
  maxQty: number;
  componentDiscountPct: number;
  sortOrder: number;
}

export interface ProductBundleRecord {
  id: string;
  bundleProductId: string;
  slug: string;
  titleEn: string;
  titleBn: string;
  bundleType: BundleType;
  sourceType: 'MERCHANT' | 'MANUFACTURER';
  pricingMethod: BundlePricingMethod;
  fixedPricePoisha: number | null;
  discountValue: number;
  startsAt: string | null;
  endsAt: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
  components: BundleComponentRecord[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Prevents circular bundle-of-bundles references (DAG cycle detection).
 */
export function wouldCreateBundleCycle(
  bundleProductId: string,
  componentProductIds: string[],
  existingBundles: Array<{ bundleProductId: string; components: Array<{ componentProductId: string }> }>
): boolean {
  if (componentProductIds.includes(bundleProductId)) return true;

  const adj = new Map<string, string[]>();
  for (const b of existingBundles) {
    adj.set(
      b.bundleProductId,
      b.components.map((c) => c.componentProductId)
    );
  }
  adj.set(bundleProductId, componentProductIds);

  const visited = new Set<string>();
  const stack = [...componentProductIds];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === bundleProductId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of adj.get(cur) || []) {
      stack.push(next);
    }
  }
  return false;
}

export interface BundleAvailabilityAndPrice {
  bundleId: string;
  available: boolean;
  virtualStock: number;
  unavailableReason: string | null;
  componentSumPoisha: number;
  bundlePricePoisha: number;
  savingsPoisha: number;
  savingsPct: number;
  resolvedComponents: Array<{
    componentId: string;
    productId: string;
    variantId: string;
    titleEn: string;
    titleBn: string;
    sku: string;
    quantity: number;
    unitPricePoisha: number;
    availableStock: number;
  }>;
}

export function computeBundleAvailabilityAndPricing(params: {
  bundle: ProductBundleRecord;
  products: ProductRecord[];
  sellers: SellerRecord[];
  selectedOverrides?: Record<string, { variantId?: string; quantity?: number }>;
  nowIso?: string;
}): BundleAvailabilityAndPrice {
  const { bundle, products, sellers, selectedOverrides = {} } = params;
  const prodById = new Map(products.map((p) => [p.id, p]));
  const nowMs = Date.parse(params.nowIso || new Date().toISOString());

  if (bundle.status !== 'ACTIVE') {
    return {
      bundleId: bundle.id,
      available: false,
      virtualStock: 0,
      unavailableReason: `Bundle is ${bundle.status}`,
      componentSumPoisha: 0,
      bundlePricePoisha: 0,
      savingsPoisha: 0,
      savingsPct: 0,
      resolvedComponents: [],
    };
  }
  if (bundle.startsAt && nowMs < Date.parse(bundle.startsAt)) {
    return {
      bundleId: bundle.id,
      available: false,
      virtualStock: 0,
      unavailableReason: 'Bundle campaign has not started',
      componentSumPoisha: 0,
      bundlePricePoisha: 0,
      savingsPoisha: 0,
      savingsPct: 0,
      resolvedComponents: [],
    };
  }
  if (bundle.endsAt && nowMs > Date.parse(bundle.endsAt)) {
    return {
      bundleId: bundle.id,
      available: false,
      virtualStock: 0,
      unavailableReason: 'Bundle campaign has ended',
      componentSumPoisha: 0,
      bundlePricePoisha: 0,
      savingsPoisha: 0,
      savingsPct: 0,
      resolvedComponents: [],
    };
  }

  let virtualStock = Number.POSITIVE_INFINITY;
  let componentSumPoisha = 0;
  let componentDiscountedSumPoisha = 0;
  let unavailableReason: string | null = null;
  const resolvedComponents: BundleAvailabilityAndPrice['resolvedComponents'] = [];

  for (const comp of bundle.components) {
    const override = selectedOverrides[comp.id] || selectedOverrides[comp.componentProductId];
    const qty = override?.quantity !== undefined ? Math.floor(override.quantity) : comp.defaultQty;
    if (!comp.isRequired && qty <= 0) continue;
    if (qty < comp.minQty || qty > comp.maxQty) {
      unavailableReason = `Component quantity must be between ${comp.minQty} and ${comp.maxQty}`;
      virtualStock = 0;
      break;
    }

    const prod = prodById.get(comp.componentProductId);
    if (!prod || !isProductPublishable(prod, sellers)) {
      unavailableReason = `Bundle component "${comp.componentProductId}" is unpublished or unavailable`;
      virtualStock = 0;
      break;
    }

    const desiredVarId = override?.variantId || comp.defaultVariantId || prod.variants[0]?.id;
    if (
      override?.variantId &&
      comp.allowedVariantIds.length > 0 &&
      !comp.allowedVariantIds.includes(override.variantId)
    ) {
      unavailableReason = `Selected variant "${override.variantId}" is not allowed in this bundle`;
      virtualStock = 0;
      break;
    }

    const variant = prod.variants.find((v) => v.id === desiredVarId) || prod.variants[0];
    if (!variant) {
      unavailableReason = `Component "${prod.titleEn}" has no valid variant`;
      virtualStock = 0;
      break;
    }

    const avail = variant.unlimitedStock ? 999999 : Math.max(0, variant.stock - variant.reservedStock);
    const possibleBundles = Math.floor(avail / qty);
    if (possibleBundles < virtualStock) {
      virtualStock = possibleBundles;
    }
    if (possibleBundles <= 0 && !unavailableReason) {
      unavailableReason = `Insufficient stock for component "${prod.titleEn}" (${variant.sku})`;
    }

    const unitPoisha = bdtToPoisha(variant.priceBdt);
    const linePoisha = unitPoisha * qty;
    componentSumPoisha += linePoisha;
    const compDiscounted = Math.round((linePoisha * (100 - Math.max(0, Math.min(100, comp.componentDiscountPct)))) / 100);
    componentDiscountedSumPoisha += compDiscounted;

    resolvedComponents.push({
      componentId: comp.id,
      productId: prod.id,
      variantId: variant.id,
      titleEn: prod.titleEn,
      titleBn: prod.titleBn,
      sku: variant.sku,
      quantity: qty,
      unitPricePoisha: unitPoisha,
      availableStock: avail,
    });
  }

  if (resolvedComponents.length === 0) {
    virtualStock = 0;
    unavailableReason = unavailableReason || 'Bundle has no active components';
  }
  if (!Number.isFinite(virtualStock)) virtualStock = 0;

  let bundlePricePoisha = componentSumPoisha;
  if (bundle.pricingMethod === 'FIXED' && bundle.fixedPricePoisha !== null) {
    bundlePricePoisha = bundle.fixedPricePoisha;
  } else if (bundle.pricingMethod === 'PERCENT_OFF') {
    const pct = Math.max(0, Math.min(100, bundle.discountValue));
    bundlePricePoisha = Math.round((componentSumPoisha * (100 - pct)) / 100);
  } else if (bundle.pricingMethod === 'FIXED_OFF') {
    bundlePricePoisha = Math.max(0, componentSumPoisha - bdtToPoisha(bundle.discountValue));
  } else if (bundle.pricingMethod === 'COMPONENT_DISCOUNT') {
    bundlePricePoisha = componentDiscountedSumPoisha;
  }

  const savingsPoisha = Math.max(0, componentSumPoisha - bundlePricePoisha);
  const savingsPct =
    componentSumPoisha > 0 ? Math.round((savingsPoisha / componentSumPoisha) * 100) : 0;

  return {
    bundleId: bundle.id,
    available: virtualStock > 0 && unavailableReason === null,
    virtualStock,
    unavailableReason,
    componentSumPoisha,
    bundlePricePoisha,
    savingsPoisha,
    savingsPct,
    resolvedComponents,
  };
}

// ============================================================================
// 3. MANUAL & DYNAMIC COLLECTIONS ENGINE
// ============================================================================

export interface CollectionRuleCondition {
  field:
    | 'CATEGORY_SLUG'
    | 'BRAND_ID'
    | 'TAG_ID'
    | 'PRODUCT_TYPE'
    | 'ATTRIBUTE_VALUE'
    | 'PRICE_MIN_BDT'
    | 'PRICE_MAX_BDT'
    | 'DISCOUNT_MIN_PCT'
    | 'IN_STOCK'
    | 'MIN_RATING'
    | 'CREATED_WITHIN_DAYS'
    | 'SELLER_ID';
  values: Array<string | number | boolean>;
  attributeId?: string;
}

export interface CollectionRecord {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  descriptionEn: string;
  descriptionBn: string;
  mode: 'MANUAL' | 'DYNAMIC';
  ruleGroupOp: 'AND' | 'OR';
  rules: CollectionRuleCondition[];
  sortBy: 'featured' | 'price_asc' | 'price_desc' | 'newest' | 'best_selling' | 'rating';
  productLimit: number;
  startsAt: string | null;
  endsAt: string | null;
  navPlacement: string;
  homePlacement: boolean;
  seoIndexable: boolean;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  manualProductIds: string[];
  createdAt: string;
  updatedAt: string;
}

export function evaluateCollectionProducts(params: {
  collection: CollectionRecord;
  products: ProductRecord[];
  sellers: SellerRecord[];
  reviews: ProductReviewRecord[];
  productAttrValues: ProductAttributeValueRecord[];
  sellerOffers?: SellerOfferRecord[];
  salesCountByProductId?: Record<string, number>;
  nowIso?: string;
}): ProductRecord[] {
  const {
    collection,
    products,
    sellers,
    reviews,
    productAttrValues,
    sellerOffers = [],
    salesCountByProductId = {},
  } = params;
  const nowMs = Date.parse(params.nowIso || new Date().toISOString());

  if (collection.status !== 'ACTIVE') return [];
  if (collection.startsAt && nowMs < Date.parse(collection.startsAt)) return [];
  if (collection.endsAt && nowMs > Date.parse(collection.endsAt)) return [];

  const publishable = products.filter((p) => isProductPublishable(p, sellers));
  const ratingMap = new Map<string, number>();
  const ratingSums = new Map<string, { sum: number; count: number }>();
  for (const r of reviews) {
    if (r.status !== 'APPROVED') continue;
    const prev = ratingSums.get(r.productId) || { sum: 0, count: 0 };
    prev.sum += r.rating;
    prev.count += 1;
    ratingSums.set(r.productId, prev);
  }
  for (const [pid, d] of ratingSums.entries()) {
    ratingMap.set(pid, d.sum / d.count);
  }

  let matched: ProductRecord[];
  if (collection.mode === 'MANUAL') {
    const byId = new Map(publishable.map((p) => [p.id, p]));
    matched = collection.manualProductIds
      .map((id) => byId.get(id))
      .filter((p): p is ProductRecord => Boolean(p));
  } else {
    const evalRule = (p: ProductRecord, rule: CollectionRuleCondition): boolean => {
      const strVals = rule.values.map((v) => String(v).trim().toLowerCase());
      const numVal = Number(rule.values[0] ?? 0);
      const minPrice = Math.min(...p.variants.map((v) => v.priceBdt));
      const maxDiscountPct = Math.max(
        0,
        ...p.variants.map((v) =>
          v.compareAtBdt && v.compareAtBdt > v.priceBdt
            ? Math.round(((v.compareAtBdt - v.priceBdt) / v.compareAtBdt) * 100)
            : 0
        )
      );
      const inStock =
        p.variants.some((v) => v.unlimitedStock || v.stock - v.reservedStock > 0) ||
        sellerOffers.some(
          (o) => o.productId === p.id && o.status === 'ACTIVE' && (o.unlimitedStock || o.stock - o.reservedStock > 0)
        );

      switch (rule.field) {
        case 'CATEGORY_SLUG':
          return strVals.includes(p.categorySlug.toLowerCase());
        case 'BRAND_ID':
          return Boolean(p.brandId) && strVals.includes(p.brandId!.toLowerCase());
        case 'TAG_ID':
          return (p.tagIds || []).some((t) => strVals.includes(t.toLowerCase()));
        case 'PRODUCT_TYPE':
          return strVals.includes(getProductType(p).toLowerCase());
        case 'SELLER_ID':
          return strVals.includes(p.sellerId.toLowerCase());
        case 'PRICE_MIN_BDT':
          return minPrice >= numVal;
        case 'PRICE_MAX_BDT':
          return minPrice <= numVal;
        case 'DISCOUNT_MIN_PCT':
          return maxDiscountPct >= numVal;
        case 'IN_STOCK':
          return rule.values[0] === false ? !inStock : inStock;
        case 'MIN_RATING':
          return (ratingMap.get(p.id) ?? 0) >= numVal;
        case 'CREATED_WITHIN_DAYS': {
          const createdMs = Date.parse(p.createdAt);
          if (!Number.isFinite(createdMs)) return false;
          return nowMs - createdMs <= numVal * 86400 * 1000;
        }
        case 'ATTRIBUTE_VALUE': {
          const pRows = productAttrValues.filter(
            (r) => r.productId === p.id && (!rule.attributeId || r.attributeId === rule.attributeId)
          );
          return pRows.some(
            (r) =>
              (r.valueId && strVals.includes(r.valueId.toLowerCase())) ||
              strVals.includes(r.normalizedValue.toLowerCase()) ||
              strVals.includes(r.rawValue.toLowerCase())
          );
        }
        default:
          return false;
      }
    };

    matched = publishable.filter((p) => {
      if (!collection.rules || collection.rules.length === 0) return true;
      return collection.ruleGroupOp === 'OR'
        ? collection.rules.some((r) => evalRule(p, r))
        : collection.rules.every((r) => evalRule(p, r));
    });
  }

  // Sort deterministically
  const sorted = [...matched].sort((a, b) => {
    if (collection.sortBy === 'price_asc') {
      return Math.min(...a.variants.map((v) => v.priceBdt)) - Math.min(...b.variants.map((v) => v.priceBdt));
    }
    if (collection.sortBy === 'price_desc') {
      return Math.min(...b.variants.map((v) => v.priceBdt)) - Math.min(...a.variants.map((v) => v.priceBdt));
    }
    if (collection.sortBy === 'newest') {
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    if (collection.sortBy === 'rating') {
      return (ratingMap.get(b.id) ?? 0) - (ratingMap.get(a.id) ?? 0);
    }
    if (collection.sortBy === 'best_selling') {
      return (salesCountByProductId[b.id] ?? 0) - (salesCountByProductId[a.id] ?? 0);
    }
    return (a.featuredRank ?? 100) - (b.featuredRank ?? 100);
  });

  return sorted.slice(0, collection.productLimit);
}
