import {
  calculateDeliveryFee,
  getProductType,
  isProductPublishable,
  isVariantUnlimitedStock,
  normalizeSearchQuery,
  scoreCatalogMatch,
  type ProductRecord,
  type ProductType,
} from './commerce';
import {
  normalizeSlug,
  resolveProductsForEvent,
  resolveProductsForTag,
  resolveProductsForTopic,
} from './cms';
import { resolveShippingZoneFee } from './financeAndAccess';
import { poishaToBdt } from './money';
import {
  matchesSameVariantFilters,
  type AttributeDefinitionRecord,
  type AttributeValueRecord,
  type ProductAttributeValueRecord,
  type SellerOfferRecord,
} from './pimEngine';
import type {
  AttributeRecord,
  BrandRecord,
  CategoryRecord,
  EventRecord,
  ProductReviewRecord,
  SellerRecord,
  ShippingZoneRecord,
  TagRecord,
  TopicRecord,
} from '../types/commerce';

export type CatalogSortKey = 'featured' | 'price_asc' | 'price_desc' | 'newest' | 'rating';

export interface CatalogQueryParams {
  q?: string;
  category?: string;
  productType?: 'all' | ProductType;
  brandId?: string;
  brandSlug?: string;
  sellerId?: string;
  sellerSlug?: string;
  authorSlug?: string;
  publisherSlug?: string;
  tagSlug?: string;
  topicSlug?: string;
  eventSlug?: string;
  attributeIds?: string[];
  attributeFilters?: Record<string, string[]>;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  minDiscountPct?: number;
  inStockOnly?: boolean;
  sort?: CatalogSortKey;
  page?: number;
  limit?: number;
  includeFacets?: boolean;
}

export interface CatalogFacetOption {
  id: string;
  slug?: string;
  labelEn: string;
  labelBn: string;
  count: number;
}

export interface PimAttributeFacetGroup {
  attributeId: string;
  code: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  dataType: string;
  isVariation: boolean;
  options: Array<{
    valueKey: string;
    valueId: string | null;
    labelEn: string;
    labelBn: string;
    hexColor: string | null;
    count: number;
  }>;
}

export interface CatalogFacets {
  categories: CatalogFacetOption[];
  brands: CatalogFacetOption[];
  sellers: CatalogFacetOption[];
  productTypes: CatalogFacetOption[];
  attributes: Array<CatalogFacetOption & { groupName: string }>;
  pimAttributes?: PimAttributeFacetGroup[];
  priceBounds: { min: number; max: number };
}

export interface CatalogQueryResult {
  items: ProductRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  facets?: CatalogFacets;
  suggestions?: string[];
}

export interface CatalogAutocompletePayload {
  query: string;
  products: Array<{
    id: string;
    slug: string;
    titleEn: string;
    titleBn: string;
    categoryEn: string;
    categoryBn: string;
    priceBdt: number;
    compareAtBdt?: number;
    imageUrl: string | null;
    productType: ProductType;
  }>;
  categories: Array<{ slug: string; nameEn: string; nameBn: string; count: number }>;
  brands: Array<{ id: string; slug: string; nameEn: string; nameBn: string; count: number }>;
  authors: Array<{ slug: string; nameEn: string; nameBn: string; count: number }>;
  sellers: Array<{ id: string; slug: string; storeName: string; storeNameBn: string; verified: boolean }>;
}

export interface CatalogDiscoverySource {
  products: ProductRecord[];
  sellers: SellerRecord[];
  categories: CategoryRecord[];
  brands: BrandRecord[];
  attributes: AttributeRecord[];
  reviews: ProductReviewRecord[];
  tags?: TagRecord[];
  topics?: TopicRecord[];
  events?: EventRecord[];
  pimAttributeDefinitions?: AttributeDefinitionRecord[];
  pimAttributeValues?: AttributeValueRecord[];
  pimProductAttrValues?: ProductAttributeValueRecord[];
  pimSellerOffers?: SellerOfferRecord[];
}

export function expandCategoryDescendants(
  targetSlug: string,
  categories: CategoryRecord[]
): Set<string> {
  const normalizedTarget = normalizeSlug(targetSlug);
  const result = new Set<string>([normalizedTarget]);
  const root = categories.find((c) => normalizeSlug(c.slug) === normalizedTarget);
  if (!root) return result;

  const queue: string[] = [root.id];
  const visited = new Set<string>([root.id]);

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    for (const cat of categories) {
      if (cat.parentId === currentId && !visited.has(cat.id)) {
        visited.add(cat.id);
        result.add(normalizeSlug(cat.slug));
        queue.push(cat.id);
      }
    }
  }
  return result;
}

