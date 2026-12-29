import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { ArrowUp, MessageCircle, X } from 'lucide-react';
import { isVariantUnlimitedStock, type Language, type ProductRecord } from './shared/commerce';
import {
  loadStoredCartEntries,
  loadStoredLanguage,
  reconcileStoredCartWithCatalog,
  saveStoredCartEntries,
  saveStoredLanguage,
} from './shared/cartStorage';
import type { PublicCmsPayload } from './shared/cms';
import {
  buildRoutePath,
  extractBookAuthors,
  extractBookPublishers,
  getRouteDocumentTitle,
  parseAppRoute,
  type AppRoute,
} from './shared/router';
import {
  localizeBrandName,
  localizeCtaText,
  localizeDigits,
  localizeLocationText,
} from './shared/localeFormat';
import type { CartLine, OrderRecord, SubOrderRecord } from './types/commerce';
import { api, type PublicStudioPayload } from './lib/api';
import { AppLink } from './components/AppLink';
import { Header } from './components/Header';
import { StorefrontView } from './components/StorefrontView';
import { CompareProvider } from './components/CompareContext';
import { DeliveryLocationProvider } from './components/DeliveryLocationContext';
import { WishlistProvider, useWishlist } from './components/WishlistContext';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { BrandLogo, applyBrandingToDocument } from './components/BrandIdentity';

// E01 / E04: Route-level code splitting keeps storefront entry lean (<200 KB gzip)
// and isolates heavy admin/seller/checkout/geo modules and admin assets.
const ArchivePageView = lazy(() =>
  import('./components/ArchivePageView').then((m) => ({ default: m.ArchivePageView }))
);
const ProductPageView = lazy(() =>
  import('./components/ProductPageView').then((m) => ({ default: m.ProductPageView }))
);
const BlogArchiveView = lazy(() =>
  import('./components/CmsPublicViews').then((m) => ({ default: m.BlogArchiveView }))
);
const DynamicPageView = lazy(() =>
  import('./components/CmsPublicViews').then((m) => ({ default: m.DynamicPageView }))
);
const OffersPublicView = lazy(() =>
  import('./components/CmsPublicViews').then((m) => ({ default: m.OffersPublicView }))
);
const PostDetailView = lazy(() =>
  import('./components/CmsPublicViews').then((m) => ({ default: m.PostDetailView }))
);
const CartCheckoutDrawer = lazy(() =>
  import('./components/CartCheckoutDrawer').then((m) => ({ default: m.CartCheckoutDrawer }))
);
const CheckoutPageView = lazy(() =>
  import('./components/CheckoutPageView').then((m) => ({ default: m.CheckoutPageView }))
);
const TrackOrderView = lazy(() =>
  import('./components/TrackOrderView').then((m) => ({ default: m.TrackOrderView }))
);
const CustomerDashboardView = lazy(() =>
  import('./components/CustomerDashboardView').then((m) => ({ default: m.CustomerDashboardView }))
);
const SellerWorkspace = lazy(() =>
  import('./components/SellerWorkspace').then((m) => ({ default: m.SellerWorkspace }))
);
const AdminWorkspace = lazy(() =>
  import('./components/AdminWorkspace').then((m) => ({ default: m.AdminWorkspace }))
);
const WishlistDrawer = lazy(() =>
  import('./components/WishlistDrawer').then((m) => ({ default: m.WishlistDrawer }))
);

function RouteLoadingFallback({ lang }: { lang: Language }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[45vh] flex items-center justify-center px-4 py-16 text-xs text-zinc-500"
    >
      {lang === 'bn' ? 'লোড হচ্ছে...' : 'Loading...'}
    </div>
  );
}

const EMPTY_CMS: PublicCmsPayload = {
  tags: [],
  topics: [],
  events: [],
  offers: [],
  posts: [],
  pages: [],
};

export default function App() {
  return (
    <DeliveryLocationProvider>
      <WishlistProvider>
        <AppShell />
      </WishlistProvider>
    </DeliveryLocationProvider>
  );
}

