import { isVariantUnlimitedStock, type Language, type ProductRecord } from './commerce';
import type { CartLine } from '../types/commerce';

export const CART_STORAGE_KEY = 'baharimart_cart_v1';
export const LANG_STORAGE_KEY = 'baharimart_lang_v1';

export interface StoredCartEntry {
  productId: string;
  variantId: string;
  quantity: number;
}

export function serializeCartEntries(cart: CartLine[]): StoredCartEntry[] {
  const deduped = new Map<string, StoredCartEntry>();
  for (const line of cart) {
    const qty = Math.floor(Number(line.quantity) || 0);
    if (!line.product?.id || !line.variantId || qty <= 0) continue;
    const key = `${line.product.id}::${line.variantId}`;
    const existing = deduped.get(key);
    if (existing) {
      existing.quantity = Math.min(99, existing.quantity + qty);
    } else {
      deduped.set(key, {
        productId: line.product.id,
        variantId: line.variantId,
        quantity: Math.min(99, qty),
      });
    }
  }
  return Array.from(deduped.values());
}

export function parseStoredCartEntries(raw: string | null | undefined): StoredCartEntry[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const result: StoredCartEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const productId = typeof rec.productId === 'string' ? rec.productId.trim() : '';
      const variantId = typeof rec.variantId === 'string' ? rec.variantId.trim() : '';
      const quantity = Math.floor(Number(rec.quantity) || 0);
      if (!productId || !variantId || quantity <= 0) continue;
      result.push({ productId, variantId, quantity: Math.min(99, quantity) });
    }
    return result;
  } catch {
    return [];
  }
}

/**
 * Hydrates persisted cart entries against the live product catalog.
 * Drops inactive/deleted SKUs, refreshes product prices/metadata, and clamps
 * physical SKU quantities to currently available stock.
 */
export interface UnavailableCartEntry {
  productId: string;
  variantId: string;
  quantity: number;
  reason: 'NOT_FOUND' | 'INACTIVE' | 'OUT_OF_STOCK';
}

export function reconcileStoredCartDetailed(
  entries: StoredCartEntry[],
  catalog: ProductRecord[]
): { lines: CartLine[]; unavailableEntries: UnavailableCartEntry[] } {
  if (entries.length === 0) return { lines: [], unavailableEntries: [] };
  const productById = new Map<string, ProductRecord>();
  for (const prod of catalog) {
    productById.set(prod.id, prod);
  }

  const lines: CartLine[] = [];
  const unavailableEntries: UnavailableCartEntry[] = [];

  for (const entry of entries) {
    const product = productById.get(entry.productId);
    if (!product) {
      unavailableEntries.push({ ...entry, reason: 'NOT_FOUND' });
      continue;
    }
    if (product.active === false) {
      unavailableEntries.push({ ...entry, reason: 'INACTIVE' });
      continue;
    }
    const variant = product.variants.find((v) => v.id === entry.variantId);
    if (!variant) {
      unavailableEntries.push({ ...entry, reason: 'NOT_FOUND' });
      continue;
    }

    let qty = Math.max(1, Math.min(99, Math.floor(entry.quantity)));
    if (!isVariantUnlimitedStock(product, variant)) {
      const available = Math.max(0, variant.stock - variant.reservedStock);
      if (available <= 0) {
        unavailableEntries.push({ ...entry, reason: 'OUT_OF_STOCK' });
        continue;
      }
      qty = Math.min(qty, available);
    }

    const existing = lines.find(
      (l) => l.product.id === product.id && l.variantId === variant.id
    );
    if (existing) {
      existing.quantity = isVariantUnlimitedStock(product, variant)
        ? Math.min(99, existing.quantity + qty)
        : Math.min(Math.max(0, variant.stock - variant.reservedStock), existing.quantity + qty);
    } else {
      lines.push({ product, variantId: variant.id, quantity: qty });
    }
  }
  return { lines, unavailableEntries };
}

export function reconcileStoredCartWithCatalog(
  entries: StoredCartEntry[],
  catalog: ProductRecord[]
): CartLine[] {
  if (entries.length === 0 || catalog.length === 0) return [];
  return reconcileStoredCartDetailed(entries, catalog).lines;
}

export function loadStoredCartEntries(): StoredCartEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    return parseStoredCartEntries(window.localStorage.getItem(CART_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveStoredCartEntries(cart: CartLine[]): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = serializeCartEntries(cart);
    if (entries.length === 0) {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

export function loadStoredLanguage(fallback: Language = 'bn'): Language {
  if (typeof window === 'undefined') return fallback;
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'en' || saved === 'bn' ? saved : fallback;
  } catch {
    return fallback;
  }
}

export function saveStoredLanguage(lang: Language): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage restrictions
  }
}
