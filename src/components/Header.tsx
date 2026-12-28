import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Download,
  Headphones,
  Heart,
  Layers,
  MapPin,
  Menu,
  Package,
  Search,
  ShoppingBag,
  Store,
  Tag,
  Truck,
  User,
  X,
} from 'lucide-react';
import type { BangladeshDivision, Language, ProductRecord } from '../shared/commerce';
import type { CatalogAutocompletePayload } from '../shared/catalogDiscovery';
import { parseAppRoute, type AppRoute } from '../shared/router';
import {
  formatCurrencyBdt,
  formatNumber,
  localizeBrandName,
  localizeCtaText,
  localizeDigits,
  localizeTextPreservingCodes,
} from '../shared/localeFormat';
import { api, type PublicStudioPayload } from '../lib/api';
import { AppLink } from './AppLink';
import { DELIVERY_DIVISIONS, useDeliveryLocation } from './DeliveryLocationContext';
import type { CategorySummary } from './StorefrontSubnav';

interface HeaderProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  cartCount: number;
  wishlistCount?: number;
  onOpenCart: () => void;
  onOpenWishlist?: () => void;
  lang: Language;
  onToggleLang: (lang: Language) => void;
  publicStudio?: PublicStudioPayload | null;
  allProducts?: ProductRecord[];
  categories?: CategorySummary[];
  hasActiveOffers?: boolean;
  categoryDrawerOpen?: boolean;
  onCategoryDrawerOpenChange?: (open: boolean) => void;
}

