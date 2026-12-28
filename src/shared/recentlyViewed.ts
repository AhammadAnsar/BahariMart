const RECENTLY_VIEWED_STORAGE_KEY = 'baharimart_recently_viewed_v1';
const MAX_RECENTLY_VIEWED = 12;

export function loadRecentlyViewedIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENTLY_VIEWED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      .slice(0, MAX_RECENTLY_VIEWED);
  } catch {
    return [];
  }
}

export function recordRecentlyViewedId(productId: string): string[] {
  const clean = productId.trim();
  if (!clean) return loadRecentlyViewedIds();
  const prev = loadRecentlyViewedIds();
  const next = [clean, ...prev.filter((id) => id !== clean)].slice(0, MAX_RECENTLY_VIEWED);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENTLY_VIEWED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