function AppShell() {
  const { count: wishlistCount } = useWishlist();
  const [lang, setLangState] = useState<Language>(() => loadStoredLanguage('bn'));
  const setLang = useCallback((next: Language) => {
    setLangState(next);
    saveStoredLanguage(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [categoryDrawerOpen, setCategoryDrawerOpen] = useState(false);
  const [route, setRoute] = useState<AppRoute>(() =>
    parseAppRoute(window.location.pathname, window.location.search)
  );

  const [allProducts, setAllProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<
    Array<{ id?: string; slug: string; nameEn: string; nameBn: string; count: number; parentId?: string | null }>
  >([]);
  const [sellers, setSellers] = useState<
    import('./shared/vendorPerformance').PublicSellerSummary[]
  >([]);
  const [cms, setCms] = useState<PublicCmsPayload>(EMPTY_CMS);
  const [publicStudio, setPublicStudio] = useState<PublicStudioPayload | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [newsletterMsg, setNewsletterMsg] = useState<string | null>(null);
  const [newsletterErr, setNewsletterErr] = useState<string | null>(null);

  const [homeSortMode, setHomeSortMode] = useState<'featured' | 'price_asc' | 'price_desc'>(
    'featured'
  );
  const [homeInStockOnly, setHomeInStockOnly] = useState(false);

  const [cart, setCart] = useState<CartLine[]>([]);
  const cartHydratedRef = useRef(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [recentlyAddedKey, setRecentlyAddedKey] = useState<string | null>(null);
  const [claimedPromo, setClaimedPromo] = useState<{ code: string; seq: number } | null>(null);
  const [dismissedOverlays, setDismissedOverlays] = useState<string[]>([]);

  const navigate = useCallback((nextRoute: AppRoute, options?: { replace?: boolean }) => {
    const nextPath = buildRoutePath(nextRoute);
    const currentPath = `${window.location.pathname}${window.location.search}`;
    if (nextPath !== currentPath) {
      if (options?.replace) {
        window.history.replaceState(null, '', nextPath);
      } else {
        window.history.pushState(null, '', nextPath);
      }
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  // Listen to browser Back / Forward buttons
  useEffect(() => {
    const onPopState = () => {
      setRoute(parseAppRoute(window.location.pathname, window.location.search));
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshStudio = useCallback(async () => {
    try {
      const studioRes = await api.getPublicStudio();
      setPublicStudio(studioRes);
    } catch {
      // keep previous studio state
    }
  }, []);

  const fetchCatalog = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoadingCatalog(true);
    }
    setCatalogError(null);
    try {
      const [allRes, catRes, sellerRes, cmsRes, studioRes] = await Promise.all([
        api.getProducts({ sort: 'featured', limit: 120 }),
        api.getCategories(),
        api.getPublicSellers(),
        api.getPublicCms(),
        api.getPublicStudio().catch(() => null),
      ]);
      let mergedCatalog = allRes.items;
      const loadedIds = new Set(mergedCatalog.map((p) => p.id));

      // D01/E02: Hydrate cart SKUs beyond initial catalog page on BOTH initial load and silent refreshes
      const storedEntries = loadStoredCartEntries();
      const missingIds = Array.from(
        new Set(
          storedEntries
            .map((e) => e.productId)
            .filter((id) => Boolean(id) && !loadedIds.has(id))
        )
      );
      if (missingIds.length > 0) {
        try {
          const extraRes = await api.getProductsByIds(missingIds);
          if (extraRes.items.length > 0) {
            mergedCatalog = [...mergedCatalog, ...extraRes.items];
            extraRes.items.forEach((p) => loadedIds.add(p.id));
          }
        } catch {
          // Keep existing product references if extra hydration temporarily fails
        }
      }

      if (!cartHydratedRef.current) {
        if (storedEntries.length > 0) {
          setCart(reconcileStoredCartWithCatalog(storedEntries, mergedCatalog));
        }
        cartHydratedRef.current = true;
      } else {
        setCart((prev) => {
          const mergedMap = new Map(mergedCatalog.map((p) => [p.id, p]));
          const preservedCatalog = [
            ...mergedCatalog,
            ...prev.map((l) => l.product).filter((p) => !mergedMap.has(p.id)),
          ];
          return reconcileStoredCartWithCatalog(
            prev.map((l) => ({
              productId: l.product.id,
              variantId: l.variantId,
              quantity: l.quantity,
            })),
            preservedCatalog
          );
        });
      }
      setAllProducts(mergedCatalog);
      setCategories(catRes.categories);
      setSellers(sellerRes.sellers);
      setCms(cmsRes);
      if (studioRes) setPublicStudio(studioRes);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to load catalog');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  // D01: Hydrate PDP product directly by slug when navigating to an SKU outside the first catalog page
  useEffect(() => {
    if (route.kind !== 'product' || !route.slug) return;
    if (allProducts.some((p) => p.slug === route.slug || p.id === route.slug)) return;
    let cancelled = false;
    void api
      .getProductBySlug(route.slug)
      .then((res) => {
        if (cancelled || !res.product) return;
        setAllProducts((prev) =>
          prev.some((p) => p.id === res.product.id) ? prev : [...prev, res.product]
        );
      })
      .catch(() => {
        // ProductPageView renders its 404 state when slug does not exist
      });
    return () => {
      cancelled = true;
    };
  }, [route, allProducts]);

  useEffect(() => {
    if (!cartHydratedRef.current) return;
    saveStoredCartEntries(cart);
  }, [cart]);

  // Inject sanitized Custom CSS, Search Console meta tags, canonical link, branding theme, and JSON-LD Schema
  useEffect(() => {
    if (publicStudio?.branding) {
      applyBrandingToDocument(publicStudio.branding);
    }
    const css = publicStudio?.customCss || '';
    let styleEl = document.getElementById('baharimart-custom-css') as HTMLStyleElement | null;
    if (css) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'baharimart-custom-css';
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = css;
    } else if (styleEl) {
      styleEl.remove();
    }

    const upsertMeta = (name: string, content: string) => {
      const existing = document.querySelector(`meta[name="${name}"]`);
      if (!content) {
        if (existing) existing.remove();
        return;
      }
      const el = existing || document.createElement('meta');
      el.setAttribute('name', name);
      el.setAttribute('content', content);
      if (!existing) document.head.appendChild(el);
    };
    upsertMeta('google-site-verification', publicStudio?.seo?.googleSiteVerification || '');
    upsertMeta('msvalidate.01', publicStudio?.seo?.bingSiteVerification || '');

    const activeProduct =
      route.kind === 'product'
        ? allProducts.find((p) => p.slug === route.slug || p.id === route.slug)
        : null;
    const metaDesc = activeProduct
      ? (lang === 'bn' ? activeProduct.subtitleBn : activeProduct.subtitleEn) ||
        (lang === 'bn' ? activeProduct.descriptionBn : activeProduct.descriptionEn).slice(0, 155)
      : lang === 'bn'
        ? publicStudio?.seo?.defaultMetaDescBn || ''
        : publicStudio?.seo?.defaultMetaDescEn || '';
    if (metaDesc) {
      upsertMeta('description', metaDesc);
    }

    const baseUrl = (publicStudio?.seo?.canonicalBaseUrl || window.location.origin).replace(/\/+$/, '');
    const canonicalHref = `${baseUrl}${buildRoutePath(route)}`;
    let canonicalEl = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalHref);

    // Structured Data JSON-LD (safe textContent serialization, never raw HTML injection)
    const graph: Array<Record<string, unknown>> = [];
    if (publicStudio?.seo?.enableJsonLdOrganization !== false) {
      graph.push({
        '@type': 'Organization',
        name: publicStudio?.general?.storeName || 'BahariMart',
        url: baseUrl,
        telephone: publicStudio?.general?.supportPhone || undefined,
        email: publicStudio?.general?.supportEmail || undefined,
      });
    }
    if (activeProduct && publicStudio?.seo?.enableJsonLdProduct !== false) {
      const firstVariant = activeProduct.variants[0];
      graph.push({
        '@type': 'Product',
        name: lang === 'bn' ? activeProduct.titleBn : activeProduct.titleEn,
        description: lang === 'bn' ? activeProduct.descriptionBn : activeProduct.descriptionEn,
        sku: firstVariant?.sku || activeProduct.id,
        image: activeProduct.imageUrl || undefined,
        offers: firstVariant
          ? {
              '@type': 'Offer',
              priceCurrency: 'BDT',
              price: firstVariant.priceBdt,
              availability:
                isVariantUnlimitedStock(activeProduct, firstVariant) ||
                firstVariant.stock - firstVariant.reservedStock > 0
                  ? 'https://schema.org/InStock'
                  : 'https://schema.org/OutOfStock',
              url: canonicalHref,
            }
          : undefined,
      });
    }

    let ldEl = document.getElementById('baharimart-jsonld') as HTMLScriptElement | null;
    if (graph.length > 0 && route.kind !== 'admin') {
      if (!ldEl) {
        ldEl = document.createElement('script');
        ldEl.id = 'baharimart-jsonld';
        ldEl.type = 'application/ld+json';
        document.head.appendChild(ldEl);
      }
      ldEl.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
    } else if (ldEl) {
      ldEl.remove();
    }
  }, [publicStudio, route, allProducts, lang]);

  // Record anonymous storefront telemetry
  const routeKey = buildRoutePath(route);
  useEffect(() => {
    if (route.kind === 'admin') return;
    void api.trackTelemetry('page_view');
    if (route.kind === 'product') {
      void api.trackTelemetry('product_view');
    } else if (route.kind === 'checkout') {
      void api.trackTelemetry('checkout_start');
    }
  }, [route.kind, routeKey]);

  // Dynamic document title synced to active URL route
  useEffect(() => {
    const categoryName =
      route.kind === 'category'
        ? categories.find((c) => c.slug === route.slug)?.[lang === 'bn' ? 'nameBn' : 'nameEn']
        : undefined;
    const productTitle =
      route.kind === 'product'
        ? allProducts.find((p) => p.slug === route.slug)?.[lang === 'bn' ? 'titleBn' : 'titleEn']
        : undefined;
    const vendorName =
      route.kind === 'vendor'
        ? sellers.find((s) => s.slug === route.slug)?.[
            lang === 'bn' ? 'storeNameBn' : 'storeName'
          ]
        : undefined;
    const authorName =
      route.kind === 'author'
        ? extractBookAuthors(allProducts).find((a) => a.slug === route.slug)?.[
            lang === 'bn' ? 'nameBn' : 'nameEn'
          ]
        : undefined;
    const publisherName =
      route.kind === 'publisher'
        ? extractBookPublishers(allProducts).find((p) => p.slug === route.slug)?.[
            lang === 'bn' ? 'nameBn' : 'nameEn'
          ]
        : undefined;
    const tagLabel =
      route.kind === 'tag'
        ? cms.tags.find((t) => t.slug === route.slug)?.[lang === 'bn' ? 'nameBn' : 'nameEn']
        : undefined;
    const topicTitle =
      route.kind === 'topic'
        ? cms.topics.find((t) => t.slug === route.slug)?.[lang === 'bn' ? 'titleBn' : 'titleEn']
        : undefined;
    const eventTitle =
      route.kind === 'event'
        ? cms.events.find((e) => e.slug === route.slug)?.[lang === 'bn' ? 'titleBn' : 'titleEn']
        : undefined;
    const postTitle =
      route.kind === 'post'
        ? cms.posts.find((p) => p.slug === route.slug)?.[lang === 'bn' ? 'titleBn' : 'titleEn']
        : undefined;
    const pageTitle =
      route.kind === 'page'
        ? cms.pages.find((p) => p.slug === route.slug)?.[lang === 'bn' ? 'titleBn' : 'titleEn']
        : undefined;

    document.title = getRouteDocumentTitle(route, lang, {
      categoryName,
      productTitle,
      vendorName,
      authorName,
      publisherName,
      tagLabel,
      topicTitle,
      eventTitle,
      postTitle,
      pageTitle,
    });
  }, [route, lang, categories, allProducts, sellers, cms]);

  const homeProducts = useMemo(() => {
    let list = [...allProducts];
    if (homeInStockOnly) {
      list = list.filter((p) =>
        p.variants.some((v) => isVariantUnlimitedStock(p, v) || v.stock - v.reservedStock > 0)
      );
    }
    if (homeSortMode === 'price_asc') {
      list.sort((a, b) => (a.variants[0]?.priceBdt ?? 0) - (b.variants[0]?.priceBdt ?? 0));
    } else if (homeSortMode === 'price_desc') {
      list.sort((a, b) => (b.variants[0]?.priceBdt ?? 0) - (a.variants[0]?.priceBdt ?? 0));
    } else {
      list.sort((a, b) => a.featuredRank - b.featuredRank);
    }
    return list;
  }, [allProducts, homeInStockOnly, homeSortMode]);

  const addToCart = (product: ProductRecord, variantId: string, quantity = 1) => {
    void api.trackTelemetry('add_to_cart');
    setCart((prev) => {
      const idx = prev.findIndex(
        (line) => line.product.id === product.id && line.variantId === variantId
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + quantity };
        return next;
      }
      return [...prev, { product, variantId, quantity }];
    });
    const key = `${product.id}:${variantId}`;
    setRecentlyAddedKey(key);
    window.setTimeout(() => {
      setRecentlyAddedKey((cur) => (cur === key ? null : cur));
    }, 1400);
  };

  const handleBuyNow = (product: ProductRecord, variantId: string, quantity = 1) => {
    addToCart(product, variantId, quantity);
    void api.trackTelemetry('checkout_start');
    setCartOpen(true);
  };

  const updateCartQty = (productId: string, variantId: string, nextQty: number) => {
    if (nextQty <= 0) {
      removeCartItem(productId, variantId);
      return;
    }
    setCart((prev) =>
      prev.map((line) =>
        line.product.id === productId && line.variantId === variantId
          ? { ...line, quantity: nextQty }
          : line
      )
    );
  };

  const removeCartItem = (productId: string, variantId: string) => {
    setCart((prev) =>
      prev.filter((line) => !(line.product.id === productId && line.variantId === variantId))
    );
  };

  const totalBagCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleOrderSuccess = (_order: OrderRecord, _subOrders: SubOrderRecord[]) => {
    void fetchCatalog({ silent: true });
  };

  const handleProceedToCheckout = () => {
    setCartOpen(false);
    navigate({ kind: 'checkout' });
  };

  const handleClaimPromoCode = useCallback((code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return;
    setClaimedPromo((prev) => ({ code: normalized, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setNewsletterBusy(true);
    setNewsletterErr(null);
    setNewsletterMsg(null);
    try {
      await api.subscribeNewsletter(newsletterEmail.trim(), undefined, 'storefront-footer');
      setNewsletterMsg(
        lang === 'bn' ? 'সফলভাবে সাবস্ক্রাইব সম্পন্ন হয়েছে।' : 'Subscribed to store updates.'
      );
      setNewsletterEmail('');
    } catch (err) {
      setNewsletterErr(err instanceof Error ? err.message : 'Unable to subscribe');
    } finally {
      setNewsletterBusy(false);
    }
  };

  const cartSubtotalBdt = useMemo(
    () =>
      cart.reduce((sum, line) => {
        const variant =
          line.product.variants.find((v) => v.id === line.variantId) || line.product.variants[0];
        return sum + (variant?.priceBdt ?? 0) * line.quantity;
      }, 0),
    [cart]
  );

  const hasActiveOffers = useMemo(() => {
    const now = Date.now();
    return cms.offers.some(
      (o) =>
        o.active &&
        (!o.startsAt || new Date(o.startsAt).getTime() <= now) &&
        (!o.endsAt || new Date(o.endsAt).getTime() > now)
    );
  }, [cms.offers]);

  if (route.kind === 'admin') {
    return (
      <Suspense fallback={<RouteLoadingFallback lang={lang} />}>
        <AdminWorkspace
          activeTab={route.tab}
          onCatalogMutated={() => void fetchCatalog()}
          onStudioPublished={() => void refreshStudio()}
          onNavigate={navigate}
        />
      </Suspense>
    );
  }

  if (publicStudio?.maintenance?.enabled) {
    return (
      <main className="min-h-screen bg-[#F5F4F0] text-[#18181B] flex items-center justify-center px-4 py-12">
        <div className="max-w-lg w-full bg-white border border-zinc-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <p className="text-xs font-mono-tabular uppercase tracking-wider text-amber-700">
            {lang === 'bn' ? 'রক্ষণাবেক্ষণ চলছে' : 'Scheduled Maintenance'}
          </p>
          <h1 className="font-editorial text-2xl font-bold text-zinc-900">
            {lang === 'bn'
              ? publicStudio.maintenance.titleBn
              : publicStudio.maintenance.titleEn}
          </h1>
          <p className="text-sm text-zinc-600 leading-relaxed">
            {lang === 'bn'
              ? publicStudio.maintenance.messageBn
              : publicStudio.maintenance.messageEn}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {publicStudio.marketing.whatsappBusinessNumber && (
              <span className="text-xs font-mono-tabular text-zinc-700 px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-lg">
                {lang === 'bn' ? 'সহায়তা:' : 'Support:'}{' '}
                {localizeDigits(publicStudio.marketing.whatsappBusinessNumber, lang)}
              </span>
            )}
            <AppLink
              to={{ kind: 'admin', tab: 'dashboard' }}
              onNavigate={navigate}
              className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition-colors"
            >
              {lang === 'bn' ? 'অ্যাডমিন কনসোল' : 'Admin Console'}
            </AppLink>
          </div>
        </div>
      </main>
    );
  }

  const isArchiveRoute =
    route.kind === 'shop' ||
    route.kind === 'product-type' ||
    route.kind === 'author' ||
    route.kind === 'publisher' ||
    route.kind === 'category' ||
    route.kind === 'tag' ||
    route.kind === 'topic' ||
    route.kind === 'event' ||
    route.kind === 'vendor' ||
    route.kind === 'search';

  const trackLookup =
    route.kind === 'track' && route.orderNumber && route.phone
      ? { orderNumber: route.orderNumber, phone: route.phone }
      : null;

  const studioStyleVars = publicStudio?.studio?.colors
    ? ({
        '--studio-primary': publicStudio.studio.colors.primary,
        '--studio-accent': publicStudio.studio.colors.accent,
        '--studio-bg': publicStudio.studio.colors.background,
        '--studio-surface': publicStudio.studio.colors.surface,
        '--studio-ink': publicStudio.studio.colors.ink,
      } as CSSProperties)
    : undefined;

  return (
    <CompareProvider lang={lang} onAddToCart={(prod, varId) => addToCart(prod, varId, 1)}>
      <div
        style={studioStyleVars}
        className="min-h-screen flex flex-col bg-[#FAFAF8] text-[#18181B]"
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:rounded-md focus:bg-[#14532D] focus:text-white focus:text-xs focus:font-semibold"
        >
          {lang === 'bn' ? 'মূল বিষয়বস্তুতে যান' : 'Skip to main content'}
        </a>
        <OfflineIndicator lang={lang} />
        <Header
          route={route}
          onNavigate={navigate}
          cartCount={totalBagCount}
          wishlistCount={wishlistCount}
          onOpenCart={() => {
            if (cart.length > 0) void api.trackTelemetry('checkout_start');
            setCartOpen(true);
          }}
          onOpenWishlist={() => {
            setCartOpen(false);
            setWishlistOpen(true);
          }}
          lang={lang}
          onToggleLang={setLang}
          publicStudio={publicStudio}
          allProducts={allProducts}
          categories={categories}
          hasActiveOffers={hasActiveOffers}
          categoryDrawerOpen={categoryDrawerOpen}
          onCategoryDrawerOpenChange={setCategoryDrawerOpen}
        />

      <div id="main-content" className="flex-1">
        {route.kind === 'home' && (
          <StorefrontView
            lang={lang}
            onToggleLang={setLang}
            products={homeProducts}
            allProductsForShelf={allProducts}
            categories={categories}
            sellers={sellers}
            cms={cms}
            loading={loadingCatalog}
            error={catalogError}
            sortMode={homeSortMode}
            onSortChange={setHomeSortMode}
            inStockOnly={homeInStockOnly}
            onInStockChange={setHomeInStockOnly}
            onNavigate={navigate}
            onAddToCart={(prod, varId) => addToCart(prod, varId, 1)}
            onBuyNow={(prod, varId) => handleBuyNow(prod, varId, 1)}
            recentlyAddedKey={recentlyAddedKey}
            publicStudio={publicStudio}
            onApplyPromoCode={handleClaimPromoCode}
          />
        )}

        <Suspense fallback={<RouteLoadingFallback lang={lang} />}>
          {isArchiveRoute && (
            <ArchivePageView
              route={route}
              lang={lang}
              onToggleLang={setLang}
              allProducts={allProducts}
              categories={categories}
              sellers={sellers}
              cms={cms}
              loading={loadingCatalog}
              recentlyAddedKey={recentlyAddedKey}
              onNavigate={navigate}
              onAddToCart={(prod, varId) => addToCart(prod, varId, 1)}
              onBuyNow={(prod, varId) => handleBuyNow(prod, varId, 1)}
            />
          )}

          {route.kind === 'product' && (
            <ProductPageView
              slug={route.slug}
              lang={lang}
              onToggleLang={setLang}
              allProducts={allProducts}
              categories={categories}
              sellers={sellers}
              offers={cms.offers}
              loading={loadingCatalog}
              recentlyAddedKey={recentlyAddedKey}
              cartCount={totalBagCount}
              onOpenCart={() => setCartOpen(true)}
              onNavigate={navigate}
              onAddToCart={addToCart}
              onBuyNow={handleBuyNow}
              onOrderSuccess={handleOrderSuccess}
              publicStudio={publicStudio}
            />
          )}

          {route.kind === 'blog' && (
            <BlogArchiveView
              lang={lang}
              onToggleLang={setLang}
              categories={categories}
              cms={cms}
              onNavigate={navigate}
            />
          )}

          {route.kind === 'post' && (
            <PostDetailView
              slug={route.slug}
              lang={lang}
              onToggleLang={setLang}
              categories={categories}
              cms={cms}
              allProducts={allProducts}
              sellers={sellers}
              recentlyAddedKey={recentlyAddedKey}
              onNavigate={navigate}
              onAddToCart={(prod, varId) => addToCart(prod, varId, 1)}
              onBuyNow={(prod, varId) => handleBuyNow(prod, varId, 1)}
            />
          )}

          {route.kind === 'page' && (
            <DynamicPageView
              slug={route.slug}
              lang={lang}
              onToggleLang={setLang}
              categories={categories}
              cms={cms}
              onNavigate={navigate}
              publicStudio={publicStudio}
            />
          )}

          {route.kind === 'offers' && (
            <OffersPublicView
              lang={lang}
              onToggleLang={setLang}
              categories={categories}
              cms={cms}
              onNavigate={navigate}
              onApplyPromoCode={handleClaimPromoCode}
            />
          )}

          {route.kind === 'checkout' && (
            <CheckoutPageView
              lang={lang}
              cart={cart}
              offers={cms.offers}
              onOpenCart={() => setCartOpen(true)}
              onClearCart={() => setCart([])}
              onOrderSuccess={handleOrderSuccess}
              onNavigate={navigate}
              publicStudio={publicStudio}
              preferredPromo={claimedPromo}
            />
          )}

          {route.kind === 'track' && (
            <TrackOrderView lang={lang} initialLookup={trackLookup} />
          )}

          {route.kind === 'account' && (
            <CustomerDashboardView
              lang={lang}
              initialTab={route.tab}
              initialPhone={route.phone}
              allProducts={allProducts}
              onAddToCart={(prod, varId) => addToCart(prod, varId, 1)}
              onOpenCart={() => setCartOpen(true)}
              onApplyPromoCode={handleClaimPromoCode}
              onNavigate={navigate}
            />
          )}

          {route.kind === 'seller' && (
            <SellerWorkspace onCatalogMutated={() => void fetchCatalog()} />
          )}
        </Suspense>
      </div>

      {/* Minimal 4-Column Footer */}
      <footer className="border-t border-zinc-200/80 bg-white text-zinc-500 pb-20 md:pb-0">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
          <div className="col-span-2 lg:col-span-1 space-y-3">
            <AppLink
              to={{ kind: 'home' }}
              onNavigate={navigate}
              className="inline-block"
            >
              <BrandLogo branding={publicStudio?.branding} lang={lang} variant="light" size="md" />
            </AppLink>
            <p className="text-zinc-500 leading-relaxed max-w-xs">
              {publicStudio?.branding
                ? lang === 'bn'
                  ? publicStudio.branding.taglineBn || publicStudio.branding.taglineEn
                  : publicStudio.branding.taglineEn
                : publicStudio?.studio?.footer
                  ? lang === 'bn'
                    ? publicStudio.studio.footer.brandBlurbBn
                    : publicStudio.studio.footer.brandBlurbEn
                  : lang === 'bn'
                    ? 'বই, ডিজিটাল ডাউনলোড ও খাঁটি দেশীয় পণ্যের আধুনিক শপ।'
                    : 'Books, digital downloads, and authentic Bangladeshi goods.'}
            </p>
            <p className="text-zinc-400">
              {localizeLocationText(
                (lang === 'bn'
                  ? publicStudio?.branding?.businessAddressBn || publicStudio?.branding?.businessAddressEn
                  : publicStudio?.branding?.businessAddressEn) ||
                  publicStudio?.general?.businessAddress ||
                  'Dhaka, Bangladesh',
                lang
              )}
              {(publicStudio?.branding?.supportPhone || publicStudio?.studio?.footer?.supportPhone)
                ? ` · ${localizeDigits(
                    publicStudio?.branding?.supportPhone || publicStudio?.studio?.footer?.supportPhone || '',
                    lang
                  )}`
                : ''}
            </p>
            {publicStudio?.studio?.footer?.showNewsletter !== false && (
              <form onSubmit={handleNewsletterSubmit} className="pt-1 space-y-1.5 max-w-xs">
                <p className="text-[11px] font-medium text-zinc-700">
                  {publicStudio?.studio?.footer
                    ? lang === 'bn'
                      ? publicStudio.studio.footer.newsletterTitleBn
                      : publicStudio.studio.footer.newsletterTitleEn
                    : lang === 'bn'
                      ? 'নতুন অফার ও আপডেট পান'
                      : 'Get store updates & promo codes'}
                </p>
                <div className="flex gap-1.5">
                  <label htmlFor="footer-newsletter-email" className="sr-only">
                    {lang === 'bn' ? 'ইমেইল ঠিকানা' : 'Email address'}
                  </label>
                  <input
                    id="footer-newsletter-email"
                    type="email"
                    required
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder={lang === 'bn' ? 'আপনার ইমেইল লিখুন' : 'you@example.com'}
                    className="flex-1 h-8 px-2.5 rounded-lg border border-[#E5E4DF] focus:border-[#14532D] text-xs text-[#18181B] placeholder:text-[#71717A] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={newsletterBusy}
                    className="h-8 px-3 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {newsletterBusy ? '...' : lang === 'bn' ? 'সাবস্ক্রাইব' : 'Subscribe'}
                  </button>
                </div>
                {newsletterMsg && <p className="text-[11px] text-[#15803D]">{newsletterMsg}</p>}
                {newsletterErr && <p className="text-[11px] text-red-600">{newsletterErr}</p>}
              </form>
            )}
            <div className="pt-1">
              <PWAInstallButton lang={lang} />
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-zinc-900">
              {lang === 'bn' ? 'শপ' : 'Shop'}
            </h3>
            <ul className="space-y-2">
              <li>
                <AppLink
                  to={{ kind: 'product-type', productType: 'book' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors"
                >
                  {lang === 'bn' ? 'বই ও ই-বুক' : 'Books & E-Books'}
                </AppLink>
              </li>
              <li>
                <AppLink
                  to={{ kind: 'product-type', productType: 'digital' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors"
                >
                  {lang === 'bn' ? 'ডিজিটাল প্রোডাক্ট' : 'Digital Products'}
                </AppLink>
              </li>
              <li>
                <AppLink
                  to={{ kind: 'product-type', productType: 'physical' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors"
                >
                  {lang === 'bn' ? 'ফিজিক্যাল পণ্য' : 'Physical Goods'}
                </AppLink>
              </li>
              <li>
                <AppLink
                  to={{ kind: 'offers' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors"
                >
                  {lang === 'bn' ? 'অফার ও কুপন' : 'Offers & Promos'}
                </AppLink>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-zinc-900">
              {lang === 'bn' ? 'আবিষ্কার' : 'Discover'}
            </h3>
            <ul className="space-y-2">
              <li>
                <AppLink
                  to={{ kind: 'blog' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors"
                >
                  {lang === 'bn' ? 'ব্লগ ও গাইড' : 'Journal & Guides'}
                </AppLink>
              </li>
              {cms.topics.slice(0, 2).map((topic) => (
                <li key={topic.id}>
                  <AppLink
                    to={{ kind: 'topic', slug: topic.slug }}
                    onNavigate={navigate}
                    className="hover:text-zinc-900 transition-colors"
                  >
                    {lang === 'bn' ? topic.titleBn : topic.titleEn}
                  </AppLink>
                </li>
              ))}
              {cms.events.slice(0, 1).map((ev) => (
                <li key={ev.id}>
                  <AppLink
                    to={{ kind: 'event', slug: ev.slug }}
                    onNavigate={navigate}
                    className="hover:text-zinc-900 transition-colors"
                  >
                    {lang === 'bn' ? ev.titleBn : ev.titleEn}
                  </AppLink>
                </li>
              ))}
              {cms.pages
                .filter((p) => p.showInFooter)
                .slice(0, 2)
                .map((pg) => (
                  <li key={pg.id}>
                    <AppLink
                      to={{ kind: 'page', slug: pg.slug }}
                      onNavigate={navigate}
                      className="hover:text-zinc-900 transition-colors"
                    >
                      {lang === 'bn' ? pg.titleBn : pg.titleEn}
                    </AppLink>
                  </li>
                ))}
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-zinc-900">
              {lang === 'bn' ? 'সহায়তা ও পার্টনার' : 'Support & Partners'}
            </h3>
            <ul className="space-y-2">
              <li>
                <AppLink
                  to={{ kind: 'account' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors font-medium text-zinc-700"
                >
                  {lang === 'bn' ? 'কাস্টমার ড্যাশবোর্ড' : 'Customer Dashboard'}
                </AppLink>
              </li>
              <li>
                <AppLink
                  to={{ kind: 'track' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors"
                >
                  {lang === 'bn' ? 'অর্ডার ট্র্যাক করুন' : 'Track Order'}
                </AppLink>
              </li>
              <li>
                <AppLink
                  to={{ kind: 'checkout' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors"
                >
                  {lang === 'bn' ? 'চেকআউট' : 'Checkout'}
                </AppLink>
              </li>
              <li>
                <AppLink
                  to={{ kind: 'seller' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors"
                >
                  {lang === 'bn' ? 'সেলার সেন্টার' : 'Seller Center'}
                </AppLink>
              </li>
              <li>
                <AppLink
                  to={{ kind: 'admin', tab: 'dashboard' }}
                  onNavigate={navigate}
                  className="hover:text-zinc-900 transition-colors"
                >
                  {lang === 'bn' ? 'অ্যাডমিন কনসোল' : 'Admin Console'}
                </AppLink>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[#E5E4DF] bg-[#FAFAF8]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-[#52525B]">
            <span>
              {(() => {
                const rawCopy =
                  publicStudio?.customFooterNote ||
                  publicStudio?.studio?.footer?.copyrightText ||
                  '';
                if (lang === 'bn') {
                  if (!rawCopy || rawCopy.toLowerCase().includes('baharimart')) {
                    return `© ${localizeDigits('2026', 'bn')} বাহারি-মার্ট · সর্বস্বত্ব সংরক্ষিত`;
                  }
                  return localizeDigits(rawCopy, 'bn');
                }
                return rawCopy ? localizeDigits(rawCopy, 'en') : '© 2026 BahariMart';
              })()}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#52525B] mr-1">
                {lang === 'bn' ? 'পেমেন্ট:' : 'Pay With:'}
              </span>
              {[
                { label: lang === 'bn' ? 'ক্যাশ অন ডেলিভারি' : 'COD', cls: 'bg-[#14532D] text-white' },
                { label: 'bKash', cls: 'bg-[#E2136E] text-white' },
                { label: 'Nagad', cls: 'bg-[#B45309] text-white' },
                { label: 'SSLCommerz', cls: 'bg-[#1E3A8A] text-white' },
              ].map((badge) => (
                <span
                  key={badge.label}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wide ${badge.cls}`}
                >
                  {badge.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </footer>

      {cartOpen && (
        <Suspense fallback={null}>
          <CartCheckoutDrawer
            open={cartOpen}
            onClose={() => setCartOpen(false)}
            lang={lang}
            cart={cart}
            offers={cms.offers}
            onUpdateQty={updateCartQty}
            onRemoveItem={removeCartItem}
            onClearCart={() => setCart([])}
            onOrderSuccess={handleOrderSuccess}
            onNavigate={navigate}
            onOpenFullCheckout={handleProceedToCheckout}
            publicStudio={publicStudio}
            preferredPromo={claimedPromo}
          />
        </Suspense>
      )}

      {wishlistOpen && (
        <Suspense fallback={null}>
          <WishlistDrawer
            open={wishlistOpen}
            onClose={() => setWishlistOpen(false)}
            lang={lang}
            products={allProducts}
            onNavigate={navigate}
            onAddToCart={(prod, varId) => addToCart(prod, varId, 1)}
            onBuyNow={(prod, varId) => handleBuyNow(prod, varId, 1)}
          />
        </Suspense>
      )}

      <MobileBottomNav
        route={route}
        lang={lang}
        cartCount={totalBagCount}
        wishlistCount={wishlistCount}
        wishlistOpen={wishlistOpen}
        cartOpen={cartOpen}
        categoriesOpen={categoryDrawerOpen}
        onNavigate={(next) => {
          setWishlistOpen(false);
          setCategoryDrawerOpen(false);
          navigate(next);
        }}
        onOpenCategories={() => {
          setWishlistOpen(false);
          setCartOpen(false);
          setCategoryDrawerOpen(true);
        }}
        onOpenWishlist={() => {
          setCartOpen(false);
          setCategoryDrawerOpen(false);
          setWishlistOpen(true);
        }}
        onOpenCart={() => {
          setWishlistOpen(false);
          setCategoryDrawerOpen(false);
          setCartOpen(true);
        }}
      />

      {/* Active Studio Floating Overlay (non-announcement overlays managed in Admin Studio) */}
      {(() => {
        const activeFloating = (publicStudio?.studio?.overlays ?? []).find(
          (ov) =>
            ov.active &&
            ov.kind !== 'announcement-bar' &&
            !dismissedOverlays.includes(ov.id)
        );
        if (!activeFloating) return null;
        return (
          <div
            role="region"
            aria-label={activeFloating.titleEn}
            className={`${activeFloating.showOnMobile ? 'flex' : 'hidden md:flex'} fixed bottom-20 md:bottom-5 left-4 md:left-5 right-4 md:right-auto z-30 max-w-sm bg-zinc-900 text-white rounded-xl p-4 shadow-lg border border-zinc-800 items-start gap-3`}
          >
            <div className="flex-1 min-w-0 space-y-1">
              <p className="text-xs font-semibold">
                {lang === 'bn' ? activeFloating.titleBn : activeFloating.titleEn}
              </p>
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                {lang === 'bn' ? activeFloating.bodyBn : activeFloating.bodyEn}
              </p>
              {activeFloating.ctaLabel && activeFloating.ctaHref && (
                <button
                  type="button"
                  onClick={() => {
                    navigate(parseAppRoute(activeFloating.ctaHref, ''));
                    setDismissedOverlays((prev) => [...prev, activeFloating.id]);
                  }}
                  className="mt-1 inline-flex items-center px-2.5 py-1 rounded bg-white text-zinc-900 text-[11px] font-semibold cursor-pointer"
                >
                  {localizeCtaText(activeFloating.ctaLabel, lang)}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDismissedOverlays((prev) => [...prev, activeFloating.id])}
              aria-label={lang === 'bn' ? 'বার্তা বন্ধ করুন' : 'Dismiss notice'}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        );
      })()}

      {/* Floating Bottom-Right Support & Back-to-Top Controls (Desktop, Configured Numbers Only) */}
      {(() => {
        const rawWa = (
          publicStudio?.marketing?.whatsappBusinessNumber ||
          publicStudio?.studio?.footer?.supportPhone ||
          ''
        ).replace(/[^0-9]/g, '');
        const waDigits = rawWa.startsWith('0') ? `88${rawWa}` : rawWa;
        const greeting =
          lang === 'bn'
            ? publicStudio?.marketing?.whatsappGreetingBn || 'আসসালামু আলাইকুম, অর্ডার সম্পর্কে জানতে চাই।'
            : publicStudio?.marketing?.whatsappGreetingEn || 'Hello, I have a question about an order.';
        const waHref = `https://wa.me/${waDigits}?text=${encodeURIComponent(greeting)}`;
        return (
          <div className="hidden md:flex fixed bottom-5 right-5 z-30 flex-col items-center gap-2">
            {rawWa.length >= 10 && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={lang === 'bn' ? 'হোয়াটসঅ্যাপে যোগাযোগ করুন' : 'Chat on WhatsApp'}
                className="w-10 h-10 rounded-full bg-[#15803D] hover:bg-[#14532D] text-white inline-flex items-center justify-center shadow-md transition-colors"
              >
                <MessageCircle className="w-5 h-5" aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label={lang === 'bn' ? 'উপরে যান' : 'Back to top'}
              className="w-9 h-9 rounded-full bg-[#14532D] hover:bg-[#0F3F22] text-white inline-flex items-center justify-center shadow-md transition-colors cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        );
      })()}
      </div>
    </CompareProvider>
  );
}