function getLowestVariantPrice(product: ProductRecord, sellerOffers?: SellerOfferRecord[]): number {
  const prices: number[] = [];
  for (const v of product.variants || []) {
    if (Number.isFinite(v.priceBdt) && v.priceBdt > 0) prices.push(v.priceBdt);
  }
  if (sellerOffers && sellerOffers.length > 0) {
    for (const o of sellerOffers) {
      if (o.productId === product.id && o.status === 'ACTIVE' && o.pricePoisha > 0) {
        prices.push(poishaToBdt(o.pricePoisha));
      }
    }
  }
  if (prices.length === 0) return 0;
  return Math.min(...prices);
}

function isProductInStock(product: ProductRecord, sellerOffers?: SellerOfferRecord[]): boolean {
  const masterOk = (product.variants || []).some(
    (v) => isVariantUnlimitedStock(product, v) || v.stock - v.reservedStock > 0
  );
  if (masterOk) return true;
  if (sellerOffers && sellerOffers.length > 0) {
    return sellerOffers.some(
      (o) =>
        o.productId === product.id &&
        o.status === 'ACTIVE' &&
        (o.unlimitedStock || o.stock - o.reservedStock > 0)
    );
  }
  return false;
}

function buildRatingIndex(reviews: ProductReviewRecord[]): Map<string, { avg: number; count: number }> {
  const sums = new Map<string, { sum: number; count: number }>();
  for (const r of reviews) {
    if (r.status !== 'APPROVED') continue;
    const prev = sums.get(r.productId) || { sum: 0, count: 0 };
    prev.sum += r.rating;
    prev.count += 1;
    sums.set(r.productId, prev);
  }
  const out = new Map<string, { avg: number; count: number }>();
  for (const [pid, data] of sums.entries()) {
    out.set(pid, { avg: data.sum / data.count, count: data.count });
  }
  return out;
}