export function Header({
  route,
  onNavigate,
  cartCount,
  wishlistCount = 0,
  onOpenCart,
  onOpenWishlist,
  lang,
  onToggleLang,
  publicStudio,
  categories = [],
  hasActiveOffers = false,
  categoryDrawerOpen,
  onCategoryDrawerOpenChange,
}: HeaderProps) {
  const { division, setDivision, estimate } = useDeliveryLocation();
  const [internalDrawerOpen, setInternalDrawerOpen] = useState(false);
  const drawerOpen = categoryDrawerOpen !== undefined ? categoryDrawerOpen : internalDrawerOpen;
  const setDrawerOpen = (next: boolean) => {
    setInternalDrawerOpen(next);
    onCategoryDrawerOpenChange?.(next);
  };

  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(route.kind === 'search' ? route.query : '');
  const [searchFocused, setSearchFocused] = useState(false);
  const [acData, setAcData] = useState<CatalogAutocompletePayload | null>(null);
  const [acLoading, setAcLoading] = useState(false);
  const [activeAcIndex, setActiveAcIndex] = useState(-1);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const megaMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (route.kind === 'search') {
      setSearchQuery(route.query);
    }
  }, [route]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) {
        setSearchFocused(false);
      }
      if (megaMenuRef.current && !megaMenuRef.current.contains(target)) {
        setMegaMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSearchFocused(false);
        setMegaMenuOpen(false);
        setDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  // Debounced server-side autocomplete across entire catalog
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setAcData(null);
      setAcLoading(false);
      setActiveAcIndex(-1);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setAcLoading(true);
      api
        .autocompleteCatalog(trimmed, 6, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setAcData(res);
            setActiveAcIndex(-1);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setAcData(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setAcLoading(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  // Build parent/child category tree from live DB categories
  const categoryTree = useMemo(() => {
    const filtered = categories.filter((c) => c.slug && c.slug !== 'common');
    const byId = new Map<string, CategorySummary>();
    for (const c of filtered) {
      if (c.id) byId.set(c.id, c);
    }
    const roots: Array<{ parent: CategorySummary; children: CategorySummary[] }> = [];
    const childMap = new Map<string, CategorySummary[]>();

    for (const c of filtered) {
      if (c.parentId && byId.has(c.parentId)) {
        const list = childMap.get(c.parentId) || [];
        list.push(c);
        childMap.set(c.parentId, list);
      }
    }
    for (const c of filtered) {
      if (!c.parentId || !byId.has(c.parentId)) {
        roots.push({
          parent: c,
          children: c.id ? childMap.get(c.id) || [] : [],
        });
      }
    }
    return roots;
  }, [categories]);

  const activeAnnouncement = (publicStudio?.studio?.overlays ?? []).find(
    (o) => o.active && o.kind === 'announcement-bar'
  );
  const rawBannerText =
    (publicStudio?.customBannerText || '').trim() ||
    (activeAnnouncement
      ? lang === 'bn'
        ? activeAnnouncement.bodyBn
        : activeAnnouncement.bodyEn
      : lang === 'bn'
        ? publicStudio?.studio?.header?.promoTextBn || ''
        : publicStudio?.studio?.header?.promoTextEn || '');
  const bannerText = rawBannerText ? localizeTextPreservingCodes(rawBannerText, lang) : '';
  const stickyHeader = publicStudio?.studio?.header?.sticky !== false;
  const showLanguageToggle = publicStudio?.studio?.header?.showLanguageToggle !== false;
  const hotlinePhone = (publicStudio?.studio?.footer?.supportPhone || '').trim();
  const hotlineDisplay = hotlinePhone ? localizeDigits(hotlinePhone, lang) : '';

  const brandDisplay =
    !publicStudio?.general?.storeName ||
    publicStudio.general.storeName.trim().toLowerCase() === 'baharimart'
      ? localizeBrandName(lang)
      : localizeDigits(publicStudio.general.storeName, lang);

  const handleNav = (target: AppRoute) => {
    setDrawerOpen(false);
    setMegaMenuOpen(false);
    setSearchFocused(false);
    onNavigate(target);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (acData && activeAcIndex >= 0 && activeAcIndex < acData.products.length) {
      const picked = acData.products[activeAcIndex];
      handleNav({ kind: 'product', slug: picked.slug });
      return;
    }
    const q = searchQuery.trim();
    handleNav({ kind: 'search', query: q });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const count = acData?.products.length ?? 0;
    if (count === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveAcIndex((prev) => (prev + 1) % count);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveAcIndex((prev) => (prev <= 0 ? count - 1 : prev - 1));
    }
  };

  const hasAcResults = Boolean(
    acData &&
      (acData.products.length > 0 ||
        acData.categories.length > 0 ||
        acData.authors.length > 0 ||
        acData.sellers.length > 0)
  );

  const showDropdown = searchFocused && searchQuery.trim().length >= 2;

  const renderAutocompleteDropdown = () => {
    if (!showDropdown) return null;
    return (
      <div
        role="listbox"
        aria-label={lang === 'bn' ? 'সার্চ সাজেশন' : 'Search suggestions'}
        className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-[#E5E4DF] rounded-xl shadow-[0_14px_34px_rgba(24,24,27,0.12)] z-50 overflow-hidden"
      >
        {acLoading && !acData && (
          <div className="px-4 py-3 text-xs text-[#71717A]">
            {lang === 'bn' ? 'খোঁজা হচ্ছে...' : 'Searching catalog...'}
          </div>
        )}

        {acData && !hasAcResults && !acLoading && (
          <div className="px-4 py-3.5 text-xs text-[#52525B] flex items-center justify-between gap-2">
            <span>
              {lang === 'bn'
                ? `“${acData.query}” এর জন্য কোনো সরাসরি মিল পাওয়া যায়নি`
                : `No instant matches for “${acData.query}”`}
            </span>
            <button
              type="button"
              onClick={() => handleNav({ kind: 'search', query: searchQuery.trim() })}
              className="font-semibold text-[#14532D] hover:underline shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'সব ফলাফল দেখুন' : 'Search anyway'}
            </button>
          </div>
        )}

        {acData && hasAcResults && (
          <div className="divide-y divide-[#E5E4DF]">
            {acData.products.length > 0 && (
              <div className="p-2">
                <p className="px-2 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#71717A]">
                  {lang === 'bn' ? 'পণ্যসমূহ' : 'Products'}
                </p>
                {acData.products.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={idx === activeAcIndex}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleNav({ kind: 'product', slug: item.slug })}
                    className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      idx === activeAcIndex ? 'bg-[#EDF5F0]' : 'hover:bg-[#FAFAF8]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#18181B] truncate">
                        {lang === 'bn' ? item.titleBn : item.titleEn}
                      </p>
                      <p className="text-[11px] text-[#71717A] truncate">
                        {lang === 'bn' ? item.categoryBn : item.categoryEn}
                      </p>
                    </div>
                    <span className="text-xs font-bold font-mono-tabular text-[#14532D] shrink-0">
                      {formatCurrencyBdt(item.priceBdt, lang)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {(acData.categories.length > 0 || acData.authors.length > 0 || acData.sellers.length > 0) && (
              <div className="p-2.5 bg-[#FAFAF8] flex flex-wrap gap-1.5">
                {acData.categories.map((cat) => (
                  <button
                    key={`ac-cat-${cat.slug}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleNav({ kind: 'category', slug: cat.slug })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#E5E4DF] hover:border-[#14532D] text-[11px] font-medium text-[#18181B] cursor-pointer"
                  >
                    <Layers className="w-3 h-3 text-[#14532D]" aria-hidden="true" />
                    <span>{lang === 'bn' ? cat.nameBn : cat.nameEn}</span>
                  </button>
                ))}
                {acData.authors.map((a) => (
                  <button
                    key={`ac-auth-${a.slug}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleNav({ kind: 'author', slug: a.slug })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#E5E4DF] hover:border-[#14532D] text-[11px] font-medium text-[#18181B] cursor-pointer"
                  >
                    <BookOpen className="w-3 h-3 text-[#B45309]" aria-hidden="true" />
                    <span>{lang === 'bn' ? a.nameBn : a.nameEn}</span>
                  </button>
                ))}
                {acData.sellers.map((s) => (
                  <button
                    key={`ac-sel-${s.id}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleNav({ kind: 'vendor', slug: s.slug })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#E5E4DF] hover:border-[#14532D] text-[11px] font-medium text-[#18181B] cursor-pointer"
                  >
                    <Store className="w-3 h-3 text-[#14532D]" aria-hidden="true" />
                    <span>{lang === 'bn' ? s.storeNameBn || s.storeName : s.storeName}</span>
                    {s.verified && <BadgeCheck className="w-3 h-3 text-[#14532D]" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleNav({ kind: 'search', query: searchQuery.trim() })}
              className="w-full px-4 py-2.5 text-xs font-semibold text-[#14532D] hover:bg-[#EDF5F0] text-center transition-colors cursor-pointer"
            >
              {lang === 'bn'
                ? `“${searchQuery.trim()}” এর সব ফলাফল দেখুন`
                : `View all results for “${searchQuery.trim()}”`}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <header
      className={`block ${
        stickyHeader ? 'sticky top-0 z-30' : 'relative z-30'
      } bg-white border-b border-[#E5E4DF]`}
    >
      {/* Row 0: Compact Forest Green Utility Bar */}
      <div className="bg-[#14532D] text-white text-[11.5px]">
        <div className="max-w-[1280px] mx-auto px-3 sm:px-6 min-h-8 py-1 flex items-center justify-between gap-2 sm:gap-4">
          {/* Delivery Location Selector */}
          <div className="flex items-center gap-1.5 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" aria-hidden="true" />
            <label htmlFor="header-delivery-division" className="hidden sm:inline text-white/80 whitespace-nowrap">
              {lang === 'bn' ? 'ডেলিভারি:' : 'Deliver to:'}
            </label>
            <select
              id="header-delivery-division"
              value={division}
              onChange={(e) => setDivision(e.target.value as BangladeshDivision)}
              aria-label={lang === 'bn' ? 'ডেলিভারি বিভাগ নির্বাচন করুন' : 'Select delivery division'}
              className="bg-white/10 hover:bg-white/15 border border-white/20 rounded px-1.5 py-0.5 text-[11px] font-semibold text-white focus:outline-none focus:ring-1 focus:ring-[#FDE68A] cursor-pointer max-w-[140px]"
            >
              {DELIVERY_DIVISIONS.map((d) => (
                <option key={d.value} value={d.value} className="text-[#18181B] bg-white">
                  {lang === 'bn' ? d.labelBn : d.labelEn}
                </option>
              ))}
            </select>
            {estimate && (
              <span className="hidden lg:inline text-white/75 text-[11px] whitespace-nowrap font-mono-tabular">
                · {formatCurrencyBdt(estimate.feeBdt, lang)} ({estimate.estimatedDays})
              </span>
            )}
          </div>

          {/* Optional Announcement Copy */}
          {bannerText && !bannerDismissed && (
            <div className="hidden md:flex items-center gap-2 min-w-0 max-w-md">
              <span className="truncate text-white/95 font-medium">{bannerText}</span>
              {activeAnnouncement?.ctaLabel && activeAnnouncement?.ctaHref && (
                <AppLink
                  to={parseAppRoute(activeAnnouncement.ctaHref)}
                  onNavigate={handleNav}
                  className="text-[#FDE68A] hover:underline shrink-0 font-semibold"
                >
                  {localizeCtaText(activeAnnouncement.ctaLabel, lang)}
                </AppLink>
              )}
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                aria-label="Dismiss announcement"
                className="text-white/60 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Right Utility Controls: Track, Hotline, Language */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <AppLink
              to={{ kind: 'track' }}
              onNavigate={handleNav}
              className="hidden sm:inline-flex items-center gap-1 text-white/85 hover:text-white transition-colors whitespace-nowrap"
            >
              <Truck className="w-3.5 h-3.5 text-[#FDE68A]" aria-hidden="true" />
              <span>{lang === 'bn' ? 'অর্ডার ট্র্যাক' : 'Track Order'}</span>
            </AppLink>

            {hotlineDisplay && (
              <a
                href={`tel:${hotlinePhone.replace(/[^+\d]/g, '')}`}
                className="hidden xl:inline-flex items-center gap-1 text-white/85 hover:text-white font-mono-tabular whitespace-nowrap"
              >
                <Headphones className="w-3.5 h-3.5 text-[#FDE68A]" aria-hidden="true" />
                <span>{hotlineDisplay}</span>
              </a>
            )}

            {showLanguageToggle && (
              <div className="inline-flex items-center rounded bg-white/10 p-0.5 text-[10.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => onToggleLang('bn')}
                  aria-pressed={lang === 'bn'}
                  className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                    lang === 'bn' ? 'bg-white text-[#14532D]' : 'text-white/80 hover:text-white'
                  }`}
                >
                  বাংলা
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLang('en')}
                  aria-pressed={lang === 'en'}
                  className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                    lang === 'en' ? 'bg-white text-[#14532D]' : 'text-white/80 hover:text-white'
                  }`}
                >
                  EN
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 1: Main Navigation Bar (Brand | Intelligent Search | Account / Wishlist / Cart) */}
      <div className="bg-white">
        <div className="max-w-[1280px] mx-auto px-3 sm:px-6 h-16 md:h-[68px] flex items-center justify-between gap-3 md:gap-6">
          {/* Mobile Menu Trigger + Brand */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={lang === 'bn' ? 'বিভাগ মেনু খুলুন' : 'Open categories menu'}
              className="md:hidden w-9 h-9 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] text-[#18181B] inline-flex items-center justify-center cursor-pointer"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>

            <AppLink
              to={{ kind: 'home' }}
              onNavigate={handleNav}
              className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D] rounded-lg"
            >
              <span className="w-9 h-9 rounded-lg bg-[#14532D] text-white flex items-center justify-center shadow-xs group-hover:bg-[#0F3F22] transition-colors">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
                  <path
                    d="M6 8.5L7.2 5.5H16.8L18 8.5M4.5 8.5H19.5L18.4 19.5H5.6L4.5 8.5Z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M9.5 11.5C9.5 13.4 10.6 14.8 12 14.8C13.4 14.8 14.5 13.4 14.5 11.5"
                    stroke="#FDE68A"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span className="flex flex-col leading-none">
                <span className="font-editorial text-lg sm:text-[21px] font-extrabold tracking-tight text-[#18181B]">
                  {brandDisplay}
                </span>
                <span className="hidden sm:block text-[10px] font-semibold tracking-wider uppercase text-[#14532D] mt-0.5">
                  {lang === 'bn' ? 'বিশ্বস্ত মার্কেটপ্লেস' : 'Bangladesh Marketplace'}
                </span>
              </span>
            </AppLink>
          </div>

          {/* Desktop Intelligent Search Bar */}
          <div ref={searchBoxRef} className="hidden md:block relative flex-1 max-w-2xl min-w-0">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-stretch h-11 rounded-lg border border-[#E5E4DF] focus-within:border-[#14532D] bg-[#FAFAF8] focus-within:bg-white transition-colors overflow-hidden"
            >
              <label htmlFor="desktop-global-search" className="sr-only">
                {lang === 'bn' ? 'পণ্য, বই বা সেলার খুঁজুন' : 'Search products, books, or sellers'}
              </label>
              <input
                id="desktop-global-search"
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={
                  lang === 'bn'
                    ? 'মধু, বই, লেখক, ব্র্যান্ড বা SKU লিখুন (বাংলা / Banglish)...'
                    : 'Search honey, books, authors, brands, or SKU (EN / Banglish)...'
                }
                className="flex-1 min-w-0 h-full pl-4 pr-2 text-sm text-[#18181B] placeholder:text-[#71717A] bg-transparent focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setAcData(null);
                  }}
                  aria-label="Clear search"
                  className="px-2 text-[#71717A] hover:text-[#18181B] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="submit"
                aria-label={lang === 'bn' ? 'খুঁজুন' : 'Search'}
                className="px-4 bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>{lang === 'bn' ? 'খুঁজুন' : 'Search'}</span>
              </button>
            </form>
            {renderAutocompleteDropdown()}
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenWishlist && (
              <button
                type="button"
                onClick={onOpenWishlist}
                aria-label={
                  lang === 'bn'
                    ? `উইশলিস্ট (${formatNumber(wishlistCount, 'bn')})`
                    : `Wishlist (${wishlistCount})`
                }
                className="relative h-10 px-2.5 rounded-lg border border-transparent hover:border-[#E5E4DF] hover:bg-[#FAFAF8] text-[#18181B] inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Heart className="w-[18px] h-[18px] text-[#52525B]" aria-hidden="true" />
                <span className="hidden lg:inline">{lang === 'bn' ? 'পছন্দ' : 'Saved'}</span>
                {wishlistCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#B45309] text-white text-[10px] font-bold font-mono-tabular inline-flex items-center justify-center">
                    {formatNumber(wishlistCount, lang)}
                  </span>
                )}
              </button>
            )}

            <AppLink
              to={{ kind: 'account' }}
              onNavigate={handleNav}
              aria-label={lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}
              className="hidden sm:inline-flex h-10 px-2.5 rounded-lg border border-transparent hover:border-[#E5E4DF] hover:bg-[#FAFAF8] text-[#18181B] items-center gap-1.5 text-xs font-semibold transition-colors"
            >
              <User className="w-[18px] h-[18px] text-[#52525B]" aria-hidden="true" />
              <span className="hidden lg:inline">{lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}</span>
            </AppLink>

            <button
              type="button"
              onClick={onOpenCart}
              aria-label={
                lang === 'bn'
                  ? `ব্যাগ (${formatNumber(cartCount, 'bn')})`
                  : `Cart (${cartCount})`
              }
              className="relative h-10 px-3 rounded-lg bg-[#EDF5F0] hover:bg-[#DCECE2] border border-[#C5DFCF] text-[#14532D] inline-flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="hidden sm:inline">{lang === 'bn' ? 'ব্যাগ' : 'Cart'}</span>
              <span className="min-w-[20px] h-[20px] px-1 rounded-md bg-[#14532D] text-white text-[10.5px] font-bold font-mono-tabular inline-flex items-center justify-center">
                {formatNumber(cartCount, lang)}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Compact Search Bar (< md) */}
        <div className="md:hidden px-3 pb-2.5">
          <div className="relative">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-stretch h-10 rounded-lg border border-[#E5E4DF] focus-within:border-[#14532D] bg-[#FAFAF8] focus-within:bg-white overflow-hidden"
            >
              <label htmlFor="mobile-global-search" className="sr-only">
                {lang === 'bn' ? 'পণ্য খুঁজুন' : 'Search products'}
              </label>
              <input
                id="mobile-global-search"
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder={
                  lang === 'bn' ? 'পণ্য, বই, মধু বা লেখক খুঁজুন...' : 'Search products, books, honey...'
                }
                className="flex-1 min-w-0 h-full pl-3 pr-2 text-xs text-[#18181B] placeholder:text-[#71717A] bg-transparent focus:outline-none"
              />
              <button
                type="submit"
                aria-label={lang === 'bn' ? 'খুঁজুন' : 'Search'}
                className="px-3.5 bg-[#14532D] text-white inline-flex items-center justify-center cursor-pointer"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
            {renderAutocompleteDropdown()}
          </div>
        </div>
      </div>

      {/* Row 2: Desktop Category Bar + Dynamic Mega Menu */}
      <nav
        aria-label={lang === 'bn' ? 'প্রধান বিভাগসমূহ' : 'Primary categories'}
        className="hidden md:block bg-[#FAFAF8] border-t border-[#E5E4DF]"
      >
        <div className="max-w-[1280px] mx-auto px-6 h-11 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1 min-w-0">
            {/* Mega Menu Trigger */}
            <div ref={megaMenuRef} className="relative shrink-0">
              <button
                type="button"
                aria-expanded={megaMenuOpen}
                onClick={() => setMegaMenuOpen((prev) => !prev)}
                className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  megaMenuOpen
                    ? 'bg-[#14532D] text-white'
                    : 'bg-white border border-[#E5E4DF] text-[#18181B] hover:border-[#14532D] hover:text-[#14532D]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? 'সব বিভাগ' : 'All Categories'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${megaMenuOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {megaMenuOpen && (
                <div className="absolute left-0 top-full mt-2 w-[640px] max-w-[90vw] bg-white border border-[#E5E4DF] rounded-xl shadow-[0_18px_40px_rgba(24,24,27,0.12)] p-5 z-40">
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-2 border-r border-[#E5E4DF] pr-3">
                      <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#71717A]">
                        {lang === 'bn' ? 'বিভাগ' : 'Departments'}
                      </p>
                      <ul className="space-y-1 text-xs">
                        {[
                          { route: { kind: 'shop' } as AppRoute, label: lang === 'bn' ? 'সব পণ্য' : 'Shop All', icon: ShoppingBag },
                          { route: { kind: 'product-type', productType: 'physical' } as AppRoute, label: lang === 'bn' ? 'ফিজিক্যাল পণ্য' : 'Physical Goods', icon: Package },
                          { route: { kind: 'product-type', productType: 'book' } as AppRoute, label: lang === 'bn' ? 'বই ও ই-বুক' : 'Books & E-Books', icon: BookOpen },
                          { route: { kind: 'product-type', productType: 'digital' } as AppRoute, label: lang === 'bn' ? 'ডিজিটাল প্রোডাক্ট' : 'Digital Products', icon: Download },
                        ].map((d) => {
                          const Icon = d.icon;
                          return (
                            <li key={d.label}>
                              <button
                                type="button"
                                onClick={() => handleNav(d.route)}
                                className="w-full px-2 py-1.5 rounded-lg hover:bg-[#EDF5F0] text-[#18181B] hover:text-[#14532D] font-medium inline-flex items-center gap-2 text-left cursor-pointer"
                              >
                                <Icon className="w-3.5 h-3.5 text-[#14532D] shrink-0" aria-hidden="true" />
                                <span className="truncate">{d.label}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    <div className="col-span-2 grid grid-cols-2 gap-3 max-h-[320px] overflow-y-auto pr-1">
                      {categoryTree.map(({ parent, children }) => (
                        <div key={parent.slug} className="space-y-1">
                          <button
                            type="button"
                            onClick={() => handleNav({ kind: 'category', slug: parent.slug })}
                            className="w-full flex items-center justify-between gap-2 text-left text-xs font-bold text-[#18181B] hover:text-[#14532D] cursor-pointer"
                          >
                            <span className="truncate">
                              {lang === 'bn' ? parent.nameBn : parent.nameEn}
                            </span>
                            <span className="text-[10.5px] font-mono-tabular text-[#71717A]">
                              {formatNumber(parent.count, lang)}
                            </span>
                          </button>
                          {children.length > 0 && (
                            <ul className="space-y-0.5 pl-2 border-l border-[#E5E4DF]">
                              {children.map((child) => (
                                <li key={child.slug}>
                                  <button
                                    type="button"
                                    onClick={() => handleNav({ kind: 'category', slug: child.slug })}
                                    className="text-[11.5px] text-[#52525B] hover:text-[#14532D] text-left cursor-pointer truncate block w-full"
                                  >
                                    {lang === 'bn' ? child.nameBn : child.nameEn}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Horizontal Top-Level Links */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar ml-2">
              <AppLink
                to={{ kind: 'shop' }}
                onNavigate={handleNav}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  route.kind === 'shop'
                    ? 'bg-[#EDF5F0] text-[#14532D]'
                    : 'text-[#52525B] hover:text-[#14532D] hover:bg-white'
                }`}
              >
                {lang === 'bn' ? 'সব পণ্য' : 'All Products'}
              </AppLink>

              {hasActiveOffers && (
                <AppLink
                  to={{ kind: 'offers' }}
                  onNavigate={handleNav}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap inline-flex items-center gap-1 transition-colors ${
                    route.kind === 'offers'
                      ? 'bg-[#FEF6EC] text-[#B45309]'
                      : 'text-[#B45309] hover:bg-[#FEF6EC]'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'অফার জোন' : 'Offers'}</span>
                </AppLink>
              )}

              {categoryTree.slice(0, 6).map(({ parent }) => {
                const isActive = route.kind === 'category' && route.slug === parent.slug;
                return (
                  <AppLink
                    key={parent.slug}
                    to={{ kind: 'category', slug: parent.slug }}
                    onNavigate={handleNav}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-[#EDF5F0] text-[#14532D] font-semibold'
                        : 'text-[#52525B] hover:text-[#14532D] hover:bg-white'
                    }`}
                  >
                    {lang === 'bn' ? parent.nameBn : parent.nameEn}
                  </AppLink>
                );
              })}
            </div>
          </div>

          {/* Right Quick Links */}
          <div className="hidden xl:flex items-center gap-3 text-xs shrink-0">
            <AppLink
              to={{ kind: 'blog' }}
              onNavigate={handleNav}
              className="text-[#52525B] hover:text-[#14532D] font-medium whitespace-nowrap"
            >
              {lang === 'bn' ? 'গাইড ও ব্লগ' : 'Buying Guides'}
            </AppLink>
            <AppLink
              to={{ kind: 'seller' }}
              onNavigate={handleNav}
              className="text-[#14532D] hover:underline font-semibold whitespace-nowrap"
            >
              {lang === 'bn' ? 'বিক্রেতা হোন' : 'Sell on BahariMart'}
            </AppLink>
          </div>
        </div>
      </nav>

      {/* Mobile Shared Category Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'bn' ? 'বিভাগ ও নেভিগেশন' : 'Categories and navigation'}
          className="md:hidden fixed inset-0 z-50 bg-black/45 flex"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-[86vw] max-w-[330px] h-full bg-white flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 bg-[#14532D] text-white flex items-center justify-between">
              <div>
                <p className="font-editorial text-base font-bold">{brandDisplay}</p>
                <p className="text-[11px] text-white/80">
                  {lang === 'bn' ? 'বিভাগ ও দ্রুত লিংক' : 'Browse Categories'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={lang === 'bn' ? 'মেনু বন্ধ করুন' : 'Close menu'}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Departments */}
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#71717A]">
                  {lang === 'bn' ? 'শপ বিভাগ' : 'Departments'}
                </p>
                {[
                  { route: { kind: 'shop' } as AppRoute, label: lang === 'bn' ? 'সব পণ্য' : 'Shop All Products', icon: ShoppingBag },
                  { route: { kind: 'product-type', productType: 'physical' } as AppRoute, label: lang === 'bn' ? 'ফিজিক্যাল পণ্য' : 'Physical Goods', icon: Package },
                  { route: { kind: 'product-type', productType: 'book' } as AppRoute, label: lang === 'bn' ? 'বই ও ই-বুক' : 'Books & E-Books', icon: BookOpen },
                  { route: { kind: 'product-type', productType: 'digital' } as AppRoute, label: lang === 'bn' ? 'ডিজিটাল প্রোডাক্ট' : 'Digital Products', icon: Download },
                  ...(hasActiveOffers
                    ? [{ route: { kind: 'offers' } as AppRoute, label: lang === 'bn' ? 'অফার ও কুপন' : 'Offers & Promos', icon: Tag }]
                    : []),
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => handleNav(item.route)}
                      className="w-full h-10 px-3 rounded-lg bg-[#FAFAF8] hover:bg-[#EDF5F0] text-[#18181B] hover:text-[#14532D] text-xs font-semibold flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#71717A]" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>

              {/* Dynamic Categories */}
              {categoryTree.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#71717A]">
                    {lang === 'bn' ? 'ক্যাটাগরি' : 'Categories'}
                  </p>
                  <div className="space-y-1">
                    {categoryTree.map(({ parent, children }) => (
                      <div key={parent.slug} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => handleNav({ kind: 'category', slug: parent.slug })}
                          className="w-full px-3 py-2 rounded-lg hover:bg-[#EDF5F0] text-left flex items-center justify-between text-xs font-semibold text-[#18181B] cursor-pointer"
                        >
                          <span>{lang === 'bn' ? parent.nameBn : parent.nameEn}</span>
                          <span className="text-[11px] font-mono-tabular text-[#71717A]">
                            {formatNumber(parent.count, lang)}
                          </span>
                        </button>
                        {children.length > 0 && (
                          <div className="pl-4 space-y-0.5">
                            {children.map((ch) => (
                              <button
                                key={ch.slug}
                                type="button"
                                onClick={() => handleNav({ kind: 'category', slug: ch.slug })}
                                className="w-full px-2.5 py-1.5 rounded text-left text-[11.5px] text-[#52525B] hover:text-[#14532D] cursor-pointer"
                              >
                                {lang === 'bn' ? ch.nameBn : ch.nameEn}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Utility Links */}
              <div className="pt-3 border-t border-[#E5E4DF] space-y-1.5">
                <button
                  type="button"
                  onClick={() => handleNav({ kind: 'track' })}
                  className="w-full px-3 py-2 rounded-lg hover:bg-[#F3F2EE] text-left text-xs font-medium text-[#18181B] flex items-center gap-2 cursor-pointer"
                >
                  <Truck className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'অর্ডার ট্র্যাক করুন' : 'Track Order'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNav({ kind: 'blog' })}
                  className="w-full px-3 py-2 rounded-lg hover:bg-[#F3F2EE] text-left text-xs font-medium text-[#18181B] flex items-center gap-2 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'ব্লগ ও কেনাকাটার গাইড' : 'Buying Guides'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNav({ kind: 'seller' })}
                  className="w-full px-3 py-2 rounded-lg hover:bg-[#F3F2EE] text-left text-xs font-medium text-[#14532D] flex items-center gap-2 cursor-pointer"
                >
                  <Store className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'সেলার সেন্টার' : 'Seller Center'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
