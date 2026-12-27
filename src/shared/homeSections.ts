import { getProductType, type ProductRecord } from './commerce';

export interface HomeCategoryInput {
  slug: string;
  nameEn: string;
  nameBn: string;
  count: number;
  parentId?: string | null;
}

export type HomeCategoryLayoutVariant =
  | 'heritage-split'
  | 'literary-shelf'
  | 'digital-matrix'
  | 'slate-carousel'
  | 'magazine-duo'
  | 'boutique-spotlight'
  | 'botanical-spotlight';

export interface MainCategorySection {
  slug: string;
  nameEn: string;
  nameBn: string;
  totalCount: number;
  products: ProductRecord[];
  layoutVariant: HomeCategoryLayoutVariant;
}

/**
 * Selects featured products for the Asymmetric Bento Showcase.
 * Sorts by lowest featuredRank, preferring photographed items for the lead plate.
 */
export function selectFeaturedProducts(
  products: ProductRecord[],
  limit = 5
): ProductRecord[] {
  const active = products.filter((p) => p.active);
  const sorted = [...active].sort((a, b) => {
    const imgDiff = Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl));
    if (imgDiff !== 0) return imgDiff;
    const rankDiff = (a.featuredRank ?? 999) - (b.featuredRank ?? 999);
    if (rankDiff !== 0) return rankDiff;
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
  return sorted.slice(0, limit);
}

/**
 * Selects newest arrivals ordered strictly by creation timestamp descending.
 */
export function selectNewArrivalProducts(
  products: ProductRecord[],
  limit = 8
): ProductRecord[] {
  const active = products.filter((p) => p.active);
  const sorted = [...active].sort((a, b) => {
    const timeA = Number.isFinite(Date.parse(a.createdAt)) ? Date.parse(a.createdAt) : 0;
    const timeB = Number.isFinite(Date.parse(b.createdAt)) ? Date.parse(b.createdAt) : 0;
    if (timeB !== timeA) return timeB - timeA;
    return (a.featuredRank ?? 999) - (b.featuredRank ?? 999);
  });
  return sorted.slice(0, limit);
}

const MULTI_ITEM_CYCLE: HomeCategoryLayoutVariant[] = [
  'heritage-split',
  'literary-shelf',
  'digital-matrix',
  'slate-carousel',
  'magazine-duo',
];

function pickDistinctCategoryLayout(
  catSlug: string,
  items: ProductRecord[],
  usedSingleSpotlights: number,
  previousVariant: HomeCategoryLayoutVariant | null,
  index: number
): HomeCategoryLayoutVariant {
  const allDigital = items.length > 0 && items.every((p) => getProductType(p) === 'digital');
  const allBooks = items.length > 0 && items.every((p) => getProductType(p) === 'book');

  let candidate: HomeCategoryLayoutVariant;

  if (items.length === 1) {
    candidate =
      usedSingleSpotlights % 2 === 0 ? 'boutique-spotlight' : 'botanical-spotlight';
  } else if (allBooks || catSlug === 'books') {
    candidate = 'literary-shelf';
  } else if (allDigital && items.length >= 4) {
    candidate = 'digital-matrix';
  } else if (items.length === 2) {
    candidate = 'magazine-duo';
  } else if (catSlug === 'organic-pantry') {
    candidate = 'heritage-split';
  } else if (catSlug === 'electronics-care') {
    candidate = 'slate-carousel';
  } else {
    candidate = MULTI_ITEM_CYCLE[index % MULTI_ITEM_CYCLE.length];
  }

  // Guarantee no two adjacent main category sections share the same visual layout
  if (candidate === previousVariant) {
    if (items.length === 1) {
      candidate =
        previousVariant === 'boutique-spotlight'
          ? 'botanical-spotlight'
          : 'boutique-spotlight';
    } else {
      const alt = MULTI_ITEM_CYCLE.find((v) => v !== previousVariant);
      if (alt) candidate = alt;
    }
  }

  return candidate;
}

/**
 * Builds one curated section per top-level Main Category with guaranteed distinct visual layouts.
 * Excludes subcategories (parentId !== null), empty categories, and the generic 'common' bucket
 * when real main categories exist.
 */
export function buildMainCategorySections(
  categories: HomeCategoryInput[],
  products: ProductRecord[],
  maxPerCategory = 6
): MainCategorySection[] {
  const activeProducts = products.filter((p) => p.active);

  // Top-level main categories only
  const topLevel = categories.filter((c) => !c.parentId);
  const nonCommon = topLevel.filter((c) => c.slug !== 'common');
  const sourceCategories = nonCommon.length > 0 ? nonCommon : topLevel;

  const grouped: Array<{ cat: HomeCategoryInput; items: ProductRecord[] }> = [];
  for (const cat of sourceCategories) {
    const items = activeProducts
      .filter((p) => p.categorySlug === cat.slug)
      .sort((a, b) => {
        const imgDiff = Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl));
        if (imgDiff !== 0) return imgDiff;
        const rankDiff = (a.featuredRank ?? 999) - (b.featuredRank ?? 999);
        if (rankDiff !== 0) return rankDiff;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });
    if (items.length > 0) {
      grouped.push({ cat, items });
    }
  }

  // Order categories so rich visual categories lead naturally without clustering tiny 1-item sections first
  grouped.sort((a, b) => {
    const aHasPhoto = a.items.some((p) => Boolean(p.imageUrl)) ? 1 : 0;
    const bHasPhoto = b.items.some((p) => Boolean(p.imageUrl)) ? 1 : 0;
    const aMulti = a.items.length >= 2 ? 1 : 0;
    const bMulti = b.items.length >= 2 ? 1 : 0;
    if (bMulti !== aMulti) return bMulti - aMulti;
    if (bHasPhoto !== aHasPhoto) return bHasPhoto - aHasPhoto;
    return b.items.length - a.items.length;
  });

  const sections: MainCategorySection[] = [];
  let previousVariant: HomeCategoryLayoutVariant | null = null;
  let usedSingleSpotlights = 0;

  grouped.forEach(({ cat, items }, idx) => {
    const layoutVariant = pickDistinctCategoryLayout(
      cat.slug,
      items,
      usedSingleSpotlights,
      previousVariant,
      idx
    );
    if (items.length === 1) {
      usedSingleSpotlights += 1;
    }
    previousVariant = layoutVariant;

    const perSectionCap =
      layoutVariant === 'heritage-split'
        ? 8
        : layoutVariant === 'literary-shelf'
          ? 3
          : layoutVariant === 'magazine-duo'
            ? 2
            : layoutVariant === 'slate-carousel'
              ? 8
              : maxPerCategory;

    sections.push({
      slug: cat.slug,
      nameEn: cat.nameEn,
      nameBn: cat.nameBn || cat.nameEn,
      totalCount: items.length,
      products: items.slice(0, perSectionCap),
      layoutVariant,
    });
  });

  return sections;
}
