import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Compass,
  Headphones,
  Heart,
  Menu,
  Package,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Truck,
  User,
  X,
} from 'lucide-react';
import { scoreCatalogMatch, type Language, type ProductRecord } from '../shared/commerce';
import { parseAppRoute, type AppRoute } from '../shared/router';
import {
  formatCurrencyBdt,
  formatNumber,
  localizeBrandName,
  localizeCtaText,
  localizeDigits,
  localizeTextPreservingCodes,
} from '../shared/localeFormat';
import type { PublicStudioPayload } from '../lib/api';
import { t } from '../i18n/copy';
import { AppLink } from './AppLink';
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
  allProducts = [],
  categories = [],
}: HeaderProps) {
  const copy = t(lang);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) {
        setSearchFocused(false);
      }
      if (moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const liveSearchResults = useMemo(() => {
    const q = searchQuery.trim();
    if (q.length < 2 || allProducts.length === 0) return [];
    return allProducts
      .map((p) => ({ p, score: scoreCatalogMatch(p, q) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((entry) => entry.p);
  }, [allProducts, searchQuery]);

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
  const hotlinePhone = (publicStudio?.studio?.footer?.supportPhone || '01970447979').trim();
  const hotlineDisplay = localizeDigits(hotlinePhone, lang);
  const brandDisplay =
    !publicStudio?.general?.storeName ||
    publicStudio.general.storeName.trim().toLowerCase() === 'baharimart'
      ? localizeBrandName(lang)
      : localizeDigits(publicStudio.general.storeName, lang);

  // HelloSquare Row 2 black category bar items
  const categoryBarItems = useMemo<
    Array<{ key: string; to: AppRoute; label: string; active: boolean; highlight?: boolean }>
  >(() => {
    const base: Array<{ key: string; to: AppRoute; label: string; active: boolean; highlight?: boolean }> = [
      {
        key: 'offer-zone',
        to: { kind: 'offers' },
        label: lang === 'bn' ? 'অফার জোন' : 'Offer Zone',
        active: route.kind === 'offers',
        highlight: true,
      },
      {
        key: 'all-shop',
        to: { kind: 'shop' },
        label: lang === 'bn' ? 'সব পণ্য' : 'All Products',
        active: route.kind === 'shop',
      },
    ];

    const liveCats = categories
      .filter((c) => c.slug && c.slug !== 'common')
      .slice(0, 7)
      .map((c) => ({
        key: `cat:${c.slug}`,
        to: { kind: 'category', slug: c.slug } as AppRoute,
        label: lang === 'bn' ? c.nameBn || c.nameEn : c.nameEn || c.nameBn,
        active: route.kind === 'category' && route.slug === c.slug,
      }));

    if (liveCats.length > 0) {
      return [...base, ...liveCats];
    }

    return [
      ...base,
      {
        key: 'books',
        to: { kind: 'product-type', productType: 'book' },
        label: lang === 'bn' ? 'বই' : 'Books',
        active: route.kind === 'product-type' && route.productType === 'book',
      },
      {
        key: 'digital',
        to: { kind: 'product-type', productType: 'digital' },
        label: lang === 'bn' ? 'ডিজিটাল' : 'Digital',
        active: route.kind === 'product-type' && route.productType === 'digital',
      },
      {
        key: 'physical',
        to: { kind: 'product-type', productType: 'physical' },
        label: lang === 'bn' ? 'ফিজিক্যাল' : 'Physical',
        active: route.kind === 'product-type' && route.productType === 'physical',
      },
    ];
  }, [categories, lang, route]);

  const handleNav = (target: AppRoute) => {
    setMobileMenuOpen(false);
    setMoreOpen(false);
    setSearchFocused(false);
    onNavigate(target);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setMobileMenuOpen(false);
    setSearchFocused(false);
    onNavigate({ kind: 'search', query: q });
  };

  return (
    <header
      className={`block ${
        stickyHeader ? 'sticky top-0 z-30' : 'relative z-30'
      } bg-white shadow-[0_1px_0_0_#DFDDD6]`}
    >
      {/* Optional Announcement Strip */}
      {bannerText && !bannerDismissed && (
        <div className="bg-[#05211F] text-white text-[11.5px]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-8 flex items-center justify-between gap-3">
            <div className="hidden sm:flex items-center gap-1.5 text-white/85 shrink-0">
              <Headphones className="w-3.5 h-3.5 text-[#F2852A]" aria-hidden="true" />
              <a
                href={`tel:${hotlinePhone.replace(/[^+\d]/g, '')}`}
                className="font-mono-tabular hover:text-[#F2852A] transition-colors whitespace-nowrap"
              >
                {lang === 'bn' ? `হটলাইন: ${hotlineDisplay}` : `Hotline: ${hotlineDisplay}`}
              </a>
            </div>
            <div className="flex-1 min-w-0 flex items-center justify-center gap-2">
              <span className="truncate font-medium text-white/95">{bannerText}</span>
              {activeAnnouncement?.ctaLabel && activeAnnouncement?.ctaHref && (
                <AppLink
                  to={parseAppRoute(activeAnnouncement.ctaHref)}
                  onNavigate={handleNav}
                  className="underline underline-offset-2 text-[#F2852A] hover:text-white shrink-0 font-semibold"
                >
                  {localizeCtaText(activeAnnouncement.ctaLabel, lang)}
                </AppLink>
              )}
            </div>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss announcement"
              className="p-0.5 text-white/60 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DESKTOP ROW 1: HelloSquare White Header (Brand | Search | Icons)  */}
      {/* ================================================================= */}
      <div className="hidden md:block bg-white border-b border-[#ECEAE3]">
        <div className="max-w-[1280px] mx-auto px-6 h-[70px] flex items-center justify-between gap-6">
          {/* Brand Emblem + Wordmark */}
          <AppLink
            to={{ kind: 'home' }}
            onNavigate={handleNav}
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2852A] rounded"
          >
            <span className="w-9 h-9 rounded-[6px] bg-[#F2852A] text-white flex items-center justify-center shadow-xs group-hover:bg-[#D96F17] transition-colors">
              <ShoppingBag className="w-5 h-5" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-editorial text-[21px] font-extrabold tracking-tight text-[#232930]">
                {brandDisplay}
              </span>
              <span className="text-[10px] font-medium text-[#646464] tracking-wide mt-0.5">
                {lang === 'bn' ? 'বিশ্বস্ত অনলাইন মার্কেটপ্লেস' : 'Trusted BD Marketplace'}
              </span>
            </span>
          </AppLink>

          {/* Centered Live Search Input with Instant Product Dropdown */}
          <div ref={searchBoxRef} className="relative flex-1 max-w-[540px]">
            <form onSubmit={handleSearchSubmit} className="flex items-center w-full">
              <label htmlFor="desktop-header-search" className="sr-only">
                {copy.searchPlaceholder}
              </label>
              <div className="relative flex-1 flex items-center">
                <Search
                  className="w-4 h-4 text-[#646464] absolute left-3.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="desktop-header-search"
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder={
                    lang === 'bn'
                      ? 'পণ্য, বই, ইলেকট্রনিক্স বা ক্যাটাগরি খুঁজুন...'
                      : 'Search products, books, electronics, organic food...'
                  }
                  className="w-full h-[42px] pl-10 pr-9 rounded-l-[4px] bg-[#FAF8F3] border border-[#DFDDD6] focus:bg-white focus:border-[#F2852A] text-[13px] text-[#232930] placeholder:text-[#7A7A7A] focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 p-1 text-[#7A7A7A] hover:text-[#232930] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="h-[42px] px-5 rounded-r-[4px] bg-[#F2852A] hover:bg-[#D96F17] text-white text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                {lang === 'bn' ? 'খুঁজুন' : 'Search'}
              </button>
            </form>

            {/* Instant Search Results Dropdown */}
            {searchFocused && searchQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 top-[46px] z-50 bg-white border border-[#DFDDD6] rounded-[6px] shadow-xl overflow-hidden">
                {liveSearchResults.length === 0 ? (
                  <div className="px-4 py-5 text-center text-xs text-[#646464]">
                    {lang === 'bn' ? 'কোনো পণ্য পাওয়া যায়নি' : 'No matching products found'}
                  </div>
                ) : (
                  <ul className="divide-y divide-[#F0EEE8]">
                    {liveSearchResults.map((item) => {
                      const price = item.variants[0]?.priceBdt ?? 0;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleNav({ kind: 'product', slug: item.slug })}
                            className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-[#FAF8F3] text-left transition-colors cursor-pointer"
                          >
                            <div className="w-10 h-10 rounded-[4px] bg-[#F4F1EA] overflow-hidden shrink-0 border border-[#ECEAE3]">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={lang === 'bn' ? item.titleBn : item.titleEn}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[#646464]">
                                  <Package className="w-4 h-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[13px] font-semibold text-[#232930] truncate">
                                {lang === 'bn' ? item.titleBn : item.titleEn}
                              </p>
                              <p className="text-[11px] text-[#646464] truncate">
                                {item.categorySlug}
                              </p>
                            </div>
                            <span className="text-[13px] font-bold text-[#F2852A] font-mono-tabular shrink-0">
                              {formatCurrencyBdt(price, lang)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    <li>
                      <button
                        type="button"
                        onClick={() => handleNav({ kind: 'search', query: searchQuery.trim() })}
                        className="w-full px-4 py-2.5 text-center text-xs font-semibold text-[#F2852A] hover:bg-[#FEF3E8] cursor-pointer"
                      >
                        {lang === 'bn'
                          ? `"${searchQuery.trim()}" এর সব ফলাফল দেখুন`
                          : `View all results for "${searchQuery.trim()}"`}
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Right Stacked Icon + Label Actions (HelloSquare Style) */}
          <div className="flex items-center gap-4 shrink-0">
            <AppLink
              to={{ kind: 'track' }}
              onNavigate={handleNav}
              className={`flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded transition-colors ${
                route.kind === 'track'
                  ? 'text-[#F2852A]'
                  : 'text-[#232930] hover:text-[#F2852A]'
              }`}
            >
              <Truck className="w-[19px] h-[19px]" strokeWidth={1.8} aria-hidden="true" />
              <span className="text-[11px] font-medium whitespace-nowrap">
                {lang === 'bn' ? 'ট্র্যাক অর্ডার' : 'Track Order'}
              </span>
            </AppLink>

            <AppLink
              to={{ kind: 'account' }}
              onNavigate={handleNav}
              className={`flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded transition-colors ${
                route.kind === 'account'
                  ? 'text-[#F2852A]'
                  : 'text-[#232930] hover:text-[#F2852A]'
              }`}
            >
              <User className="w-[19px] h-[19px]" strokeWidth={1.8} aria-hidden="true" />
              <span className="text-[11px] font-medium whitespace-nowrap">
                {lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}
              </span>
            </AppLink>

            {onOpenWishlist && (
              <button
                type="button"
                onClick={onOpenWishlist}
                aria-label={`${lang === 'bn' ? 'পছন্দ' : 'Wishlist'} (${formatNumber(wishlistCount, lang)})`}
                className="relative flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded text-[#232930] hover:text-[#F2852A] transition-colors cursor-pointer"
              >
                <span className="relative">
                  <Heart className="w-[19px] h-[19px]" strokeWidth={1.8} aria-hidden="true" />
                  {wishlistCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#F2852A] text-white text-[9.5px] font-bold font-mono-tabular inline-flex items-center justify-center">
                      {formatNumber(wishlistCount, lang)}
                    </span>
                  )}
                </span>
                <span className="text-[11px] font-medium whitespace-nowrap">
                  {lang === 'bn' ? 'পছন্দ' : 'Wishlist'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`${copy.bag} (${formatNumber(cartCount, lang)})`}
              className="relative flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded text-[#232930] hover:text-[#F2852A] transition-colors cursor-pointer"
            >
              <span className="relative">
                <ShoppingBag className="w-[19px] h-[19px]" strokeWidth={1.8} aria-hidden="true" />
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#F2852A] text-white text-[9.5px] font-bold font-mono-tabular inline-flex items-center justify-center">
                  {formatNumber(cartCount, lang)}
                </span>
              </span>
              <span className="text-[11px] font-medium whitespace-nowrap">
                {lang === 'bn' ? 'কার্ট' : 'Cart'}
              </span>
            </button>

            {/* More Menu (Language, Hotline, Blog, Seller, Admin) */}
            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((prev) => !prev)}
                aria-expanded={moreOpen}
                className="flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded border border-[#DFDDD6] hover:border-[#F2852A] text-[#232930] hover:text-[#F2852A] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-0.5">
                  <span className="text-[11px] font-bold">{lang === 'bn' ? 'বাংলা' : 'EN'}</span>
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span className="text-[10px] font-medium text-[#646464] leading-none">
                  {lang === 'bn' ? 'আরও' : 'More'}
                </span>
              </button>

              {moreOpen && (
                <div className="absolute right-0 top-[52px] w-60 bg-white border border-[#DFDDD6] rounded-[6px] shadow-xl py-2 z-50 text-xs">
                  {showLanguageToggle && (
                    <div className="px-3 py-2 border-b border-[#F0EEE8] flex items-center justify-between gap-2">
                      <span className="text-[#646464] font-medium">
                        {lang === 'bn' ? 'ভাষা' : 'Language'}
                      </span>
                      <div className="inline-flex p-0.5 rounded bg-[#FAF8F3] border border-[#DFDDD6]">
                        <button
                          type="button"
                          onClick={() => onToggleLang('bn')}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                            lang === 'bn' ? 'bg-[#F2852A] text-white' : 'text-[#232930]'
                          }`}
                        >
                          বাংলা
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleLang('en')}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                            lang === 'en' ? 'bg-[#F2852A] text-white' : 'text-[#232930]'
                          }`}
                        >
                          EN
                        </button>
                      </div>
                    </div>
                  )}

                  <a
                    href={`tel:${hotlinePhone.replace(/[^+\d]/g, '')}`}
                    className="flex items-center gap-2.5 px-3.5 py-2 text-[#232930] hover:bg-[#FAF8F3]"
                  >
                    <Headphones className="w-3.5 h-3.5 text-[#F2852A]" aria-hidden="true" />
                    <span className="font-mono-tabular font-medium">{hotlineDisplay}</span>
                  </a>

                  <AppLink
                    to={{ kind: 'blog' }}
                    onNavigate={handleNav}
                    className="flex items-center gap-2.5 px-3.5 py-2 text-[#232930] hover:bg-[#FAF8F3]"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#646464]" aria-hidden="true" />
                    <span>{lang === 'bn' ? 'ব্লগ ও গাইড' : 'Journal & Guides'}</span>
                  </AppLink>

                  <AppLink
                    to={{ kind: 'seller' }}
                    onNavigate={handleNav}
                    className="flex items-center gap-2.5 px-3.5 py-2 text-[#232930] hover:bg-[#FAF8F3]"
                  >
                    <Store className="w-3.5 h-3.5 text-[#646464]" aria-hidden="true" />
                    <span>{lang === 'bn' ? 'সেলার সেন্টার' : 'Seller Center'}</span>
                  </AppLink>

                  <AppLink
                    to={{ kind: 'admin', tab: 'dashboard' }}
                    onNavigate={handleNav}
                    className="flex items-center gap-2.5 px-3.5 py-2 text-[#2D49CE] font-semibold hover:bg-[#F1F3F8]"
                  >
                    <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{lang === 'bn' ? 'অ্যাডমিন কনসোল' : 'Admin Console'}</span>
                  </AppLink>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* DESKTOP ROW 2: HelloSquare Solid Black Category Navigation Strip  */}
      {/* ================================================================= */}
      <nav
        aria-label={lang === 'bn' ? 'ক্যাটাগরি নেভিগেশন' : 'Category navigation'}
        className="hidden md:block bg-[#0A0A0A] text-white"
      >
        <div className="max-w-[1280px] mx-auto px-6 h-[42px] flex items-center gap-6 overflow-x-auto no-scrollbar">
          {categoryBarItems.map((item) => (
            <AppLink
              key={item.key}
              to={item.to}
              onNavigate={handleNav}
              aria-current={item.active ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                item.highlight
                  ? 'text-[#F2852A] hover:text-[#FFA255] font-semibold'
                  : item.active
                    ? 'text-[#F2852A]'
                    : 'text-white/90 hover:text-[#F2852A]'
              }`}
            >
              {item.highlight && <Tag className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{item.label}</span>
            </AppLink>
          ))}
        </div>
      </nav>

      {/* ================================================================= */}
      {/* MOBILE HEADER: HelloSquare Clean White Top Bar + Search           */}
      {/* ================================================================= */}
      <div className="md:hidden bg-white">
        <div className="px-3.5 h-7 bg-[#0A0A0A] text-white flex items-center justify-between gap-2 text-[10.5px]">
          <a
            href={`tel:${hotlinePhone.replace(/[^+\d]/g, '')}`}
            className="inline-flex items-center gap-1.5 font-mono-tabular text-white/90 truncate"
          >
            <Headphones className="w-3 h-3 text-[#F2852A] shrink-0" aria-hidden="true" />
            <span>{lang === 'bn' ? `হটলাইন: ${hotlineDisplay}` : `Hotline: ${hotlineDisplay}`}</span>
          </a>
          {showLanguageToggle && (
            <div className="inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onToggleLang('bn')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                  lang === 'bn' ? 'bg-[#F2852A] text-white' : 'text-white/75'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => onToggleLang('en')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                  lang === 'en' ? 'bg-[#F2852A] text-white' : 'text-white/75'
                }`}
              >
                EN
              </button>
            </div>
          )}
        </div>

        {/* Row 1: Hamburger | Centered Orange Brand | Cart */}
        <div className="px-3.5 h-13 flex items-center justify-between gap-2 border-b border-[#F0EEE8]">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="w-9 h-9 -ml-1 rounded text-[#232930] hover:bg-[#FAF8F3] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>

          <AppLink
            to={{ kind: 'home' }}
            onNavigate={handleNav}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-[5px] bg-[#F2852A] text-white flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="font-editorial text-[19px] font-extrabold tracking-tight text-[#232930]">
              {brandDisplay}
            </span>
          </AppLink>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`${copy.bag} (${formatNumber(cartCount, lang)})`}
            className="relative w-9 h-9 rounded text-[#232930] hover:bg-[#FAF8F3] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-5 h-5" aria-hidden="true" />
            <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#F2852A] text-white text-[9.5px] font-bold font-mono-tabular inline-flex items-center justify-center">
              {formatNumber(cartCount, lang)}
            </span>
          </button>
        </div>

        {/* Row 2: Search Bar */}
        <div className="px-3.5 py-2 bg-[#FAF8F3] border-b border-[#DFDDD6]">
          <form onSubmit={handleSearchSubmit} className="flex items-center">
            <label htmlFor="mobile-header-search" className="sr-only">
              {copy.searchPlaceholder}
            </label>
            <input
              id="mobile-header-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'বই, ইলেকট্রনিক্স বা দেশীয় পণ্য খুঁজুন...'
                  : 'Search books, electronics, pantry...'
              }
              className="flex-1 min-w-0 h-9 px-3 rounded-l-[4px] bg-white border border-[#DFDDD6] focus:border-[#F2852A] text-[13px] text-[#232930] placeholder:text-[#7A7A7A] focus:outline-none"
            />
            <button
              type="submit"
              className="h-9 px-4 rounded-r-[4px] bg-[#F2852A] hover:bg-[#D96F17] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'খুঁজুন' : 'Search'}
            </button>
          </form>
        </div>
      </div>

      {/* Mobile Slide-Down Drawer Menu */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-[#DFDDD6] bg-white px-4 py-4 space-y-3 shadow-lg"
        >
          <div className="space-y-1">
            {categoryBarItems.map((item) => (
              <AppLink
                key={item.key}
                to={item.to}
                onNavigate={handleNav}
                aria-current={item.active ? 'page' : undefined}
                className={`block px-3.5 py-2.5 text-sm font-semibold rounded-[4px] transition-colors ${
                  item.active
                    ? 'bg-[#F2852A] text-white'
                    : 'text-[#232930] hover:bg-[#FAF8F3]'
                }`}
              >
                {item.label}
              </AppLink>
            ))}
          </div>

          <div className="pt-2.5 border-t border-[#ECEAE3] grid grid-cols-2 gap-2 text-xs">
            <AppLink
              to={{ kind: 'track' }}
              onNavigate={handleNav}
              className="flex items-center gap-2 px-3 py-2.5 rounded-[4px] bg-[#FAF8F3] text-[#232930] font-medium"
            >
              <Truck className="w-3.5 h-3.5 text-[#F2852A]" aria-hidden="true" />
              <span>{lang === 'bn' ? 'অর্ডার ট্র্যাক' : 'Track Order'}</span>
            </AppLink>
            <AppLink
              to={{ kind: 'offers' }}
              onNavigate={handleNav}
              className="flex items-center gap-2 px-3 py-2.5 rounded-[4px] bg-[#FAF8F3] text-[#232930] font-medium"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F2852A]" aria-hidden="true" />
              <span>{lang === 'bn' ? 'অফার জোন' : 'Offers'}</span>
            </AppLink>
            <AppLink
              to={{ kind: 'seller' }}
              onNavigate={handleNav}
              className="flex items-center gap-2 px-3 py-2.5 rounded-[4px] bg-[#FAF8F3] text-[#232930] font-medium"
            >
              <Store className="w-3.5 h-3.5 text-[#646464]" aria-hidden="true" />
              <span>{lang === 'bn' ? 'সেলার সেন্টার' : 'Seller'}</span>
            </AppLink>
            <AppLink
              to={{ kind: 'admin', tab: 'dashboard' }}
              onNavigate={handleNav}
              className="flex items-center gap-2 px-3 py-2.5 rounded-[4px] bg-[#F1F3F8] text-[#2D49CE] font-semibold"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'অ্যাডমিন' : 'Admin'}</span>
            </AppLink>
          </div>
        </nav>
      )}
    </header>
  );
}
