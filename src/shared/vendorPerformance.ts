import type { ProductRecord, SellerRecord } from './commerce';
import type { ProductReviewRecord, SubOrderRecord } from '../types/commerce';

export interface PublicSellerSummary {
  id: string;
  slug: string;
  storeName: string;
  storeNameBn: string;
  city: string;
  verified: boolean;
  logoUrl?: string;
  productCount: number;
  completedOrders: number;
  totalUnitsSold: number;
  avgRating: number | null;
  reviewCount: number;
  primaryCategoryEn: string;
  primaryCategoryBn: string;
  performanceScore: number;
}

export type VendorEmblemStyle = 'official' | 'botanical' | 'press' | 'tea' | 'smart' | 'monogram';

export interface VendorBrandTheme {
  style: VendorEmblemStyle;
  surfaceBg: string;
  borderColor: string;
  accentColor: string;
  inkColor: string;
  monogram: string;
}

/**
 * Computes deterministic, real-data-only vendor performance summaries
 * for active sellers using live catalog products, sub-orders, and approved reviews.
 */
export function rankPublicSellers(
  sellers: SellerRecord[],
  products: ProductRecord[],
  subOrders: SubOrderRecord[],
  reviews: ProductReviewRecord[]
): PublicSellerSummary[] {
  const activeSellers = sellers.filter((s) => s.status === 'ACTIVE');

  // Map active products per seller & lookup productId -> sellerId
  const activeProductsBySeller = new Map<string, ProductRecord[]>();
  const sellerByProductId = new Map<string, string>();
  for (const prod of products) {
    sellerByProductId.set(prod.id, prod.sellerId);
    if (!prod.active) continue;
    const list = activeProductsBySeller.get(prod.sellerId) ?? [];
    list.push(prod);
    activeProductsBySeller.set(prod.sellerId, list);
  }

  // Aggregate real non-cancelled, non-refunded orders & units per seller
  const orderStatsBySeller = new Map<
    string,
    { completedOrders: number; deliveredOrders: number; totalUnitsSold: number }
  >();
  for (const sub of subOrders) {
    if (sub.status === 'CANCELLED' || sub.status === 'REFUNDED') continue;
    const stats = orderStatsBySeller.get(sub.sellerId) ?? {
      completedOrders: 0,
      deliveredOrders: 0,
      totalUnitsSold: 0,
    };
    stats.completedOrders += 1;
    if (sub.status === 'DELIVERED') {
      stats.deliveredOrders += 1;
    }
    for (const item of sub.items || []) {
      stats.totalUnitsSold += Math.max(0, Number(item.quantity) || 0);
    }
    orderStatsBySeller.set(sub.sellerId, stats);
  }

  // Aggregate approved product reviews per seller
  const reviewStatsBySeller = new Map<string, { sum: number; count: number }>();
  for (const rev of reviews) {
    if (rev.status && rev.status !== 'APPROVED') continue;
    const sellerId = sellerByProductId.get(rev.productId);
    if (!sellerId) continue;
    const stats = reviewStatsBySeller.get(sellerId) ?? { sum: 0, count: 0 };
    stats.sum += Number(rev.rating) || 0;
    stats.count += 1;
    reviewStatsBySeller.set(sellerId, stats);
  }

  const summaries: PublicSellerSummary[] = activeSellers.map((seller) => {
    const sellerProducts = activeProductsBySeller.get(seller.id) ?? [];
    const orderStats = orderStatsBySeller.get(seller.id) ?? {
      completedOrders: 0,
      deliveredOrders: 0,
      totalUnitsSold: 0,
    };
    const reviewStats = reviewStatsBySeller.get(seller.id);

    // Derive primary category from seller's real active products
    const categoryFreq = new Map<string, { count: number; en: string; bn: string }>();
    for (const prod of sellerProducts) {
      const slug = prod.categorySlug || 'general';
      const existing = categoryFreq.get(slug);
      if (existing) {
        existing.count += 1;
      } else {
        categoryFreq.set(slug, {
          count: 1,
          en: prod.categoryEn || 'General',
          bn: prod.categoryBn || prod.categoryEn || 'সাধারণ',
        });
      }
    }
    let primaryCategoryEn = 'Marketplace Store';
    let primaryCategoryBn = 'মার্কেটপ্লেস স্টোর';
    let topFreq = 0;
    for (const entry of categoryFreq.values()) {
      if (entry.count > topFreq) {
        topFreq = entry.count;
        primaryCategoryEn = entry.en;
        primaryCategoryBn = entry.bn;
      }
    }

    const avgRating =
      reviewStats && reviewStats.count > 0
        ? Number((reviewStats.sum / reviewStats.count).toFixed(1))
        : null;
    const reviewCount = reviewStats?.count ?? 0;

    // Transparent weighted performance score from real operational metrics
    const performanceScore = Number(
      (
        orderStats.completedOrders * 18 +
        orderStats.deliveredOrders * 10 +
        orderStats.totalUnitsSold * 4 +
        sellerProducts.length * 6 +
        (avgRating ? avgRating * 8 : 0) +
        Math.min(reviewCount, 20) * 1.5 +
        (seller.verified ? 25 : 0)
      ).toFixed(2)
    );

    return {
      id: seller.id,
      slug: seller.slug,
      storeName: seller.storeName,
      storeNameBn: seller.storeNameBn,
      city: seller.city,
      verified: seller.verified,
      logoUrl: seller.logoUrl,
      productCount: sellerProducts.length,
      completedOrders: orderStats.completedOrders,
      totalUnitsSold: orderStats.totalUnitsSold,
      avgRating,
      reviewCount,
      primaryCategoryEn,
      primaryCategoryBn,
      performanceScore,
    };
  });

  return summaries.sort((a, b) => {
    if (b.performanceScore !== a.performanceScore) {
      return b.performanceScore - a.performanceScore;
    }
    if (b.productCount !== a.productCount) {
      return b.productCount - a.productCount;
    }
    return a.storeName.localeCompare(b.storeName);
  });
}

