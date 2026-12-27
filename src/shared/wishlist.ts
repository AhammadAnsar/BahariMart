import { formatNumber } from './localeFormat';

export const WISHLIST_STORAGE_KEY = 'baharimart_wishlist_v1';

export function normalizeWishlistIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function toggleWishlistId(ids: string[], productId: string): string[] {
  const id = productId.trim();
  if (!id) return ids;
  if (ids.includes(id)) {
    return ids.filter((item) => item !== id);
  }
  return [id, ...ids];
}

export function isWishlistedId(ids: string[], productId: string): boolean {
  return ids.includes(productId);
}

export function parseStoredWishlist(raw: string | null): string[] {
  if (!raw) return [];
  try {
    return normalizeWishlistIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function formatMobileDiscountBadge(
  price: number,
  compareAt: number | undefined,
  lang: 'bn' | 'en'
): string | null {
  if (!compareAt || compareAt <= price || compareAt <= 0) return null;
  const pct = Math.round(((compareAt - price) / compareAt) * 100);
  if (pct <= 0) return null;
  return lang === 'bn' ? `${formatNumber(pct, 'bn')}% ছাড়` : `${formatNumber(pct, 'en')}% OFF`;
}