function computeFacets(
  baseProducts: ProductRecord[],
  source: CatalogDiscoverySource
): CatalogFacets {
  const catCounts = new Map<string, number>();
  const brandCounts = new Map<string, number>();
  const sellerCounts = new Map<string, number>();
  const typeCounts = new Map<ProductType, number>();
  const attrCounts = new Map<string, number>();
  let minPrice = Number.POSITIVE_INFINITY;
  let maxPrice = 0;

  for (const p of baseProducts) {
    const slug = normalizeSlug(p.categorySlug);
    catCounts.set(slug, (catCounts.get(slug) || 0) + 1);

    if (p.brandId) {
      brandCounts.set(p.brandId, (brandCounts.get(p.brandId) || 0) + 1);
    }
    sellerCounts.set(p.sellerId, (sellerCounts.get(p.sellerId) || 0) + 1);

    const pt = getProductType(p);
    typeCounts.set(pt, (typeCounts.get(pt) || 0) + 1);

    for (const aid of p.attributeIds || []) {
      attrCounts.set(aid, (attrCounts.get(aid) || 0) + 1);
    }

    const price = getLowestVariantPrice(p);
    if (price < minPrice) minPrice = price;
    if (price > maxPrice) maxPrice = price;
  }

  const catMetaBySlug = new Map<string, { nameEn: string; nameBn: string }>();
  for (const c of source.categories) {
    catMetaBySlug.set(normalizeSlug(c.slug), { nameEn: c.nameEn, nameBn: c.nameBn });
  }
  for (const p of baseProducts) {
    const slug = normalizeSlug(p.categorySlug);
    if (!catMetaBySlug.has(slug)) {
      catMetaBySlug.set(slug, { nameEn: p.categoryEn, nameBn: p.categoryBn });
    }
  }

  const categories: CatalogFacetOption[] = Array.from(catCounts.entries())
    .map(([slug, count]) => {
      const meta = catMetaBySlug.get(slug);
      return {
        id: slug,
        slug,
        labelEn: meta?.nameEn || slug,
        labelBn: meta?.nameBn || meta?.nameEn || slug,
        count,
      };
    })
    .sort((a, b) => b.count - a.count || a.labelEn.localeCompare(b.labelEn));

  const brands: CatalogFacetOption[] = source.brands
    .filter((b) => (brandCounts.get(b.id) || 0) > 0)
    .map((b) => ({
      id: b.id,
      slug: b.slug,
      labelEn: b.nameEn,
      labelBn: b.nameBn || b.nameEn,
      count: brandCounts.get(b.id) || 0,
    }))
    .sort((a, b) => b.count - a.count);

  const sellers: CatalogFacetOption[] = source.sellers
    .filter((s) => s.status === 'ACTIVE' && (sellerCounts.get(s.id) || 0) > 0)
    .map((s) => ({
      id: s.id,
      slug: s.slug,
      labelEn: s.storeName,
      labelBn: s.storeNameBn || s.storeName,
      count: sellerCounts.get(s.id) || 0,
    }))
    .sort((a, b) => b.count - a.count);

  const typeMeta: Record<ProductType, { en: string; bn: string }> = {
    physical: { en: 'Physical Goods', bn: 'ফিজিক্যাল পণ্য' },
    book: { en: 'Books & E-Books', bn: 'বই ও ই-বুক' },
    digital: { en: 'Digital Downloads', bn: 'ডিজিটাল প্রোডাক্ট' },
  };
  const productTypes: CatalogFacetOption[] = (['physical', 'book', 'digital'] as ProductType[])
    .filter((t) => (typeCounts.get(t) || 0) > 0)
    .map((t) => ({
      id: t,
      slug: t,
      labelEn: typeMeta[t].en,
      labelBn: typeMeta[t].bn,
      count: typeCounts.get(t) || 0,
    }));

  const attributes: Array<CatalogFacetOption & { groupName: string }> = [];
  for (const attr of source.attributes) {
    const count = attrCounts.get(attr.id) || 0;
    if (count <= 0) continue;
    attributes.push({
      id: attr.id,
      slug: attr.slug,
      groupName: attr.nameEn,
      labelEn: attr.nameEn,
      labelBn: attr.nameBn || attr.nameEn,
      count,
    });
  }

  // Dynamic PIM attribute facets from authoritative product_attribute_values
  const pimAttributes: PimAttributeFacetGroup[] = [];
  if (source.pimAttributeDefinitions && source.pimProductAttrValues) {
    const prodIdSet = new Set(baseProducts.map((p) => p.id));
    const valById = new Map((source.pimAttributeValues || []).map((v) => [v.id, v]));
    const filterableDefs = source.pimAttributeDefinitions
      .filter((d) => d.status === 'ACTIVE' && d.isFilterable && d.isPublic)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    for (const def of filterableDefs) {
      const productSetsByValKey = new Map<
        string,
        { valueId: string | null; labelEn: string; labelBn: string; hexColor: string | null; products: Set<string> }
      >();
      for (const pav of source.pimProductAttrValues) {
        if (pav.attributeId !== def.id || !prodIdSet.has(pav.productId)) continue;
        const cv = pav.valueId ? valById.get(pav.valueId) : undefined;
        const key = (cv?.code || pav.normalizedValue || pav.rawValue || '').trim().toLowerCase();
        if (!key) continue;
        const existing = productSetsByValKey.get(key) || {
          valueId: cv?.id ?? null,
          labelEn: cv?.labelEn || pav.normalizedValue || pav.rawValue,
          labelBn: cv?.labelBn || cv?.labelEn || pav.normalizedValue || pav.rawValue,
          hexColor: cv?.hexColor ?? null,
          products: new Set<string>(),
        };
        existing.products.add(pav.productId);
        productSetsByValKey.set(key, existing);
      }
      if (productSetsByValKey.size > 0) {
        pimAttributes.push({
          attributeId: def.id,
          code: def.code,
          slug: def.slug,
          nameEn: def.nameEn,
          nameBn: def.nameBn,
          dataType: def.dataType,
          isVariation: def.isVariation,
          options: Array.from(productSetsByValKey.entries())
            .map(([valueKey, meta]) => ({
              valueKey,
              valueId: meta.valueId,
              labelEn: meta.labelEn,
              labelBn: meta.labelBn,
              hexColor: meta.hexColor,
              count: meta.products.size,
            }))
            .sort((a, b) => b.count - a.count || a.labelEn.localeCompare(b.labelEn)),
        });
      }
    }
  }

  return {
    categories,
    brands,
    sellers,
    productTypes,
    attributes,
    ...(pimAttributes.length > 0 ? { pimAttributes } : {}),
    priceBounds: {
      min: Number.isFinite(minPrice) ? minPrice : 0,
      max: maxPrice,
    },
  };
}