export function extractVendorMonogram(storeName: string): string {
  const words = storeName
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'BM';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

const FALLBACK_PALETTES: Array<Omit<VendorBrandTheme, 'style' | 'monogram'>> = [
  {
    surfaceBg: '#F4F6F8',
    borderColor: '#D8E0E8',
    accentColor: '#1C2E3F',
    inkColor: '#1C2E3F',
  },
  {
    surfaceBg: '#F3F7F4',
    borderColor: '#D4E4DA',
    accentColor: '#1E4D3B',
    inkColor: '#173C2E',
  },
  {
    surfaceBg: '#FBF5F0',
    borderColor: '#EBD9CA',
    accentColor: '#9A4A24',
    inkColor: '#7C3818',
  },
  {
    surfaceBg: '#F8F3F5',
    borderColor: '#E8D6DC',
    accentColor: '#6B2137',
    inkColor: '#56182B',
  },
  {
    surfaceBg: '#F2F6FB',
    borderColor: '#D4E1F2',
    accentColor: '#1D4E89',
    inkColor: '#163D6B',
  },
];

export function resolveVendorBrandTheme(
  slug: string,
  storeName: string,
  primaryCategoryEn?: string
): VendorBrandTheme {
  const monogram = extractVendorMonogram(storeName);
  const key = `${slug} ${storeName} ${primaryCategoryEn || ''}`.toLowerCase();

  if (key.includes('baharimart') || key.includes('official')) {
    return {
      style: 'official',
      surfaceBg: '#F2F5F8',
      borderColor: '#D4DDE6',
      accentColor: '#1C2E3F',
      inkColor: '#1C2E3F',
      monogram,
    };
  }
  if (key.includes('sahitya') || key.includes('press') || key.includes('book')) {
    return {
      style: 'press',
      surfaceBg: '#FAF5F0',
      borderColor: '#E8DACB',
      accentColor: '#8B3A2B',
      inkColor: '#6E2B1F',
      monogram,
    };
  }
  if (key.includes('sylhet') || key.includes('tea') || key.includes('estate')) {
    return {
      style: 'tea',
      surfaceBg: '#F2F7F4',
      borderColor: '#D2E3D9',
      accentColor: '#1F513F',
      inkColor: '#173E30',
      monogram,
    };
  }
  if (key.includes('natural') || key.includes('organic') || key.includes('honey') || key.includes('pantry')) {
    return {
      style: 'botanical',
      surfaceBg: '#FBF7EE',
      borderColor: '#EAE0C8',
      accentColor: '#8A5A19',
      inkColor: '#6D4612',
      monogram,
    };
  }
  if (key.includes('smart') || key.includes('home') || key.includes('tech') || key.includes('electronic')) {
    return {
      style: 'smart',
      surfaceBg: '#F2F6FB',
      borderColor: '#D4E2F3',
      accentColor: '#1A56A6',
      inkColor: '#144382',
      monogram,
    };
  }

  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) {
    hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  }
  const palette = FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
  return {
    style: 'monogram',
    ...palette,
    monogram,
  };
}
