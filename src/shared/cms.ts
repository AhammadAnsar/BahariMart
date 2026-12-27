import type { BdAddressSelection } from './bdAddress';
import type { BangladeshDivision, ProductRecord, ProductType } from './commerce';
import { getProductType, scoreCatalogMatch } from './commerce';

export type CustomerStatus = 'ACTIVE' | 'VIP' | 'BLOCKED';

export interface CustomerRecord {
  id: string;
  customerCode?: string;
  name: string;
  phone: string;
  email: string;
  division: BangladeshDivision | string;
  address: string;
  bdAddress?: BdAddressSelection;
  notes: string;
  status: CustomerStatus;
  hasPassword?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TagRecord {
  id: string;
  slug: string;
  nameBn: string;
  nameEn: string;
  descriptionBn: string;
  descriptionEn: string;
  createdAt: string;
  updatedAt: string;
}

export interface TopicRecord {
  id: string;
  slug: string;
  titleBn: string;
  titleEn: string;
  descBn: string;
  descEn: string;
  categorySlugs: string[];
  tagIds: string[];
  productIds: string[];
  featured: boolean;
  status: 'ACTIVE' | 'DRAFT';
  createdAt: string;
  updatedAt: string;
}

export interface EventRecord {
  id: string;
  slug: string;
  kickerBn: string;
  kickerEn: string;
  titleBn: string;
  titleEn: string;
  descBn: string;
  descEn: string;
  ctaBn: string;
  ctaEn: string;
  dateLabelBn: string;
  dateLabelEn: string;
  startsAt: string | null;
  endsAt: string | null;
  image: string;
  imageAlt: string;
  categorySlugs: string[];
  productIds: string[];
  offerId: string | null;
  featuredOnHero: boolean;
  status: 'ACTIVE' | 'DRAFT';
  createdAt: string;
  updatedAt: string;
}

export type OfferDiscountType = 'FIXED' | 'PERCENT';

export interface OfferRecord {
  id: string;
  code: string;
  titleBn: string;
  titleEn: string;
  descriptionBn: string;
  descriptionEn: string;
  discountType: OfferDiscountType;
  discountValue: number;
  minOrderBdt: number;
  maxDiscountBdt: number | null;
  appliesToProductType: 'all' | ProductType;
  productIds: string[];
  eventId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usageCount: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PostRecord {
  id: string;
  slug: string;
  titleBn: string;
  titleEn: string;
  excerptBn: string;
  excerptEn: string;
  contentBn: string;
  contentEn: string;
  authorName: string;
  coverImage: string | null;
  status: 'PUBLISHED' | 'DRAFT';
  tagIds: string[];
  topicIds: string[];
  relatedProductIds: string[];
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PageTemplate = 'STANDARD' | 'POLICY' | 'LANDING';

export interface PageRecord {
  id: string;
  slug: string;
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  subtitleEn: string;
  contentBn: string;
  contentEn: string;
  template: PageTemplate;
  showInFooter: boolean;
  status: 'PUBLISHED' | 'DRAFT';
  createdAt: string;
  updatedAt: string;
}

export interface PublicCmsPayload {
  tags: TagRecord[];
  topics: TopicRecord[];
  events: EventRecord[];
  offers: OfferRecord[];
  posts: PostRecord[];
  pages: PageRecord[];
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/['"`]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** Rejects javascript:, data:, vbscript: and other unsafe URL schemes. */
export function isSafeMediaUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface OfferEvaluationLine {
  productId: string;
  productType: ProductType;
  lineTotalBdt: number;
}

export interface OfferEvaluationResult {
  applied: boolean;
  offer: OfferRecord | null;
  code: string | null;
  discountBdt: number;
  reason?: string;
}

export function evaluateDynamicOffer(
  rawCode: string | undefined,
  offers: OfferRecord[],
  lines: OfferEvaluationLine[],
  nowMs: number = Date.now()
): OfferEvaluationResult {
  const code = rawCode?.trim().toUpperCase();
  if (!code) {
    return { applied: false, offer: null, code: null, discountBdt: 0 };
  }

  const offer = offers.find((o) => o.code.trim().toUpperCase() === code);
  if (!offer) {
    return {
      applied: false,
      offer: null,
      code: null,
      discountBdt: 0,
      reason: 'Offer code not found.',
    };
  }
  if (!offer.active) {
    return {
      applied: false,
      offer: null,
      code: null,
      discountBdt: 0,
      reason: 'This offer is currently inactive.',
    };
  }
  if (offer.startsAt) {
    const startMs = Date.parse(offer.startsAt);
    if (Number.isFinite(startMs) && nowMs < startMs) {
      return {
        applied: false,
        offer: null,
        code: null,
        discountBdt: 0,
        reason: 'This offer has not started yet.',
      };
    }
  }
  if (offer.endsAt) {
    const endMs = Date.parse(offer.endsAt);
    if (Number.isFinite(endMs) && nowMs > endMs) {
      return {
        applied: false,
        offer: null,
        code: null,
        discountBdt: 0,
        reason: 'This offer has expired.',
      };
    }
  }
  if (offer.usageLimit !== null && offer.usageCount >= offer.usageLimit) {
    return {
      applied: false,
      offer: null,
      code: null,
      discountBdt: 0,
      reason: 'Offer redemption limit has been reached.',
    };
  }

  const eligibleLines = lines.filter((line) => {
    if (offer.appliesToProductType !== 'all' && line.productType !== offer.appliesToProductType) {
      return false;
    }
    if (offer.productIds.length > 0 && !offer.productIds.includes(line.productId)) {
      return false;
    }
    return true;
  });

  const eligibleSubtotal = eligibleLines.reduce((sum, l) => sum + l.lineTotalBdt, 0);
  const totalSubtotal = lines.reduce((sum, l) => sum + l.lineTotalBdt, 0);

  if (eligibleSubtotal <= 0) {
    return {
      applied: false,
      offer: null,
      code: null,
      discountBdt: 0,
      reason: 'No items in your bag qualify for this offer.',
    };
  }

  if (totalSubtotal < offer.minOrderBdt) {
    return {
      applied: false,
      offer: null,
      code: null,
      discountBdt: 0,
      reason: `Minimum order of ৳${offer.minOrderBdt.toLocaleString('en-US')} required.`,
    };
  }

  let discountBdt = 0;
  if (offer.discountType === 'PERCENT') {
    discountBdt = Math.round((eligibleSubtotal * offer.discountValue) / 100);
    if (offer.maxDiscountBdt !== null && offer.maxDiscountBdt > 0) {
      discountBdt = Math.min(discountBdt, offer.maxDiscountBdt);
    }
  } else {
    discountBdt = Math.round(offer.discountValue);
  }

  discountBdt = Math.max(0, Math.min(discountBdt, eligibleSubtotal));

  return {
    applied: discountBdt > 0,
    offer,
    code: offer.code.toUpperCase(),
    discountBdt,
  };
}

export function resolveProductsForTag(
  products: ProductRecord[],
  tag: TagRecord | undefined,
  fallbackSlug?: string
): ProductRecord[] {
  const targetSlug = normalizeSlug(tag?.slug || fallbackSlug || '');
  if (!targetSlug) return [];
  return products.filter((p) => {
    if (tag && Array.isArray(p.tagIds) && p.tagIds.includes(tag.id)) return true;
    if (p.keywords.some((kw) => normalizeSlug(kw) === targetSlug)) return true;
    return scoreCatalogMatch(p, targetSlug.replace(/-/g, ' ')) > 0;
  });
}

export function resolveProductsForTopic(
  products: ProductRecord[],
  topic: TopicRecord
): ProductRecord[] {
  const explicitIds = new Set(topic.productIds);
  const catSet = new Set(topic.categorySlugs);
  const tagSet = new Set(topic.tagIds);
  return products.filter((p) => {
    if (explicitIds.has(p.id)) return true;
    if (Array.isArray(p.topicIds) && p.topicIds.includes(topic.id)) return true;
    if (catSet.has(p.categorySlug)) return true;
    if (Array.isArray(p.tagIds) && p.tagIds.some((tid) => tagSet.has(tid))) return true;
    return false;
  });
}

export function resolveProductsForEvent(
  products: ProductRecord[],
  event: EventRecord
): ProductRecord[] {
  const explicitIds = new Set(event.productIds);
  const catSet = new Set(event.categorySlugs);
  return products.filter((p) => {
    if (explicitIds.has(p.id)) return true;
    if (catSet.has(p.categorySlug)) return true;
    return false;
  });
}

export interface CustomerComputedMetrics {
  orderCount: number;
  totalSpentBdt: number;
  lastOrderAt: string | null;
}

export function computeCustomerMetrics(
  customers: CustomerRecord[],
  orders: Array<{
    customerId?: string;
    phone: string;
    totalPayableBdt: number;
    paymentStatus: string;
    createdAt: string;
  }>
): Map<string, CustomerComputedMetrics> {
  const map = new Map<string, CustomerComputedMetrics>();
  for (const c of customers) {
    map.set(c.id, { orderCount: 0, totalSpentBdt: 0, lastOrderAt: null });
  }
  const byPhone = new Map(customers.map((c) => [c.phone.trim(), c.id]));

  for (const ord of orders) {
    const cid = ord.customerId || byPhone.get(ord.phone.trim());
    if (!cid) continue;
    const entry = map.get(cid);
    if (!entry) continue;
    entry.orderCount += 1;
    if (ord.paymentStatus !== 'REFUNDED') {
      entry.totalSpentBdt += ord.totalPayableBdt;
    }
    if (!entry.lastOrderAt || Date.parse(ord.createdAt) > Date.parse(entry.lastOrderAt)) {
      entry.lastOrderAt = ord.createdAt;
    }
  }
  return map;
}

export interface RelationalGraph {
  products: ProductRecord[];
  orders: Array<{ id: string; customerId?: string }>;
  subOrders: Array<{
    id: string;
    orderId: string;
    items: Array<{ productId: string; variantId: string; quantity: number; fulfillmentMode?: string }>;
  }>;
  returns: Array<{ id: string; subOrderId: string }>;
  customers: CustomerRecord[];
  tags: TagRecord[];
  topics: TopicRecord[];
  events: EventRecord[];
  offers: OfferRecord[];
  posts: PostRecord[];
  pages: PageRecord[];
}

export function cascadeDeleteProduct(graph: RelationalGraph, productId: string): boolean {
  const idx = graph.products.findIndex((p) => p.id === productId);
  if (idx === -1) return false;
  graph.products.splice(idx, 1);

  for (const topic of graph.topics) {
    topic.productIds = topic.productIds.filter((id) => id !== productId);
  }
  for (const ev of graph.events) {
    ev.productIds = ev.productIds.filter((id) => id !== productId);
  }
  for (const offer of graph.offers) {
    offer.productIds = offer.productIds.filter((id) => id !== productId);
  }
  for (const post of graph.posts) {
    post.relatedProductIds = post.relatedProductIds.filter((id) => id !== productId);
  }
  return true;
}

export function cascadeDeleteTag(graph: RelationalGraph, tagId: string): boolean {
  const idx = graph.tags.findIndex((t) => t.id === tagId);
  if (idx === -1) return false;
  const [removed] = graph.tags.splice(idx, 1);
  const removedSlug = normalizeSlug(removed.slug);

  for (const prod of graph.products) {
    if (Array.isArray(prod.tagIds)) {
      prod.tagIds = prod.tagIds.filter((id) => id !== tagId);
    }
    prod.keywords = prod.keywords.filter((kw) => normalizeSlug(kw) !== removedSlug);
  }
  for (const topic of graph.topics) {
    topic.tagIds = topic.tagIds.filter((id) => id !== tagId);
  }
  for (const post of graph.posts) {
    post.tagIds = post.tagIds.filter((id) => id !== tagId);
  }
  return true;
}

export function cascadeDeleteTopic(graph: RelationalGraph, topicId: string): boolean {
  const idx = graph.topics.findIndex((t) => t.id === topicId);
  if (idx === -1) return false;
  graph.topics.splice(idx, 1);

  for (const prod of graph.products) {
    if (Array.isArray(prod.topicIds)) {
      prod.topicIds = prod.topicIds.filter((id) => id !== topicId);
    }
  }
  for (const post of graph.posts) {
    post.topicIds = post.topicIds.filter((id) => id !== topicId);
  }
  return true;
}

export function cascadeDeleteEvent(graph: RelationalGraph, eventId: string): boolean {
  const idx = graph.events.findIndex((e) => e.id === eventId);
  if (idx === -1) return false;
  graph.events.splice(idx, 1);

  for (const offer of graph.offers) {
    if (offer.eventId === eventId) {
      offer.eventId = null;
    }
  }
  return true;
}

export function cascadeDeleteOffer(graph: RelationalGraph, offerId: string): boolean {
  const idx = graph.offers.findIndex((o) => o.id === offerId);
  if (idx === -1) return false;
  graph.offers.splice(idx, 1);

  for (const ev of graph.events) {
    if (ev.offerId === offerId) {
      ev.offerId = null;
    }
  }
  return true;
}

export function cascadeDeleteCustomer(graph: RelationalGraph, customerId: string): boolean {
  const idx = graph.customers.findIndex((c) => c.id === customerId);
  if (idx === -1) return false;
  graph.customers.splice(idx, 1);

  for (const ord of graph.orders) {
    if (ord.customerId === customerId) {
      delete ord.customerId;
    }
  }
  return true;
}

export function cascadeDeleteOrder(graph: RelationalGraph, orderId: string): boolean {
  const idx = graph.orders.findIndex((o) => o.id === orderId);
  if (idx === -1) return false;
  graph.orders.splice(idx, 1);

  const removedSubIds = new Set<string>();
  const keptSubs: typeof graph.subOrders = [];
  for (const sub of graph.subOrders) {
    if (sub.orderId === orderId) {
      removedSubIds.add(sub.id);
      // Restore stock for physical items
      for (const item of sub.items) {
        if (item.fulfillmentMode === 'digital') continue;
        const prod = graph.products.find((p) => p.id === item.productId);
        const variant = prod?.variants.find((v) => v.id === item.variantId);
        if (prod && variant && getProductType(prod) !== 'digital' && !variant.unlimitedStock) {
          variant.stock += item.quantity;
        }
      }
    } else {
      keptSubs.push(sub);
    }
  }
  graph.subOrders.splice(0, graph.subOrders.length, ...keptSubs);

  if (removedSubIds.size > 0) {
    const keptReturns = graph.returns.filter((r) => !removedSubIds.has(r.subOrderId));
    graph.returns.splice(0, graph.returns.length, ...keptReturns);
  }
  return true;
}