export function queryCatalogProducts(
  source: CatalogDiscoverySource,
  params: CatalogQueryParams
): CatalogQueryResult {
  const publishable = source.products.filter((p) => isProductPublishable(p, source.sellers));
  const ratingIndex = buildRatingIndex(source.reviews || []);

  // Context filters (tag/topic/event/author/publisher/sellerSlug) narrow the route scope first
  let scoped = publishable;

  if (params.sellerSlug) {
    const slug = normalizeSlug(params.sellerSlug);
    const seller = source.sellers.find((s) => normalizeSlug(s.slug) === slug && s.status === 'ACTIVE');
    scoped = seller ? scoped.filter((p) => p.sellerId === seller.id) : [];
  }

  if (params.authorSlug) {
    const slug = normalizeSlug(params.authorSlug);
    scoped = scoped.filter((p) => p.bookMeta && normalizeSlug(p.bookMeta.authorSlug) === slug);
  }

  if (params.publisherSlug) {
    const slug = normalizeSlug(params.publisherSlug);
    scoped = scoped.filter((p) => p.bookMeta && normalizeSlug(p.bookMeta.publisherSlug) === slug);
  }

  if (params.tagSlug) {
    const slug = normalizeSlug(params.tagSlug);
    const tagObj = (source.tags || []).find((t) => normalizeSlug(t.slug) === slug);
    scoped = resolveProductsForTag(scoped, tagObj, params.tagSlug);
  }

  if (params.topicSlug) {
    const slug = normalizeSlug(params.topicSlug);
    const topicObj = (source.topics || []).find((t) => normalizeSlug(t.slug) === slug);
    scoped = topicObj ? resolveProductsForTopic(scoped, topicObj) : [];
  }

  if (params.eventSlug) {
    const slug = normalizeSlug(params.eventSlug);
    const eventObj = (source.events || []).find((e) => normalizeSlug(e.slug) === slug);
    scoped = eventObj ? resolveProductsForEvent(scoped, eventObj) : [];
  }

  const trimmedQuery = (params.q || '').trim();
  const scoreMap = new Map<string, number>();

  if (trimmedQuery) {
    const matched: ProductRecord[] = [];
    for (const p of scoped) {
      const score = scoreCatalogMatch(p, trimmedQuery);
      if (score > 0) {
        scoreMap.set(p.id, score);
        matched.push(p);
      }
    }
    scoped = matched;
  }

  // Compute facets against the search/route-scoped pool BEFORE user facet narrowing
  const facets = params.includeFacets ? computeFacets(scoped, source) : undefined;

  let filtered = scoped;

  if (params.category && params.category !== 'all') {
    const allowedSlugs = expandCategoryDescendants(params.category, source.categories);
    filtered = filtered.filter((p) => allowedSlugs.has(normalizeSlug(p.categorySlug)));
  }

  if (params.productType && params.productType !== 'all') {
    filtered = filtered.filter((p) => getProductType(p) === params.productType);
  }

  if (params.brandSlug) {
    const bSlug = normalizeSlug(params.brandSlug);
    const brandObj = source.brands.find((b) => normalizeSlug(b.slug) === bSlug);
    filtered = brandObj ? filtered.filter((p) => p.brandId === brandObj.id) : [];
  }

  if (params.brandId && params.brandId !== 'all') {
    filtered = filtered.filter((p) => p.brandId === params.brandId);
  }

  if (params.sellerId && params.sellerId !== 'all') {
    filtered = filtered.filter(
      (p) =>
        p.sellerId === params.sellerId ||
        (source.pimSellerOffers || []).some(
          (o) => o.productId === p.id && o.sellerId === params.sellerId && o.status === 'ACTIVE'
        )
    );
  }

  if (params.attributeIds && params.attributeIds.length > 0) {
    const reqSet = new Set(params.attributeIds);
    filtered = filtered.filter((p) => {
      const ids = p.attributeIds || [];
      for (const wanted of reqSet) {
        if (!ids.includes(wanted)) return false;
      }
      return true;
    });
  }

  // Unified PIM Dynamic Attribute Filtering (OR within same attribute, AND across attributes, same-variant aware)
  if (
    params.attributeFilters &&
    Object.keys(params.attributeFilters).length > 0 &&
    source.pimAttributeDefinitions &&
    source.pimProductAttrValues
  ) {
    const defsById = new Map(source.pimAttributeDefinitions.map((d) => [d.id, d]));
    filtered = filtered.filter((p) =>
      matchesSameVariantFilters({
        product: p,
        productAttrValues: source.pimProductAttrValues!,
        definitionsById: defsById,
        filtersByAttributeKey: params.attributeFilters!,
        requirePurchasableVariant: Boolean(params.inStockOnly),
        sellerOffers: source.pimSellerOffers,
      })
    );
  }

  if (typeof params.minPrice === 'number' && Number.isFinite(params.minPrice) && params.minPrice > 0) {
    filtered = filtered.filter((p) => getLowestVariantPrice(p, source.pimSellerOffers) >= params.minPrice!);
  }

  if (typeof params.maxPrice === 'number' && Number.isFinite(params.maxPrice) && params.maxPrice > 0) {
    filtered = filtered.filter((p) => getLowestVariantPrice(p, source.pimSellerOffers) <= params.maxPrice!);
  }

  if (typeof params.minDiscountPct === 'number' && Number.isFinite(params.minDiscountPct) && params.minDiscountPct > 0) {
    filtered = filtered.filter((p) =>
      (p.variants || []).some(
        (v) =>
          v.compareAtBdt &&
          v.compareAtBdt > v.priceBdt &&
          Math.round(((v.compareAtBdt - v.priceBdt) / v.compareAtBdt) * 100) >= params.minDiscountPct!
      )
    );
  }

  if (typeof params.minRating === 'number' && Number.isFinite(params.minRating) && params.minRating > 0) {
    filtered = filtered.filter((p) => {
      const stat = ratingIndex.get(p.id);
      return Boolean(stat && stat.avg >= params.minRating!);
    });
  }

  if (params.inStockOnly) {
    filtered = filtered.filter((p) => isProductInStock(p, source.pimSellerOffers));
  }

  const sortKey: CatalogSortKey = params.sort || 'featured';
  filtered = [...filtered].sort((a, b) => {
    if (trimmedQuery && sortKey === 'featured') {
      const diff = (scoreMap.get(b.id) || 0) - (scoreMap.get(a.id) || 0);
      if (diff !== 0) return diff;
    }
    if (sortKey === 'price_asc') {
      return (
        getLowestVariantPrice(a, source.pimSellerOffers) -
        getLowestVariantPrice(b, source.pimSellerOffers)
      );
    }
    if (sortKey === 'price_desc') {
      return (
        getLowestVariantPrice(b, source.pimSellerOffers) -
        getLowestVariantPrice(a, source.pimSellerOffers)
      );
    }
    if (sortKey === 'newest') {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    if (sortKey === 'rating') {
      const ra = ratingIndex.get(a.id);
      const rb = ratingIndex.get(b.id);
      const avgDiff = (rb?.avg || 0) - (ra?.avg || 0);
      if (avgDiff !== 0) return avgDiff;
      return (rb?.count || 0) - (ra?.count || 0);
    }
    return a.featuredRank - b.featuredRank;
  });

  const limit = Math.min(200, Math.max(1, Math.floor(params.limit || 24)));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(totalPages, Math.max(1, Math.floor(params.page || 1)));
  const start = (page - 1) * limit;
  const items = filtered.slice(start, start + limit);

  let suggestions: string[] | undefined;
  if (total === 0 && trimmedQuery) {
    const catNames = Array.from(
      new Set(
        publishable
          .map((p) => p.categoryEn)
          .filter(Boolean)
      )
    ).slice(0, 5);
    suggestions = catNames;
  }

  return {
    items,
    total,
    page,
    limit,
    totalPages,
    ...(facets ? { facets } : {}),
    ...(suggestions ? { suggestions } : {}),
  };
}

export function autocompleteCatalog(
  source: CatalogDiscoverySource,
  rawQuery: string,
  limit = 6
): CatalogAutocompletePayload {
  const query = rawQuery.trim();
  const normalized = normalizeSearchQuery(query);
  if (!normalized) {
    return { query, products: [], categories: [], brands: [], authors: [], sellers: [] };
  }

  const publishable = source.products.filter((p) => isProductPublishable(p, source.sellers));
  const cap = Math.min(12, Math.max(1, limit));

  const products = publishable
    .map((p) => ({ p, score: scoreCatalogMatch(p, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.p.featuredRank - b.p.featuredRank)
    .slice(0, cap)
    .map(({ p }) => {
      const v = p.variants[0];
      return {
        id: p.id,
        slug: p.slug,
        titleEn: p.titleEn,
        titleBn: p.titleBn,
        categoryEn: p.categoryEn,
        categoryBn: p.categoryBn,
        priceBdt: v?.priceBdt ?? 0,
        compareAtBdt: v?.compareAtBdt,
        imageUrl: p.imageUrl,
        productType: getProductType(p),
      };
    });

  // Categories matching query
  const catCounts = new Map<string, { slug: string; nameEn: string; nameBn: string; count: number }>();
  for (const p of publishable) {
    const slug = normalizeSlug(p.categorySlug);
    const prev = catCounts.get(slug) || {
      slug,
      nameEn: p.categoryEn,
      nameBn: p.categoryBn,
      count: 0,
    };
    prev.count += 1;
    catCounts.set(slug, prev);
  }
  const categories = Array.from(catCounts.values())
    .filter((c) => normalizeSearchQuery(`${c.nameEn} ${c.nameBn} ${c.slug}`).includes(normalized))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  // Brands matching query
  const brandCounts = new Map<string, number>();
  for (const p of publishable) {
    if (p.brandId) brandCounts.set(p.brandId, (brandCounts.get(p.brandId) || 0) + 1);
  }
  const brands = source.brands
    .filter(
      (b) =>
        (brandCounts.get(b.id) || 0) > 0 &&
        normalizeSearchQuery(`${b.nameEn} ${b.nameBn} ${b.slug}`).includes(normalized)
    )
    .map((b) => ({
      id: b.id,
      slug: b.slug,
      nameEn: b.nameEn,
      nameBn: b.nameBn || b.nameEn,
      count: brandCounts.get(b.id) || 0,
    }))
    .slice(0, 4);

  // Book authors matching query
  const authorMap = new Map<string, { slug: string; nameEn: string; nameBn: string; count: number }>();
  for (const p of publishable) {
    if (!p.bookMeta?.authorSlug) continue;
    const prev = authorMap.get(p.bookMeta.authorSlug) || {
      slug: p.bookMeta.authorSlug,
      nameEn: p.bookMeta.authorName,
      nameBn: p.bookMeta.authorNameBn,
      count: 0,
    };
    prev.count += 1;
    authorMap.set(p.bookMeta.authorSlug, prev);
  }
  const authors = Array.from(authorMap.values())
    .filter((a) => normalizeSearchQuery(`${a.nameEn} ${a.nameBn}`).includes(normalized))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  // Verified active sellers matching query
  const sellers = source.sellers
    .filter(
      (s) =>
        s.status === 'ACTIVE' &&
        normalizeSearchQuery(`${s.storeName} ${s.storeNameBn} ${s.city}`).includes(normalized)
    )
    .slice(0, 4)
    .map((s) => ({
      id: s.id,
      slug: s.slug,
      storeName: s.storeName,
      storeNameBn: s.storeNameBn,
      verified: s.verified,
    }));

  return { query, products, categories, brands, authors, sellers };
}

export interface DeliveryEstimateResult {
  division: string;
  feeBdt: number;
  freeOverBdt: number;
  freeDeliveryApplied: boolean;
  estimatedDays: string;
  codAvailable: boolean;
  zoneName: string;
}

export function computeDeliveryEstimateForDivision(
  division: string,
  shippingZones: ShippingZoneRecord[],
  subtotalBdt = 0,
  isDigitalOnly = false
): DeliveryEstimateResult {
  const cleanDivision = division.trim() || 'Dhaka Metro';
  if (isDigitalOnly) {
    return {
      division: cleanDivision,
      feeBdt: 0,
      freeOverBdt: 0,
      freeDeliveryApplied: true,
      estimatedDays: 'Instant download',
      codAvailable: false,
      zoneName: 'Digital Delivery',
    };
  }

  const matchedZone = shippingZones.find((z) =>
    z.active &&
    z.regions.some((r) => r.trim().toLowerCase() === cleanDivision.toLowerCase())
  );

  const resolved = resolveShippingZoneFee(cleanDivision, subtotalBdt, shippingZones);

  return {
    division: cleanDivision,
    feeBdt: resolved.feeBdt,
    freeOverBdt: matchedZone ? matchedZone.freeOverBdt : resolved.freeDeliveryThresholdBdt,
    freeDeliveryApplied: resolved.freeDeliveryApplied,
    estimatedDays: resolved.estimatedDays,
    codAvailable: resolved.codAllowed,
    zoneName: matchedZone ? matchedZone.name : resolved.zoneName,
  };
}
