import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  WISHLIST_STORAGE_KEY,
  isWishlistedId,
  parseStoredWishlist,
  toggleWishlistId,
} from '../shared/wishlist';
import { api } from '../lib/api';

const WISHLIST_SESSION_KEY = 'baharimart_wishlist_session_v1';

function getOrCreateWishlistSessionKey(): string {
  if (typeof window === 'undefined') return 'session-ssr';
  try {
    const existing = window.localStorage.getItem(WISHLIST_SESSION_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated = `bm-guest-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    window.localStorage.setItem(WISHLIST_SESSION_KEY, generated);
    return generated;
  } catch {
    return `bm-guest-${Date.now().toString(36)}`;
  }
}

interface WishlistContextValue {
  ids: string[];
  count: number;
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (productId: string) => void;
  clearWishlist: () => void;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    return parseStoredWishlist(window.localStorage.getItem(WISHLIST_STORAGE_KEY));
  });
  const sessionKeyRef = useRef<string>(getOrCreateWishlistSessionKey());

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(ids));
    } catch {
      // Ignore storage quota errors in restricted modes
    }
  }, [ids]);

  const toggleWishlist = useCallback((productId: string) => {
    setIds((prev) => {
      const wasWishlisted = isWishlistedId(prev, productId);
      const next = toggleWishlistId(prev, productId);
      const action: 'add' | 'remove' = wasWishlisted ? 'remove' : 'add';
      void api
        .syncWishlist({
          productId,
          sessionKey: sessionKeyRef.current,
          action,
        })
        .catch(() => {
          // Non-blocking sync: localStorage remains authoritative offline
        });
      return next;
    });
  }, []);

  const clearWishlist = useCallback(() => {
    setIds([]);
  }, []);

  const isWishlisted = useCallback((productId: string) => isWishlistedId(ids, productId), [ids]);

  const value = useMemo<WishlistContextValue>(
    () => ({
      ids,
      count: ids.length,
      isWishlisted,
      toggleWishlist,
      clearWishlist,
    }),
    [ids, isWishlisted, toggleWishlist, clearWishlist]
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext);
  if (!ctx) {
    throw new Error('useWishlist must be used within a WishlistProvider');
  }
  return ctx;
}
