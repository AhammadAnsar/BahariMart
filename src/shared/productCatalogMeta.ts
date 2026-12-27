import type { ProductRecord } from './commerce';
import { normalizeSlug } from './cms';

export interface BrandRecord {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  descriptionEn: string;
  descriptionBn: string;
  logoUrl: string | null;
  website: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryRecord {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  parentId: string | null;
  descriptionEn: string;
  descriptionBn: string;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AttributeType = 'select' | 'color' | 'size' | 'text';

export interface AttributeTerm {
  id: string;
  labelEn: string;
  labelBn: string;
  slug: string;
  swatchColor?: string;
}

export interface AttributeRecord {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  type: AttributeType;
  terms: AttributeTerm[];
  createdAt: string;
  updatedAt: string;
}

export type SizeGuideUnit = 'cm' | 'inch' | 'g' | 'pages';

export interface SizeGuideRecord {
  id: string;
  slug: string;
  titleEn: string;
  titleBn: string;
  unit: SizeGuideUnit;
  categorySlugs: string[];
  columns: string[];
  rows: string[][];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type ProductReviewStatus = 'APPROVED' | 'PENDING' | 'SPAM';

export interface ProductReviewRecord {
  id: string;
  productId: string;
  authorName: string;
  authorEmail: string;
  rating: number;
  comment: string;
  status: ProductReviewStatus;
  verifiedPurchase: boolean;
  adminReply: string;
  createdAt: string;
  updatedAt: string;
}

export interface WishlistEntryRecord {
  id: string;
  productId: string;
  sessionKey: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  createdAt: string;
}

export interface CategoryTreeNode {
  category: CategoryRecord;
  depth: number;
  parentNameEn: string | null;
}

export interface ReviewStatsSummary {
  total: number;
  approved: number;
  pending: number;
  spam: number;
  averageApprovedRating: number;
}

export interface WishlistProductSummary {
  productId: string;
  productTitleEn: string;
  productTitleBn: string;
  productSlug: string;
  imageUrl: string | null;
  priceBdt: number;
  saveCount: number;
  latestSavedAt: string;
}

export function computeBrandProductCounts(
  brands: BrandRecord[],
  products: ProductRecord[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const b of brands) counts.set(b.id, 0);
  const bySlug = new Map(brands.map((b) => [normalizeSlug(b.slug), b.id]));
  const byName = new Map(brands.map((b) => [b.nameEn.trim().toLowerCase(), b.id]));

  for (const prod of products) {
    if (prod.brandId && counts.has(prod.brandId)) {
      counts.set(prod.brandId, (counts.get(prod.brandId) ?? 0) + 1);
      continue;
    }
    const inferredId =
      byName.get(prod.sellerName.trim().toLowerCase()) ||
      bySlug.get(normalizeSlug(prod.sellerName));
    if (inferredId && counts.has(inferredId)) {
      counts.set(inferredId, (counts.get(inferredId) ?? 0) + 1);
    }
  }
  return counts;
}

export function computeCategoryProductCounts(
  categories: CategoryRecord[],
  products: ProductRecord[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of categories) counts.set(c.id, 0);
  const bySlug = new Map(categories.map((c) => [normalizeSlug(c.slug), c.id]));

  for (const prod of products) {
    const id = bySlug.get(normalizeSlug(prod.categorySlug));
    if (id && counts.has(id)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

export function buildCategoryTreeList(categories: CategoryRecord[]): CategoryTreeNode[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const childrenMap = new Map<string | null, CategoryRecord[]>();

  for (const cat of categories) {
    const parentKey = cat.parentId && byId.has(cat.parentId) && cat.parentId !== cat.id ? cat.parentId : null;
    const list = childrenMap.get(parentKey) ?? [];
    list.push(cat);
    childrenMap.set(parentKey, list);
  }

  for (const list of childrenMap.values()) {
    list.sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  }

  const out: CategoryTreeNode[] = [];
  const visited = new Set<string>();

  const walk = (parentId: string | null, depth: number) => {
    const list = childrenMap.get(parentId) ?? [];
    for (const cat of list) {
      if (visited.has(cat.id)) continue;
      visited.add(cat.id);
      const parent = parentId ? byId.get(parentId) ?? null : null;
      out.push({
        category: cat,
        depth,
        parentNameEn: parent ? parent.nameEn : null,
      });
      walk(cat.id, depth + 1);
    }
  };

  walk(null, 0);

  // Include any cyclic fallback entries safely
  for (const cat of categories) {
    if (!visited.has(cat.id)) {
      out.push({ category: cat, depth: 0, parentNameEn: null });
    }
  }

  return out;
}

export function computeAttributeProductCounts(
  attributes: AttributeRecord[],
  products: ProductRecord[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const a of attributes) counts.set(a.id, 0);

  for (const prod of products) {
    const linked = Array.isArray(prod.attributeIds) ? prod.attributeIds : [];
    for (const attrId of linked) {
      if (counts.has(attrId)) {
        counts.set(attrId, (counts.get(attrId) ?? 0) + 1);
      }
    }
  }
  return counts;
}

export function computeSizeGuideProductCounts(
  sizeGuides: SizeGuideRecord[],
  products: ProductRecord[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const sg of sizeGuides) {
    const catSet = new Set(sg.categorySlugs.map(normalizeSlug));
    let count = 0;
    for (const prod of products) {
      if (prod.sizeGuideId === sg.id || catSet.has(normalizeSlug(prod.categorySlug))) {
        count += 1;
      }
    }
    counts.set(sg.id, count);
  }
  return counts;
}

export function resolveSizeGuideForProduct(
  product: ProductRecord,
  sizeGuides: SizeGuideRecord[]
): SizeGuideRecord | null {
  if (product.sizeGuideId) {
    const direct = sizeGuides.find((sg) => sg.id === product.sizeGuideId);
    if (direct) return direct;
  }
  const prodCat = normalizeSlug(product.categorySlug);
  return sizeGuides.find((sg) => sg.categorySlugs.some((c) => normalizeSlug(c) === prodCat)) ?? null;
}

export function validateSizeGuideTable(
  columns: unknown,
  rows: unknown
): { valid: boolean; columns: string[]; rows: string[][]; error?: string } {
  if (!Array.isArray(columns)) {
    return { valid: false, columns: [], rows: [], error: 'Size guide columns must be an array' };
  }
  const cleanColumns = columns
    .map((c) => (typeof c === 'string' ? c.trim() : ''))
    .filter((c) => c.length > 0);
  if (cleanColumns.length < 2) {
    return { valid: false, columns: [], rows: [], error: 'At least 2 columns are required for a size guide' };
  }
  if (cleanColumns.length > 8) {
    return { valid: false, columns: [], rows: [], error: 'Maximum 8 columns are allowed' };
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return { valid: false, columns: cleanColumns, rows: [], error: 'At least 1 measurement row is required' };
  }

  const cleanRows: string[][] = [];
  for (const rawRow of rows) {
    if (!Array.isArray(rawRow)) continue;
    const normalizedRow = cleanColumns.map((_, idx) => {
      const cell = rawRow[idx];
      return typeof cell === 'string' || typeof cell === 'number' ? String(cell).trim() : '';
    });
    if (normalizedRow.some((cell) => cell.length > 0)) {
      cleanRows.push(normalizedRow);
    }
  }

  if (cleanRows.length === 0) {
    return { valid: false, columns: cleanColumns, rows: [], error: 'Enter at least one non-empty row' };
  }

  return { valid: true, columns: cleanColumns, rows: cleanRows };
}

export function computeReviewStats(reviews: ProductReviewRecord[]): ReviewStatsSummary {
  let approved = 0;
  let pending = 0;
  let spam = 0;
  let approvedRatingSum = 0;

  for (const r of reviews) {
    if (r.status === 'APPROVED') {
      approved += 1;
      approvedRatingSum += Math.min(5, Math.max(1, r.rating));
    } else if (r.status === 'PENDING') {
      pending += 1;
    } else {
      spam += 1;
    }
  }

  return {
    total: reviews.length,
    approved,
    pending,
    spam,
    averageApprovedRating: approved > 0 ? Number((approvedRatingSum / approved).toFixed(1)) : 0,
  };
}

export function aggregateWishlistAnalytics(
  entries: WishlistEntryRecord[],
  products: ProductRecord[]
): WishlistProductSummary[] {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const grouped = new Map<string, { count: number; latestSavedAt: string }>();

  for (const entry of entries) {
    if (!productMap.has(entry.productId)) continue;
    const prev = grouped.get(entry.productId);
    if (!prev) {
      grouped.set(entry.productId, { count: 1, latestSavedAt: entry.createdAt });
    } else {
      prev.count += 1;
      if (Date.parse(entry.createdAt) > Date.parse(prev.latestSavedAt)) {
        prev.latestSavedAt = entry.createdAt;
      }
    }
  }

  const summaries: WishlistProductSummary[] = [];
  for (const [productId, stat] of grouped.entries()) {
    const prod = productMap.get(productId);
    if (!prod) continue;
    summaries.push({
      productId,
      productTitleEn: prod.titleEn,
      productTitleBn: prod.titleBn,
      productSlug: prod.slug,
      imageUrl: prod.imageUrl,
      priceBdt: prod.variants[0]?.priceBdt ?? 0,
      saveCount: stat.count,
      latestSavedAt: stat.latestSavedAt,
    });
  }

  return summaries.sort(
    (a, b) => b.saveCount - a.saveCount || Date.parse(b.latestSavedAt) - Date.parse(a.latestSavedAt)
  );
}

export interface ProductCatalogMetaGraph {
  products: ProductRecord[];
  brands: BrandRecord[];
  categories: CategoryRecord[];
  attributes: AttributeRecord[];
  sizeGuides: SizeGuideRecord[];
  reviews: ProductReviewRecord[];
  wishlists: WishlistEntryRecord[];
  topics?: Array<{ categorySlugs: string[] }>;
  events?: Array<{ categorySlugs: string[] }>;
}

export function cascadeDeleteBrand(graph: ProductCatalogMetaGraph, brandId: string): boolean {
  const idx = graph.brands.findIndex((b) => b.id === brandId);
  if (idx === -1) return false;
  graph.brands.splice(idx, 1);

  for (const prod of graph.products) {
    if (prod.brandId === brandId) {
      prod.brandId = null;
    }
  }
  return true;
}

export function cascadeDeleteCategory(graph: ProductCatalogMetaGraph, categoryId: string): boolean {
  const idx = graph.categories.findIndex((c) => c.id === categoryId);
  if (idx === -1) return false;
  const [removed] = graph.categories.splice(idx, 1);
  const removedSlug = normalizeSlug(removed.slug);

  for (const cat of graph.categories) {
    if (cat.parentId === categoryId) {
      cat.parentId = null;
    }
  }
  for (const sg of graph.sizeGuides) {
    sg.categorySlugs = sg.categorySlugs.filter((s) => normalizeSlug(s) !== removedSlug);
  }
  if (Array.isArray(graph.topics)) {
    for (const t of graph.topics) {
      t.categorySlugs = t.categorySlugs.filter((s) => normalizeSlug(s) !== removedSlug);
    }
  }
  if (Array.isArray(graph.events)) {
    for (const ev of graph.events) {
      ev.categorySlugs = ev.categorySlugs.filter((s) => normalizeSlug(s) !== removedSlug);
    }
  }
  return true;
}

export function cascadeDeleteAttribute(graph: ProductCatalogMetaGraph, attributeId: string): boolean {
  const idx = graph.attributes.findIndex((a) => a.id === attributeId);
  if (idx === -1) return false;
  graph.attributes.splice(idx, 1);

  for (const prod of graph.products) {
    if (Array.isArray(prod.attributeIds)) {
      prod.attributeIds = prod.attributeIds.filter((id) => id !== attributeId);
    }
  }
  return true;
}

export function cascadeDeleteSizeGuide(graph: ProductCatalogMetaGraph, sizeGuideId: string): boolean {
  const idx = graph.sizeGuides.findIndex((sg) => sg.id === sizeGuideId);
  if (idx === -1) return false;
  graph.sizeGuides.splice(idx, 1);

  for (const prod of graph.products) {
    if (prod.sizeGuideId === sizeGuideId) {
      prod.sizeGuideId = null;
    }
  }
  return true;
}

export function cleanupProductCatalogRelations(
  graph: ProductCatalogMetaGraph,
  productId: string
): void {
  const keptReviews = graph.reviews.filter((r) => r.productId !== productId);
  graph.reviews.splice(0, graph.reviews.length, ...keptReviews);

  const keptWishlists = graph.wishlists.filter((w) => w.productId !== productId);
  graph.wishlists.splice(0, graph.wishlists.length, ...keptWishlists);
}
