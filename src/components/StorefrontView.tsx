import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Layers,
  LayoutGrid,
  List,
  Package,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  getProductType,
  scoreCatalogMatch,
  type Language,
  type ProductRecord,
  type ProductType,
} from '../shared/commerce';
import type { PublicCmsPayload } from '../shared/cms';
import { parseAppRoute, type AppRoute } from '../shared/router';
import { api, type PublicStudioPayload } from '../lib/api';
import { t } from '../i18n/copy';
import { ProductCard as UiProductCard } from '@/components/ui/product-card';
import type { PublicSellerSummary } from '../shared/vendorPerformance';
import {
  buildMainCategorySections,
  selectFeaturedProducts,
  selectNewArrivalProducts,
} from '../shared/homeSections';
import {
  formatCurrencyBdt,
  formatNumber,
  localizeBrandName,
  localizeCtaText,
  localizeDigits,
} from '../shared/localeFormat';
import { AppLink } from './AppLink';
import { BestVendorsCarousel } from './BestVendorsCarousel';
import { CommerceCtaLink } from './CommerceCtaButton';
import {
  HomeFeaturedSection,
  HomeMainCategorySections,
  HomeNewArrivalsSection,
} from './HomeShowcaseSections';
import { MobileProductTile } from './MobileProductTile';
import { ProductCard } from './ProductCard';
import { FlashSaleBanner } from './FlashSaleBanner';
import type { CategorySummary } from './StorefrontSubnav';

interface StorefrontViewProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  products: ProductRecord[];
  allProductsForShelf: ProductRecord[];
  categories: CategorySummary[];
  sellers: PublicSellerSummary[];
  cms: PublicCmsPayload;
  loading: boolean;
  error: string | null;
  sortMode: 'featured' | 'price_asc' | 'price_desc';
  onSortChange: (sort: 'featured' | 'price_asc' | 'price_desc') => void;
  inStockOnly: boolean;
  onInStockChange: (val: boolean) => void;
  onNavigate: (route: AppRoute) => void;
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  onBuyNow: (product: ProductRecord, variantId: string) => void;
  recentlyAddedKey: string | null;
  publicStudio?: PublicStudioPayload | null;
  onApplyPromoCode?: (code: string) => void;
}

type DeptTab = 'all' | ProductType;

export function StorefrontView({
  lang,
  onToggleLang,
  products,
  allProductsForShelf,
  categories,
  sellers,
  cms,
  loading,
  error,
  sortMode,
  onSortChange,
  inStockOnly,
  onInStockChange,
  onNavigate,
  onAddToCart,
  onBuyNow,
  recentlyAddedKey,
  publicStudio,
  onApplyPromoCode,
}: StorefrontViewProps) {
  const copy = t(lang);
  const [slideIdx, setSlideIdx] = useState(0);
  const [deptTab, setDeptTab] = useState<DeptTab>('all');
  const [mobileCategoryKey, setMobileCategoryKey] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogLayout, setCatalogLayout] = useState<'grid' | 'list'>('grid');

  const heroEvents = useMemo(() => {
    const featured = cms.events.filter((ev) => ev.featuredOnHero && ev.image);
    if (featured.length > 0) return featured;
    const withImg = cms.events.filter((ev) => Boolean(ev.image));
    return withImg;
  }, [cms.events]);

  const safeSlideIdx = heroEvents.length > 0 ? slideIdx % heroEvents.length : 0;
  const activeEvent = heroEvents[safeSlideIdx] || null;

  const sellerSlugById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sellers) map.set(s.id, s.slug);
    return map;
  }, [sellers]);

  const showcaseSource = useMemo(
    () => (allProductsForShelf.length > 0 ? allProductsForShelf : products),
    [allProductsForShelf, products]
  );

  const featuredProducts = useMemo(
    () => selectFeaturedProducts(showcaseSource, 5),
    [showcaseSource]
  );

  const newArrivalProducts = useMemo(
    () => selectNewArrivalProducts(showcaseSource, 8),
    [showcaseSource]
  );

  const mainCategorySections = useMemo(
    () => buildMainCategorySections(categories, showcaseSource, 6),
    [categories, showcaseSource]
  );

  const filteredCatalog = useMemo(() => {
    let list = products;
    if (deptTab !== 'all') {
      list = list.filter((p) => getProductType(p) === deptTab);
    }
    const q = searchQuery.trim();
    if (q) {
      list = list
        .map((p) => ({ p, score: scoreCatalogMatch(p, q) }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.p);
    }
    return list;
  }, [products, deptTab, searchQuery]);

  // Mobile circular categories (All + 3 departments + top dynamic catalog categories)
  const mobileCategoryCircles = useMemo(() => {
    const extraIcons = [ShoppingBag, Tag, Layers, Sparkles];
    const base: Array<{ key: string; label: string; icon: typeof LayoutGrid }> = [
      { key: 'all', label: lang === 'bn' ? 'সব' : 'All', icon: LayoutGrid },
      { key: 'type:book', label: lang === 'bn' ? 'বই' : 'Books', icon: BookOpen },
      { key: 'type:digital', label: lang === 'bn' ? 'ডিজিটাল' : 'Digital', icon: Download },
      { key: 'type:physical', label: lang === 'bn' ? 'ফিজিক্যাল' : 'Goods', icon: Package },
    ];
    const dynamicExtras = categories
      .filter((c) => c.slug !== 'common' && c.slug !== 'books' && c.slug !== 'digital')
      .slice(0, 4)
      .map((c, idx) => ({
        key: `cat:${c.slug}`,
        label: lang === 'bn' ? c.nameBn : c.nameEn,
        icon: extraIcons[idx % extraIcons.length],
      }));
    return [...base, ...dynamicExtras];
  }, [categories, lang]);

  const mobileFilteredProducts = useMemo(() => {
    if (mobileCategoryKey === 'all') {
      return featuredProducts.length > 0 ? featuredProducts : products.slice(0, 8);
    }
    if (mobileCategoryKey.startsWith('type:')) {
      const targetType = mobileCategoryKey.slice(5) as ProductType;
      return products.filter((p) => getProductType(p) === targetType);
    }
    if (mobileCategoryKey.startsWith('cat:')) {
      const slug = mobileCategoryKey.slice(4);
      return products.filter((p) => p.categorySlug === slug);
    }
    return products;
  }, [mobileCategoryKey, featuredProducts, products]);

  const activeOffer = useMemo(
    () => cms.offers.find((o) => o.active) || cms.offers[0] || null,
    [cms.offers]
  );

  const publishedPosts = useMemo(
    () => cms.posts.filter((p) => p.status === 'PUBLISHED').slice(0, 6),
    [cms.posts]
  );

  const deptTabs: Array<{ id: DeptTab; label: string }> = [
    { id: 'all', label: lang === 'bn' ? 'সব পণ্য' : 'All' },
    { id: 'book', label: lang === 'bn' ? 'বই' : 'Books' },
    { id: 'digital', label: lang === 'bn' ? 'ডিজিটাল' : 'Digital' },
    { id: 'physical', label: lang === 'bn' ? 'ফিজিক্যাল' : 'Physical' },
  ];

  const studioSections = publicStudio?.studio?.sections ?? [];
  const isSectionVisible = (type: string) => {
    const match = studioSections.find((s) => s.type === type);
    return match ? match.visible : true;
  };
  const reusableBlocks = publicStudio?.studio?.reusableBlocks ?? [];

  return (
    <main id="top" className="bg-[#FAF8F3] pb-24 md:pb-20 overflow-x-clip">
      {/* =================================================================== */}
      {/* MOBILE STOREFRONT (HelloSquare Warm Ivory Canvas < md)              */}
      {/* =================================================================== */}
      <div className="md:hidden px-3.5 pt-3 space-y-5">
        {/* 1. Compact Greeting */}
        <section className="min-w-0 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11.5px] font-semibold text-[#F2852A] uppercase tracking-wide">
              {lang === 'bn' ? 'বাহারি-মার্ট শপ' : 'BahariMart Store'}
            </p>
            <h1 className="font-editorial text-[20px] font-bold tracking-tight text-[#232930] leading-tight mt-0.5">
              {lang === 'bn' ? 'আজ কী সংগ্রহ করবেন?' : 'What are you picking today?'}
            </h1>
          </div>
          <AppLink
            to={{ kind: 'offers' }}
            onNavigate={onNavigate}
            className="px-3 py-1.5 rounded-[4px] bg-[#FEF3E8] border border-[#F2852A]/40 text-[#D96F17] text-[11px] font-bold whitespace-nowrap shrink-0"
          >
            {lang === 'bn' ? 'অফার জোন' : 'Offer Zone'}
          </AppLink>
        </section>

        {/* 1B. Live Seasonal Countdown Flash Sale Banner (Eid & Pohela Boishakh) */}
        {isSectionVisible('flash-sale') && (
          <FlashSaleBanner
            lang={lang}
            events={cms.events}
            offers={cms.offers}
            onNavigate={onNavigate}
            onApplyPromoCode={onApplyPromoCode}
            variant="mobile"
          />
        )}

        {/* 2. Rounded-3xl Campaign Hero Banner Card (Ascenda signature) */}
        <section aria-label={lang === 'bn' ? 'ফিচার্ড ব্যানার' : 'Featured campaign'}>
          <div className="relative h-[212px] w-full rounded-[24px] overflow-hidden bg-[#1C2E3F] shadow-[0_10px_28px_rgba(24,24,27,0.12)]">
            {activeEvent?.image ? (
              <img
                src={activeEvent.image}
                alt={activeEvent.imageAlt || activeEvent.titleEn}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#1C2E3F] via-[#243B50] to-[#12202D]" />
            )}

            {/* Measured dark scrim ensuring WCAG AA readability */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0F1B26]/92 via-[#0F1B26]/65 to-[#0F1B26]/15 pointer-events-none" />

            <div className="absolute inset-0 p-5 flex flex-col justify-between">
              <div className="space-y-1.5 max-w-[86%]">
                <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-[#F08A55]">
                  {activeEvent
                    ? lang === 'bn'
                      ? 'নতুন সংগ্রহ'
                      : 'JUST LANDED'
                    : lang === 'bn'
                      ? 'নির্বাচিত কালেকশন'
                      : 'CURATED SHOP'}
                </p>
                <h2
                  className="font-editorial text-[19px] font-bold text-white leading-[1.24] line-clamp-2"
                  style={{ textWrap: 'balance' }}
                >
                  {activeEvent
                    ? lang === 'bn'
                      ? activeEvent.titleBn
                      : activeEvent.titleEn
                    : lang === 'bn'
                      ? 'সেরা বই ও খাঁটি দেশীয় পণ্য'
                      : 'Curated books & everyday goods'}
                </h2>
                {activeEvent && (
                  <p className="text-[11.5px] text-zinc-200/90 line-clamp-1">
                    {lang === 'bn' ? activeEvent.dateLabelBn : activeEvent.dateLabelEn}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <CommerceCtaLink
                  variant="shop"
                  size="sm"
                  to={{ kind: 'shop' }}
                  onNavigate={onNavigate}
                >
                  <span>{lang === 'bn' ? 'সংগ্রহ দেখুন' : 'Shop Now'}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </CommerceCtaLink>

                {heroEvents.length > 1 && (
                  <div className="flex items-center gap-1.5" role="group" aria-label="Banner slides">
                    {heroEvents.map((ev, idx) => {
                      const active = idx === safeSlideIdx;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSlideIdx(idx)}
                          aria-label={`Slide ${idx + 1}`}
                          aria-pressed={active}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            active ? 'w-5 bg-white' : 'w-1.5 bg-white/45'
                          }`}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 3. HelloSquare Rounded-Square Category Strip (Mobile) */}
        <section aria-label={lang === 'bn' ? 'বিভাগ সমূহ' : 'Categories'}>
          <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 py-0.5">
            {mobileCategoryCircles.map((cat) => {
              const Icon = cat.icon;
              const isActive = mobileCategoryKey === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setMobileCategoryKey(cat.key)}
                  aria-pressed={isActive}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] cursor-pointer group"
                >
                  <span
                    className={`w-14 h-14 rounded-[8px] flex items-center justify-center transition-all duration-150 active:scale-95 ${
                      isActive
                        ? 'bg-[#F2852A] text-white shadow-[0_6px_16px_rgba(242,133,42,0.28)]'
                        : 'bg-white text-[#232930] border border-[#DFDDD6] group-hover:border-[#F2852A]'
                    }`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span
                    className={`text-[11px] leading-tight text-center truncate w-full ${
                      isActive ? 'font-bold text-[#F2852A]' : 'font-medium text-[#232930]'
                    }`}
                  >
                    {cat.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 4. Mobile Editorial Showcases (when 'All' selected) OR Filtered Grid */}
        {mobileCategoryKey !== 'all' ? (
          <section
            aria-label={mobileCategoryCircles.find((c) => c.key === mobileCategoryKey)?.label}
            className="space-y-3.5"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-editorial text-[19px] font-bold tracking-tight text-zinc-900">
                {mobileCategoryCircles.find((c) => c.key === mobileCategoryKey)?.label}
              </h2>
              <button
                type="button"
                onClick={() => setMobileCategoryKey('all')}
                className="inline-flex items-center gap-0.5 text-[12.5px] font-semibold text-[#1C2E3F] cursor-pointer"
              >
                <span>{lang === 'bn' ? 'সব সেকশন দেখুন' : 'Show all'}</span>
              </button>
            </div>

            {error && <UiProductCard error={error} />}

            {loading ? (
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
                {[1, 2, 3, 4].map((idx) => (
                  <div key={idx} className="space-y-2">
                    <div className="aspect-[4/4.2] rounded-[20px] bg-[#E8E6DE] animate-pulse" />
                    <div className="h-3.5 w-3/4 rounded bg-[#E8E6DE] animate-pulse" />
                    <div className="h-3.5 w-1/2 rounded bg-[#E8E6DE] animate-pulse" />
                  </div>
                ))}
              </div>
            ) : mobileFilteredProducts.length === 0 ? (
              <div className="bg-white rounded-[20px] border border-zinc-200/70 p-6 text-center space-y-2.5">
                <p className="text-sm font-semibold text-zinc-900">{copy.noResultsTitle}</p>
                <button
                  type="button"
                  onClick={() => setMobileCategoryKey('all')}
                  className="h-9 px-4 rounded-full bg-[#1C2E3F] text-white text-xs font-semibold cursor-pointer"
                >
                  {copy.resetFilters}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
                {mobileFilteredProducts.slice(0, 8).map((product) => (
                  <MobileProductTile
                    key={product.id}
                    product={product}
                    lang={lang}
                    recentlyAddedKey={recentlyAddedKey}
                    onNavigate={onNavigate}
                    onAddToCart={onAddToCart}
                    onBuyNow={onBuyNow}
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          <div className="space-y-7">
            {error && <UiProductCard error={error} />}

            {loading ? (
              <div className="space-y-4">
                <div className="aspect-[16/10] rounded-[22px] bg-[#E8E6DE] animate-pulse" />
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="aspect-[4/4.2] rounded-[20px] bg-[#E8E6DE] animate-pulse" />
                  <div className="aspect-[4/4.2] rounded-[20px] bg-[#E8E6DE] animate-pulse" />
                </div>
              </div>
            ) : (
              <>
                <HomeFeaturedSection
                  products={featuredProducts}
                  lang={lang}
                  sellerSlugById={sellerSlugById}
                  recentlyAddedKey={recentlyAddedKey}
                  onNavigate={onNavigate}
                  onAddToCart={onAddToCart}
                  onBuyNow={onBuyNow}
                  variant="mobile"
                />

                <HomeNewArrivalsSection
                  products={newArrivalProducts}
                  lang={lang}
                  sellerSlugById={sellerSlugById}
                  recentlyAddedKey={recentlyAddedKey}
                  onNavigate={onNavigate}
                  onAddToCart={onAddToCart}
                  onBuyNow={onBuyNow}
                  variant="mobile"
                />

                {sellers.length > 0 && (
                  <BestVendorsCarousel
                    sellers={sellers}
                    lang={lang}
                    onNavigate={onNavigate}
                    variant="mobile"
                  />
                )}

                <HomeMainCategorySections
                  sections={mainCategorySections}
                  lang={lang}
                  sellerSlugById={sellerSlugById}
                  recentlyAddedKey={recentlyAddedKey}
                  onNavigate={onNavigate}
                  onAddToCart={onAddToCart}
                  onBuyNow={onBuyNow}
                  variant="mobile"
                />
              </>
            )}
          </div>
        )}

        {/* 5. Promo / Offer Callout Card (Dynamic from live CMS offers) */}
        <section aria-label={lang === 'bn' ? 'বিশেষ অফার' : 'Featured offer'}>
          <AppLink
            to={{ kind: 'offers' }}
            onNavigate={onNavigate}
            className="bg-white rounded-[22px] p-4 border border-zinc-200/70 shadow-2xs flex items-center gap-3.5 active:scale-[0.99] transition-transform"
          >
            <span className="w-11 h-11 rounded-full bg-[#F8EAE2] text-[#B45324] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-bold text-zinc-900 leading-snug line-clamp-1">
                {activeOffer
                  ? lang === 'bn'
                    ? activeOffer.titleBn
                    : activeOffer.titleEn
                  : lang === 'bn'
                    ? 'চলমান অফার ও প্রোমো কোড'
                    : 'Active deals & promo codes'}
              </p>
              <p className="text-xs text-zinc-500 mt-0.5 line-clamp-1">
                {activeOffer
                  ? `${lang === 'bn' ? 'কোড:' : 'Code:'} ${activeOffer.code} · ${
                      activeOffer.discountType === 'PERCENT'
                        ? `${formatNumber(activeOffer.discountValue, lang)}%`
                        : formatCurrencyBdt(activeOffer.discountValue, lang)
                    } ${lang === 'bn' ? 'ছাড়' : 'OFF'}`
                  : lang === 'bn'
                    ? 'চেকআউটে প্রোমো কোড ব্যবহার করে সাশ্রয় করুন'
                    : 'Apply live discount codes directly at checkout'}
              </p>
            </div>

            <span
              aria-hidden="true"
              className="w-10 h-10 rounded-full bg-[#1C2E3F] text-white flex items-center justify-center shrink-0"
            >
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </AppLink>
        </section>

        {/* 6. From the Journal Horizontal Rail (Dynamic from live CMS posts) */}
        {publishedPosts.length > 0 && (
          <section aria-label={lang === 'bn' ? 'ব্লগ ও গাইড' : 'From the journal'} className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-editorial text-[19px] font-bold tracking-tight text-zinc-900">
                {lang === 'bn' ? 'ব্লগ ও গাইড' : 'From the journal'}
              </h2>
              <AppLink
                to={{ kind: 'blog' }}
                onNavigate={onNavigate}
                className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-[#1C2E3F] hover:text-zinc-900 shrink-0"
              >
                <span>{lang === 'bn' ? 'সব দেখুন' : 'See all'}</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </AppLink>
            </div>

            <div className="flex gap-3.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
              {publishedPosts.map((post) => {
                const bodyWords = (lang === 'bn' ? post.contentBn : post.contentEn)
                  .trim()
                  .split(/\s+/)
                  .filter(Boolean).length;
                const readMinutes = Math.max(1, Math.round(bodyWords / 180));
                return (
                  <AppLink
                    key={post.id}
                    to={{ kind: 'post', slug: post.slug }}
                    onNavigate={onNavigate}
                    className="w-[248px] shrink-0 bg-white rounded-[20px] overflow-hidden border border-zinc-200/70 shadow-2xs flex flex-col active:scale-[0.99] transition-transform"
                  >
                    <div className="h-[124px] w-full bg-[#ECEAE2] overflow-hidden">
                      {post.coverImage ? (
                        <img
                          src={post.coverImage}
                          alt={lang === 'bn' ? post.titleBn : post.titleEn}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#1C2E3F] to-zinc-800 p-4 flex items-end">
                          <span className="font-editorial text-sm font-bold text-white/90 line-clamp-2">
                            {lang === 'bn' ? post.titleBn : post.titleEn}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="p-3.5 space-y-1">
                      <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#B45324] truncate">
                        {localizeDigits(post.authorName, lang)} · {formatNumber(readMinutes, lang)}{' '}
                        {lang === 'bn' ? 'মিনিট' : 'MIN'}
                      </p>
                      <h3 className="text-[14px] font-bold text-zinc-900 leading-snug line-clamp-2">
                        {lang === 'bn' ? post.titleBn : post.titleEn}
                      </h3>
                    </div>
                  </AppLink>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* =================================================================== */}
      {/* DESKTOP STOREFRONT (HelloSquare Warm Ivory #FAF8F3 Architecture)    */}
      {/* =================================================================== */}
      <div className="hidden md:block max-w-[1280px] mx-auto px-6 pt-5 space-y-10">
        {/* TOP STRIP: Live Seasonal Countdown Flash Sale Banner */}
        {isSectionVisible('flash-sale') && (
          <FlashSaleBanner
            lang={lang}
            events={cms.events}
            offers={cms.offers}
            onNavigate={onNavigate}
            onApplyPromoCode={onApplyPromoCode}
            variant="desktop"
          />
        )}

        {/* SECTION 1: HelloSquare Split Hero Banner (8-col Carousel + 4-col Secondary Promo Card) */}
        {isSectionVisible('hero') && (
          <section
            aria-label={lang === 'bn' ? 'হোমপেজ হিরো' : 'Featured collection'}
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
          >
            {/* Primary 8-col Carousel */}
            <div className="lg:col-span-8 relative h-[340px] lg:h-[372px] rounded-[6px] overflow-hidden bg-[#05211F] border border-[#DFDDD6] group">
              {activeEvent?.image ? (
                <img
                  src={activeEvent.image}
                  alt={activeEvent.imageAlt || activeEvent.titleEn}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-opacity duration-300"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#05211F] via-[#0D5652] to-[#05211F]" />
              )}

              <div className="absolute inset-0 bg-gradient-to-r from-[#05211F]/92 via-[#05211F]/65 to-transparent pointer-events-none" />

              <div className="absolute inset-0 px-14 py-8 lg:px-16 lg:py-10 flex flex-col justify-between max-w-[78%]">
                <div className="space-y-3">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] bg-[#F2852A] text-white text-[11px] font-bold uppercase tracking-wider">
                    {activeEvent
                      ? lang === 'bn'
                        ? activeEvent.dateLabelBn || 'স্পেশাল ক্যাম্পেইন'
                        : activeEvent.dateLabelEn || 'Featured Campaign'
                      : lang === 'bn'
                        ? 'বই · ডিজিটাল · দেশীয় পণ্য'
                        : 'Books · Digital · Essentials'}
                  </span>

                  <h1
                    className="font-editorial text-3xl lg:text-[2.35rem] font-bold tracking-tight text-white leading-[1.18]"
                    style={{ textWrap: 'balance' }}
                  >
                    {activeEvent
                      ? lang === 'bn'
                        ? activeEvent.titleBn
                        : activeEvent.titleEn
                      : lang === 'bn'
                        ? 'নির্বাচিত বই ও খাঁটি দেশীয় পণ্যের আধুনিক শপ'
                        : 'Curated books, digital files, and everyday essentials'}
                  </h1>

                  <p className="text-sm text-white/85 line-clamp-2 max-w-md">
                    {activeEvent
                      ? lang === 'bn'
                        ? activeEvent.descBn || 'দেশজুড়ে দ্রুত ডেলিভারি ও যাচাইকৃত বিক্রেতা।'
                        : activeEvent.descEn || 'Nationwide fast delivery with verified sellers across Bangladesh.'
                      : lang === 'bn'
                        ? 'সারা বাংলাদেশে ক্যাশ অন ডেলিভারি ও নিরাপদ অনলাইন পেমেন্ট সুবিধা।'
                        : 'Cash on Delivery across Bangladesh with verified vendors and instant checkout.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <CommerceCtaLink
                    variant="shop"
                    size="md"
                    to={{ kind: 'shop' }}
                    onNavigate={onNavigate}
                  >
                    <span>{lang === 'bn' ? 'এখনই শপিং করুন' : 'Shop Now'}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </CommerceCtaLink>

                  <AppLink
                    to={activeEvent ? { kind: 'event', slug: activeEvent.slug } : { kind: 'offers' }}
                    onNavigate={onNavigate}
                    className="inline-flex items-center gap-1.5 h-10 px-4 rounded-[4px] bg-white/12 hover:bg-white/20 text-white border border-white/25 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <span>
                      {activeEvent
                        ? lang === 'bn'
                          ? 'ক্যাম্পেইন দেখুন'
                          : 'View Campaign'
                        : lang === 'bn'
                          ? 'অফার জোন'
                          : 'Offer Zone'}
                    </span>
                  </AppLink>
                </div>
              </div>

              {/* Left / Right Carousel Arrows & Dots */}
              {heroEvents.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous slide"
                    onClick={() =>
                      setSlideIdx((prev) => (prev - 1 + heroEvents.length) % heroEvents.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-[#F2852A] text-[#232930] hover:text-white flex items-center justify-center shadow-md transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next slide"
                    onClick={() => setSlideIdx((prev) => (prev + 1) % heroEvents.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-[#F2852A] text-[#232930] hover:text-white flex items-center justify-center shadow-md transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-4 right-5 flex items-center gap-1.5">
                    {heroEvents.map((ev, idx) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setSlideIdx(idx)}
                        aria-label={`Slide ${idx + 1}`}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          idx === safeSlideIdx ? 'w-6 bg-[#F2852A]' : 'w-2 bg-white/55 hover:bg-white'
                        }`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Secondary 4-col Promo Card (HelloSquare right hero spotlight) */}
            <div className="lg:col-span-4 rounded-[6px] border border-[#DFDDD6] bg-white p-6 flex flex-col justify-between gap-4 relative overflow-hidden">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] bg-[#FEF3E8] text-[#D96F17] text-[11px] font-bold uppercase tracking-wider">
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    {lang === 'bn' ? 'অফার জোন' : 'Deal Spotlight'}
                  </span>
                  {activeOffer && (
                    <span className="px-2 py-0.5 rounded-[3px] bg-[#32B97E] text-white text-[11px] font-bold font-mono-tabular">
                      {activeOffer.discountType === 'PERCENT'
                        ? `${formatNumber(activeOffer.discountValue, lang)}% OFF`
                        : `${formatCurrencyBdt(activeOffer.discountValue, lang)} OFF`}
                    </span>
                  )}
                </div>

                <h2 className="font-editorial text-xl font-bold text-[#232930] leading-snug">
                  {activeOffer
                    ? lang === 'bn'
                      ? activeOffer.titleBn
                      : activeOffer.titleEn
                    : lang === 'bn'
                      ? 'প্রোমো কোডে বিশেষ ছাড় ও কম্বো অফার'
                      : 'Exclusive Promo Codes & Bundle Savings'}
                </h2>

                <p className="text-xs text-[#646464] leading-relaxed">
                  {activeOffer
                    ? lang === 'bn'
                      ? activeOffer.descriptionBn || 'চেকআউটে কোডটি ব্যবহার করে তাৎক্ষণিক ছাড় উপভোগ করুন।'
                      : activeOffer.descriptionEn || 'Apply this verified code at checkout for instant savings.'
                    : lang === 'bn'
                      ? 'ঢাকায় ২৪ ঘণ্টায় এবং সারাদেশে ৪৮-৭২ ঘণ্টায় নিরাপদ হোম ডেলিভারি।'
                      : 'Fast 24h Dhaka Metro & 48-72h nationwide home delivery with Cash on Delivery.'}
                </p>

                {activeOffer && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-[4px] bg-[#FAF8F3] border border-dashed border-[#F2852A]">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#646464]">
                        {lang === 'bn' ? 'কুপন কোড' : 'Coupon Code'}
                      </p>
                      <p className="font-mono-tabular text-sm font-bold text-[#232930]">
                        {activeOffer.code}
                      </p>
                    </div>
                    {onApplyPromoCode && (
                      <button
                        type="button"
                        onClick={() => onApplyPromoCode(activeOffer.code)}
                        className="px-3 py-1.5 rounded-[4px] bg-[#F2852A] hover:bg-[#D96F17] text-white text-xs font-semibold cursor-pointer"
                      >
                        {lang === 'bn' ? 'প্রয়োগ করুন' : 'Claim'}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#ECEAE3] grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-[4px] bg-[#FAF8F3] p-2.5">
                  <p className="font-bold text-[#232930]">
                    {lang === 'bn' ? 'ক্যাশ অন ডেলিভারি' : 'Cash on Delivery'}
                  </p>
                  <p className="text-[#646464] mt-0.5">
                    {lang === 'bn' ? '৬৪ জেলায় ডেলিভারি' : 'All 64 Districts'}
                  </p>
                </div>
                <div className="rounded-[4px] bg-[#FAF8F3] p-2.5">
                  <p className="font-bold text-[#232930]">
                    {lang === 'bn' ? '১০০% আসল পণ্য' : '100% Authentic'}
                  </p>
                  <p className="text-[#646464] mt-0.5">
                    {lang === 'bn' ? 'যাচাইকৃত বিক্রেতা' : 'Verified Sellers'}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* SECTION 1B: HelloSquare Centered Featured Categories Strip */}
        {categories.length > 0 && (
          <section aria-label={lang === 'bn' ? 'জনপ্রিয় ক্যাটাগরি' : 'Featured Categories'} className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 hidden sm:block h-px bg-[#DFDDD6]" />
              <h2 className="font-editorial text-xl font-bold text-[#232930] tracking-tight text-center">
                {lang === 'bn' ? 'জনপ্রিয় ক্যাটাগরি' : 'Featured Categories'}
              </h2>
              <div className="flex-1 hidden sm:block h-px bg-[#DFDDD6]" />
            </div>

            <div className="grid grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3">
              {categories
                .filter((c) => c.slug && c.slug !== 'common')
                .slice(0, 8)
                .map((cat) => {
                  const sampleProduct = showcaseSource.find(
                    (p) => p.categorySlug === cat.slug && p.imageUrl
                  );
                  return (
                    <AppLink
                      key={cat.slug}
                      to={{ kind: 'category', slug: cat.slug }}
                      onNavigate={onNavigate}
                      className="group bg-white rounded-[6px] border border-[#DFDDD6] hover:border-[#F2852A] p-3 flex flex-col items-center text-center gap-2 transition-all hover:shadow-sm"
                    >
                      <div className="w-16 h-16 rounded-[6px] bg-[#FAF8F3] overflow-hidden border border-[#ECEAE3] flex items-center justify-center">
                        {sampleProduct?.imageUrl ? (
                          <img
                            src={sampleProduct.imageUrl}
                            alt={lang === 'bn' ? cat.nameBn : cat.nameEn}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        ) : (
                          <Package className="w-6 h-6 text-[#F2852A]" aria-hidden="true" />
                        )}
                      </div>
                      <span className="text-xs font-semibold text-[#232930] group-hover:text-[#F2852A] line-clamp-1">
                        {lang === 'bn' ? cat.nameBn : cat.nameEn}
                      </span>
                      <span className="text-[10.5px] text-[#646464] font-mono-tabular">
                        {formatNumber(cat.count, lang)} {lang === 'bn' ? 'পণ্য' : 'items'}
                      </span>
                    </AppLink>
                  );
                })}
            </div>
          </section>
        )}

        {/* SECTION 2A: Featured Products — Asymmetric Editorial Bento Showcase */}
        {isSectionVisible('spotlight-shelf') && featuredProducts.length > 0 && (
          <HomeFeaturedSection
            products={featuredProducts}
            lang={lang}
            sellerSlugById={sellerSlugById}
            recentlyAddedKey={recentlyAddedKey}
            onNavigate={onNavigate}
            onAddToCart={onAddToCart}
            onBuyNow={onBuyNow}
            variant="desktop"
          />
        )}

        {/* SECTION 2B: New Arrivals — Deep Ink Architectural Runway Carousel */}
        {newArrivalProducts.length > 0 && (
          <HomeNewArrivalsSection
            products={newArrivalProducts}
            lang={lang}
            sellerSlugById={sellerSlugById}
            recentlyAddedKey={recentlyAddedKey}
            onNavigate={onNavigate}
            onAddToCart={onAddToCart}
            onBuyNow={onBuyNow}
            variant="desktop"
          />
        )}

        {/* SECTION 2C: Best Performing Vendors Card Carousel (Desktop) */}
        {sellers.length > 0 && (
          <BestVendorsCarousel
            sellers={sellers}
            lang={lang}
            onNavigate={onNavigate}
            variant="desktop"
          />
        )}

        {/* SECTION 2D: Main Category Sections — Distinct Layout Architecture Per Category */}
        {mainCategorySections.length > 0 && (
          <HomeMainCategorySections
            sections={mainCategorySections}
            lang={lang}
            sellerSlugById={sellerSlugById}
            recentlyAddedKey={recentlyAddedKey}
            onNavigate={onNavigate}
            onAddToCart={onAddToCart}
            onBuyNow={onBuyNow}
            variant="desktop"
          />
        )}

        {/* SECTION 3: Interactive Filterable Catalog */}
        <section id="marketplace-catalog" className="space-y-6">
          <div className="flex flex-col gap-4 pb-4 border-b border-zinc-200/80">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-editorial text-2xl font-bold tracking-tight text-zinc-900">
                {lang === 'bn' ? 'সকল পণ্য' : 'Catalog'}
              </h2>
              <p className="text-xs text-zinc-500 font-mono-tabular">
                {loading
                  ? lang === 'bn'
                    ? 'লোড হচ্ছে...'
                    : 'Loading...'
                  : lang === 'bn'
                    ? `${formatNumber(filteredCatalog.length, 'bn')}টি পণ্য`
                    : `${formatNumber(filteredCatalog.length, 'en')} items`}
              </p>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label={lang === 'bn' ? 'বিভাগ ফিল্টার' : 'Filter by department'}
                className="inline-flex items-center p-1 bg-zinc-100 border border-zinc-200/80 rounded-xl self-start overflow-x-auto max-w-full"
              >
                {deptTabs.map((tab) => {
                  const active = deptTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setDeptTab(tab.id)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (searchQuery.trim()) {
                      void api.trackTelemetry('search', searchQuery.trim());
                      onNavigate({ kind: 'search', query: searchQuery.trim() });
                    }
                  }}
                  className="relative w-60"
                >
                  <label htmlFor="home-catalog-search" className="sr-only">
                    {copy.searchPlaceholder}
                  </label>
                  <Search
                    className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="home-catalog-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={lang === 'bn' ? 'পণ্য খুঁজুন...' : 'Search products...'}
                    className="w-full h-9 pl-8 pr-7 bg-white border border-zinc-200 focus:border-zinc-900 rounded-lg text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-zinc-900 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </form>

                <label className="inline-flex items-center gap-2 h-9 px-3 bg-white border border-zinc-200 rounded-lg text-xs font-medium text-zinc-700 cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => onInStockChange(e.target.checked)}
                    className="w-3.5 h-3.5 accent-zinc-900 rounded cursor-pointer"
                  />
                  <span>{copy.inStockOnly}</span>
                </label>

                <div className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                  <label htmlFor="catalog-sort" className="sr-only">
                    Sort catalog
                  </label>
                  <select
                    id="catalog-sort"
                    value={sortMode}
                    onChange={(e) =>
                      onSortChange(e.target.value as 'featured' | 'price_asc' | 'price_desc')
                    }
                    className="h-9 px-3 bg-white border border-zinc-200 focus:border-zinc-900 rounded-lg text-xs font-medium text-zinc-900 focus:outline-none cursor-pointer"
                  >
                    <option value="featured">{copy.sortFeatured}</option>
                    <option value="price_asc">{copy.sortPriceAsc}</option>
                    <option value="price_desc">{copy.sortPriceDesc}</option>
                  </select>
                </div>

                <div
                  role="group"
                  aria-label={lang === 'bn' ? 'ভিউ লেআউট' : 'View layout'}
                  className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-100 p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setCatalogLayout('grid')}
                    aria-pressed={catalogLayout === 'grid'}
                    aria-label={lang === 'bn' ? 'গ্রিড ভিউ' : 'Grid view'}
                    className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                      catalogLayout === 'grid'
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogLayout('list')}
                    aria-pressed={catalogLayout === 'list'}
                    aria-label={lang === 'bn' ? 'লিস্ট ভিউ' : 'List view'}
                    className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                      catalogLayout === 'list'
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {error && <UiProductCard error={error} />}

          {loading ? (
            <div
              className={
                catalogLayout === 'list'
                  ? 'grid grid-cols-1 lg:grid-cols-2 gap-5'
                  : 'grid grid-cols-2 lg:grid-cols-4 gap-6'
              }
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
                <UiProductCard key={idx} loading layout={catalogLayout} />
              ))}
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="bg-white border border-zinc-200/80 rounded-2xl p-12 text-center space-y-3">
              <p className="font-editorial text-lg font-semibold text-zinc-900">
                {copy.noResultsTitle}
              </p>
              <button
                type="button"
                onClick={() => {
                  setDeptTab('all');
                  setSearchQuery('');
                  onInStockChange(false);
                }}
                className="inline-flex items-center px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
              >
                {copy.resetFilters}
              </button>
            </div>
          ) : (
            <div
              className={
                catalogLayout === 'list'
                  ? 'grid grid-cols-1 lg:grid-cols-2 gap-5'
                  : 'grid grid-cols-2 lg:grid-cols-4 gap-6'
              }
            >
              {filteredCatalog.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  sellerSlug={sellerSlugById.get(product.sellerId)}
                  lang={lang}
                  layout={catalogLayout}
                  recentlyAddedKey={recentlyAddedKey}
                  onNavigate={onNavigate}
                  onAddToCart={onAddToCart}
                  onBuyNow={onBuyNow}
                />
              ))}
            </div>
          )}
        </section>

        {/* SECTION 4: Studio Reusable Component Blocks */}
        {reusableBlocks.length > 0 && (
          <section aria-label="Featured guarantees" className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reusableBlocks.slice(0, 2).map((blk) => (
              <div
                key={blk.id}
                className={`rounded-2xl p-6 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  blk.tone === 'dark'
                    ? 'bg-zinc-900 border-zinc-800 text-white'
                    : blk.tone === 'warm'
                      ? 'bg-[#FBF8F3] border-[#E8E2D5] text-zinc-900'
                      : 'bg-white border-zinc-200/80 text-zinc-900'
                }`}
              >
                <div className="space-y-1">
                  <h3 className="font-editorial text-base font-bold">
                    {lang === 'bn' ? blk.headingBn : blk.headingEn}
                  </h3>
                  <p className={`text-xs ${blk.tone === 'dark' ? 'text-zinc-300' : 'text-zinc-500'}`}>
                    {lang === 'bn' ? blk.bodyBn : blk.bodyEn}
                  </p>
                </div>
                {blk.ctaLabel && blk.ctaHref && (
                  <AppLink
                    to={parseAppRoute(blk.ctaHref)}
                    onNavigate={onNavigate}
                    className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                      blk.tone === 'dark'
                        ? 'bg-white text-zinc-900 hover:bg-zinc-100'
                        : 'bg-zinc-900 text-white hover:bg-zinc-800'
                    }`}
                  >
                    {localizeCtaText(blk.ctaLabel, lang)}
                  </AppLink>
                )}
              </div>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
