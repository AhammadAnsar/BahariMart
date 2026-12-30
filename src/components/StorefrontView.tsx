import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Layers,
  LayoutGrid,
  List,
  Package,
  ShieldCheck,
  Sparkles,
  Tag,
  Truck,
} from 'lucide-react';
import {
  getProductType,
  type Language,
  type ProductRecord,
  type ProductType,
} from '../shared/commerce';
import type { PublicCmsPayload } from '../shared/cms';
import { loadRecentlyViewedIds } from '../shared/recentlyViewed';
import type { AppRoute } from '../shared/router';
import type { PublicStudioPayload } from '../lib/api';
import type { PublicSellerSummary } from '../shared/vendorPerformance';
import {
  buildMainCategorySections,
  selectFeaturedProducts,
  selectNewArrivalProducts,
} from '../shared/homeSections';
import {
  formatCurrencyBdt,
  formatNumber,
  localizeCtaText,
} from '../shared/localeFormat';
import { AppLink } from './AppLink';
import { BestVendorsCarousel } from './BestVendorsCarousel';
import { CommerceCtaLink } from './CommerceCtaButton';
import { FlashSaleBanner } from './FlashSaleBanner';
import {
  HomeFeaturedSection,
  HomeMainCategorySections,
  HomeNewArrivalsSection,
} from './HomeShowcaseSections';
import { MobileProductTile } from './MobileProductTile';
import { ProductCard } from './ProductCard';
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
  const [slideIdx, setSlideIdx] = useState(0);
  const [deptTab, setDeptTab] = useState<DeptTab>('all');
  const [catalogLayout, setCatalogLayout] = useState<'grid' | 'list'>('grid');
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    setRecentIds(loadRecentlyViewedIds());
  }, []);

  const heroEvents = useMemo(() => {
    const now = Date.now();
    const live = cms.events.filter(
      (ev) => !ev.endsAt || new Date(ev.endsAt).getTime() > now
    );
    const featured = live.filter((ev) => ev.featuredOnHero && ev.image);
    if (featured.length > 0) return featured;
    return live.filter((ev) => Boolean(ev.image));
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

  // Strictly active & non-expired offers only (zero fallback to inactive offers)
  const activeOffer = useMemo(() => {
    const now = Date.now();
    return (
      cms.offers.find(
        (o) =>
          o.active &&
          (!o.startsAt || new Date(o.startsAt).getTime() <= now) &&
          (!o.endsAt || new Date(o.endsAt).getTime() > now)
      ) || null
    );
  }, [cms.offers]);

  const recentlyViewedProducts = useMemo(() => {
    if (recentIds.length === 0 || showcaseSource.length === 0) return [];
    const byId = new Map(showcaseSource.map((p) => [p.id, p]));
    return recentIds
      .map((id) => byId.get(id))
      .filter((p): p is ProductRecord => Boolean(p))
      .slice(0, 4);
  }, [recentIds, showcaseSource]);

  const filteredCatalog = useMemo(() => {
    let list = products;
    if (deptTab !== 'all') {
      list = list.filter((p) => getProductType(p) === deptTab);
    }
    return list;
  }, [products, deptTab]);

  const visualCategories = useMemo(() => {
    const visible = categories.filter((c) => c.slug && c.slug !== 'common');
    const topLevel = visible.filter((c) => !c.parentId);
    const subCategories = visible.filter((c) => Boolean(c.parentId));
    return [...topLevel, ...subCategories].slice(0, 24);
  }, [categories]);

  const publishedPosts = useMemo(
    () => cms.posts.filter((p) => p.status === 'PUBLISHED').slice(0, 3),
    [cms.posts]
  );

  const studioSections = publicStudio?.studio?.sections ?? [];
  const isSectionVisible = (type: string) => {
    const match = studioSections.find((s) => s.type === type);
    return match ? match.visible : true;
  };

  const deptTabs: Array<{ id: DeptTab; label: string }> = [
    { id: 'all', label: lang === 'bn' ? 'সব পণ্য' : 'All' },
    { id: 'physical', label: lang === 'bn' ? 'ফিজিক্যাল' : 'Physical' },
    { id: 'book', label: lang === 'bn' ? 'বই ও ই-বুক' : 'Books' },
    { id: 'digital', label: lang === 'bn' ? 'ডিজিটাল' : 'Digital' },
  ];

  const heroTitle =
    activeEvent
      ? lang === 'bn'
        ? activeEvent.titleBn
        : activeEvent.titleEn
      : lang === 'bn'
        ? 'বাংলাদেশের যাচাইকৃত বিক্রেতা, খাঁটি পণ্য ও বই — এক নির্ভরযোগ্য শপে'
        : 'Verified Bangladeshi sellers, authentic pantry goods, and books in one place';

  const heroDesc =
    activeEvent
      ? lang === 'bn'
        ? activeEvent.descBn
        : activeEvent.descEn
      : lang === 'bn'
        ? '৬৪ জেলায় দ্রুত হোম ডেলিভারি, ক্যাশ অন ডেলিভারি, বিকাশ/নগদ এবং ডিজিটাল পণ্যে তাৎক্ষণিক ডাউনলোড।'
        : 'Fast 64-district delivery, Cash on Delivery, bKash/Nagad checkout, and instant downloads on digital goods.';

  return (
    <main id="top" className="bg-[#FAFAF8] pb-24 md:pb-20 overflow-x-clip">
      <div className="max-w-[1280px] mx-auto px-3.5 sm:px-6 pt-4 md:pt-6 space-y-8 md:space-y-12">
        {/* 1. Editorial Campaign Hero (12-col Asymmetric Split) */}
        {isSectionVisible('hero') && (
          <section
            aria-label={lang === 'bn' ? 'প্রধান ক্যাম্পেইন' : 'Featured campaign'}
            className="bg-white border border-[#E5E4DF] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12"
          >
            <div className="lg:col-span-7 p-5 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold uppercase tracking-[0.08em] text-[#14532D]">
                    {activeEvent
                      ? lang === 'bn'
                        ? 'চলমান ক্যাম্পেইন'
                        : 'Featured Campaign'
                      : lang === 'bn'
                        ? 'বাহারি-মার্ট মার্কেটপ্লেস'
                        : 'BahariMart Marketplace'}
                  </span>
                  {activeOffer && (
                    <>
                      <span className="text-[#D4D2CA]" aria-hidden="true">·</span>
                      <span className="font-semibold text-[#B45309] font-mono-tabular">
                        {lang === 'bn'
                          ? `কুপন: ${activeOffer.code}`
                          : `Promo: ${activeOffer.code}`}
                      </span>
                    </>
                  )}
                </div>

                <h1 className="font-editorial text-2xl sm:text-3xl lg:text-[2.25rem] font-bold text-[#18181B] leading-[1.2] tracking-tight">
                  {heroTitle}
                </h1>

                <p className="text-sm text-[#52525B] leading-relaxed max-w-xl">
                  {heroDesc}
                </p>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <CommerceCtaLink
                    variant="shop"
                    size="md"
                    to={
                      activeEvent
                        ? { kind: 'event', slug: activeEvent.slug }
                        : { kind: 'shop' }
                    }
                    onNavigate={onNavigate}
                  >
                    <span>
                      {activeEvent
                        ? lang === 'bn'
                          ? 'ক্যাম্পেইন দেখুন'
                          : 'Explore Campaign'
                        : lang === 'bn'
                          ? 'সব পণ্য দেখুন'
                          : 'Shop Marketplace'}
                    </span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </CommerceCtaLink>

                  <AppLink
                    to={{ kind: 'product-type', productType: 'book' }}
                    onNavigate={onNavigate}
                    className="h-10 px-4 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] hover:bg-[#EDF5F0] hover:border-[#14532D]/40 text-[#18181B] hover:text-[#14532D] text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <BookOpen className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                    <span>{lang === 'bn' ? 'বইয়ের ভুবন' : 'Browse Books'}</span>
                  </AppLink>

                  {activeOffer && (
                    <button
                      type="button"
                      onClick={() => onApplyPromoCode?.(activeOffer.code)}
                      className="h-10 px-3.5 rounded-lg bg-[#FEF6EC] border border-[#F5D5AD] hover:bg-[#FDEBD3] text-[#B45309] text-xs font-bold font-mono-tabular inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{activeOffer.code}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Truthful Commerce Pillars */}
              <div className="pt-4 border-t border-[#E5E4DF] grid grid-cols-3 gap-3 text-[11.5px] text-[#52525B]">
                <div className="flex items-center gap-2 min-w-0">
                  <Truck className="w-4 h-4 text-[#14532D] shrink-0" aria-hidden="true" />
                  <span className="truncate font-medium">
                    {lang === 'bn' ? '৬৪ জেলায় ডেলিভারি' : '64-District Delivery'}
                  </span>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0" aria-hidden="true" />
                  <span className="truncate font-medium">
                    {lang === 'bn' ? 'যাচাইকৃত বিক্রেতা' : 'Verified Sellers'}
                  </span>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <Download className="w-4 h-4 text-[#14532D] shrink-0" aria-hidden="true" />
                  <span className="truncate font-medium">
                    {lang === 'bn' ? 'COD, bKash ও ই-বুক' : 'COD, bKash & Digital'}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Visual Plate */}
            <div className="lg:col-span-5 relative bg-[#F3F2EE] min-h-[220px] sm:min-h-[280px] lg:min-h-full border-t lg:border-t-0 lg:border-l border-[#E5E4DF] flex items-center justify-center overflow-hidden">
              {activeEvent?.image ? (
                <img
                  src={activeEvent.image}
                  alt={activeEvent.imageAlt || heroTitle}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : featuredProducts[0]?.imageUrl ? (
                <img
                  src={featuredProducts[0].imageUrl}
                  alt={lang === 'bn' ? featuredProducts[0].titleBn : featuredProducts[0].titleEn}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="p-8 text-center space-y-2">
                  <Layers className="w-10 h-10 text-[#14532D] mx-auto" aria-hidden="true" />
                  <p className="font-editorial text-lg font-bold text-[#18181B]">
                    {lang === 'bn' ? 'খাঁটি পণ্য, সরাসরি সংগ্রহ' : 'Curated Bangladeshi Commerce'}
                  </p>
                </div>
              )}

              {heroEvents.length > 1 && (
                <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => (i - 1 + heroEvents.length) % heroEvents.length)}
                    aria-label="Previous campaign"
                    className="w-8 h-8 rounded-lg bg-white/90 hover:bg-white text-[#18181B] border border-[#E5E4DF] inline-flex items-center justify-center shadow-xs cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => (i + 1) % heroEvents.length)}
                    aria-label="Next campaign"
                    className="w-8 h-8 rounded-lg bg-white/90 hover:bg-white text-[#18181B] border border-[#E5E4DF] inline-flex items-center justify-center shadow-xs cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {/* 2. Visual Category Directory */}
        {visualCategories.length > 0 && (
          <section aria-label={lang === 'bn' ? 'জনপ্রিয় বিভাগসমূহ' : 'Shop by Category'} className="space-y-3.5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#14532D]">
                  {lang === 'bn' ? 'ক্যাটাগরি ডিরেক্টরি' : 'Category Directory'}
                </p>
                <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#18181B] mt-0.5">
                  {lang === 'bn' ? 'বিভাগ অনুযায়ী খুঁজুন' : 'Shop by Category'}
                </h2>
              </div>
              <AppLink
                to={{ kind: 'shop' }}
                onNavigate={onNavigate}
                className="text-xs font-semibold text-[#14532D] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>{lang === 'bn' ? 'সব বিভাগ' : 'All categories'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </AppLink>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3">
              {visualCategories.map((cat) => (
                <AppLink
                  key={cat.slug}
                  to={{ kind: 'category', slug: cat.slug }}
                  onNavigate={onNavigate}
                  className="bg-white border border-[#E5E4DF] hover:border-[#14532D]/50 hover:bg-[#EDF5F0]/40 rounded-xl p-3 flex flex-col justify-between gap-2 transition-colors group"
                >
                  {cat.imageUrl ? (
                    <img
                      src={cat.imageUrl}
                      alt={lang === 'bn' ? cat.nameBn : cat.nameEn}
                      className="w-8 h-8 rounded-lg object-cover border border-[#E5E4DF] bg-[#FAFAF8]"
                      loading="lazy"
                    />
                  ) : (
                    <span className="w-8 h-8 rounded-lg bg-[#EDF5F0] text-[#14532D] inline-flex items-center justify-center">
                      <Package className="w-4 h-4" aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#18181B] group-hover:text-[#14532D] truncate">
                      {lang === 'bn' ? cat.nameBn : cat.nameEn}
                    </p>
                    <p className="text-[11px] text-[#71717A] font-mono-tabular">
                      {cat.count > 0
                        ? lang === 'bn'
                          ? `${formatNumber(cat.count, 'bn')}টি পণ্য`
                          : `${formatNumber(cat.count, 'en')} items`
                        : lang === 'bn'
                          ? 'নতুন বিভাগ'
                          : 'New category'}
                    </p>
                  </div>
                </AppLink>
              ))}
            </div>
          </section>
        )}

        {/* 3. Active Flash Sales (Automatically Hidden When None Active) */}
        {isSectionVisible('flash-sale') && (
          <>
            <div className="md:hidden">
              <FlashSaleBanner
                lang={lang}
                events={cms.events}
                offers={cms.offers}
                onNavigate={onNavigate}
                onApplyPromoCode={onApplyPromoCode}
                variant="mobile"
              />
            </div>
            <div className="hidden md:block">
              <FlashSaleBanner
                lang={lang}
                events={cms.events}
                offers={cms.offers}
                onNavigate={onNavigate}
                onApplyPromoCode={onApplyPromoCode}
                variant="desktop"
              />
            </div>
          </>
        )}

        {/* 4. Featured Products */}
        {featuredProducts.length > 0 && (
          <>
            <div className="md:hidden">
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
            </div>
            <div className="hidden md:block">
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
            </div>
          </>
        )}

        {/* 5. New Arrivals Runway */}
        {newArrivalProducts.length > 0 && (
          <>
            <div className="md:hidden">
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
            </div>
            <div className="hidden md:block">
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
            </div>
          </>
        )}

        {/* 6. Verified Seller Stores */}
        {sellers.length > 0 && (
          <>
            <div className="md:hidden">
              <BestVendorsCarousel
                sellers={sellers}
                lang={lang}
                onNavigate={onNavigate}
                variant="mobile"
              />
            </div>
            <div className="hidden md:block">
              <BestVendorsCarousel
                sellers={sellers}
                lang={lang}
                onNavigate={onNavigate}
                variant="desktop"
              />
            </div>
          </>
        )}

        {/* 7. Category-Specific Product Showcases */}
        {mainCategorySections.length > 0 && (
          <>
            <div className="md:hidden">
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
            </div>
            <div className="hidden md:block">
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
            </div>
          </>
        )}

        {/* 8. Recently Viewed Shelf (Only Rendered When Shopper Has Viewed Products) */}
        {recentlyViewedProducts.length > 0 && (
          <section aria-label={lang === 'bn' ? 'সম্প্রতি দেখা পণ্য' : 'Recently Viewed'} className="space-y-4">
            <div className="flex items-end justify-between gap-3 pb-3 border-b border-[#E5E4DF]">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                <h2 className="font-editorial text-xl font-bold text-[#18181B]">
                  {lang === 'bn' ? 'সম্প্রতি দেখা পণ্য' : 'Recently Viewed'}
                </h2>
              </div>
              <AppLink
                to={{ kind: 'shop' }}
                onNavigate={onNavigate}
                className="text-xs font-semibold text-[#14532D] hover:underline"
              >
                {lang === 'bn' ? 'আরো দেখুন' : 'Continue shopping'}
              </AppLink>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {recentlyViewedProducts.map((item) => (
                <ProductCard
                  key={`recent-${item.id}`}
                  product={item}
                  sellerSlug={sellerSlugById.get(item.sellerId)}
                  lang={lang}
                  compact
                  recentlyAddedKey={recentlyAddedKey}
                  onNavigate={onNavigate}
                  onAddToCart={onAddToCart}
                  onBuyNow={onBuyNow}
                />
              ))}
            </div>
          </section>
        )}

        {/* 9. Curated Buying Guides / Journal */}
        {publishedPosts.length > 0 && (
          <section aria-label={lang === 'bn' ? 'কেনাকাটার গাইড' : 'Buying Guides'} className="space-y-4">
            <div className="flex items-end justify-between gap-3 pb-3 border-b border-[#E5E4DF]">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#B45309]">
                  {lang === 'bn' ? 'জানুন ও বাছাই করুন' : 'Editorial Guides'}
                </p>
                <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#18181B] mt-0.5">
                  {lang === 'bn' ? 'কেনাকাটার গাইড ও প্রবন্ধ' : 'Buying Guides & Stories'}
                </h2>
              </div>
              <AppLink
                to={{ kind: 'blog' }}
                onNavigate={onNavigate}
                className="text-xs font-semibold text-[#14532D] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>{lang === 'bn' ? 'সব গাইড পড়ুন' : 'Read all guides'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </AppLink>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {publishedPosts.map((post) => (
                <AppLink
                  key={post.id}
                  to={{ kind: 'post', slug: post.slug }}
                  onNavigate={onNavigate}
                  className="bg-white border border-[#E5E4DF] hover:border-[#14532D]/45 rounded-xl p-5 flex flex-col justify-between gap-3 transition-colors group"
                >
                  <div className="space-y-2">
                    <span className="text-[11px] font-semibold text-[#14532D]">
                      {lang === 'bn' ? 'গাইড' : 'Buying Guide'}
                    </span>
                    <h3 className="font-editorial text-base font-bold text-[#18181B] group-hover:text-[#14532D] leading-snug line-clamp-2">
                      {lang === 'bn' ? post.titleBn : post.titleEn}
                    </h3>
                    <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                      {lang === 'bn' ? post.excerptBn : post.excerptEn}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#14532D] inline-flex items-center gap-1">
                    <span>{lang === 'bn' ? 'বিস্তারিত পড়ুন' : 'Read guide'}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </AppLink>
              ))}
            </div>
          </section>
        )}

        {/* 10. Full Marketplace Catalog Grid */}
        <section aria-label={lang === 'bn' ? 'সম্পূর্ণ ক্যাটালগ' : 'Marketplace Catalog'} className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-[#E5E4DF]">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#14532D]">
                {lang === 'bn' ? 'সব পণ্য একসাথে' : 'Complete Catalog'}
              </p>
              <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#18181B] mt-0.5">
                {lang === 'bn' ? 'সকল পণ্য দেখুন' : 'Explore All Products'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-[#E5E4DF] bg-white p-0.5">
                {deptTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDeptTab(tab.id)}
                    aria-pressed={deptTab === tab.id}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      deptTab === tab.id
                        ? 'bg-[#14532D] text-white'
                        : 'text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-[#E5E4DF] bg-white text-xs text-[#18181B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => onInStockChange(e.target.checked)}
                  className="accent-[#14532D]"
                />
                <span>{lang === 'bn' ? 'স্টকে আছে' : 'In stock'}</span>
              </label>

              <label htmlFor="home-catalog-sort" className="sr-only">
                {lang === 'bn' ? 'সাজান' : 'Sort'}
              </label>
              <select
                id="home-catalog-sort"
                value={sortMode}
                onChange={(e) =>
                  onSortChange(e.target.value as 'featured' | 'price_asc' | 'price_desc')
                }
                className="h-8 px-2.5 rounded-lg border border-[#E5E4DF] bg-white text-xs font-medium text-[#18181B] cursor-pointer"
              >
                <option value="featured">{lang === 'bn' ? 'জনপ্রিয়' : 'Featured'}</option>
                <option value="price_asc">{lang === 'bn' ? 'কম দাম আগে' : 'Price: Low to High'}</option>
                <option value="price_desc">{lang === 'bn' ? 'বেশি দাম আগে' : 'Price: High to Low'}</option>
              </select>

              <div className="hidden sm:inline-flex rounded-lg border border-[#E5E4DF] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setCatalogLayout('grid')}
                  aria-label="Grid view"
                  aria-pressed={catalogLayout === 'grid'}
                  className={`p-1 rounded cursor-pointer ${
                    catalogLayout === 'grid' ? 'bg-[#EDF5F0] text-[#14532D]' : 'text-[#71717A]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setCatalogLayout('list')}
                  aria-label="List view"
                  aria-pressed={catalogLayout === 'list'}
                  className={`p-1 rounded cursor-pointer ${
                    catalogLayout === 'list' ? 'bg-[#EDF5F0] text-[#14532D]' : 'text-[#71717A]'
                  }`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div role="alert" className="bg-white border border-red-200 rounded-xl p-5 text-xs text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[#E5E4DF] bg-white overflow-hidden animate-pulse"
                >
                  <div className="aspect-[4/3] bg-[#F3F2EE]" />
                  <div className="p-3.5 space-y-2">
                    <div className="h-3 w-1/3 bg-[#F3F2EE] rounded" />
                    <div className="h-4 w-4/5 bg-[#F3F2EE] rounded" />
                    <div className="h-4 w-1/3 bg-[#F3F2EE] rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="bg-white border border-[#E5E4DF] rounded-xl p-8 text-center text-xs text-[#52525B]">
              {lang === 'bn'
                ? 'এই বিভাগে বর্তমানে কোনো পণ্য নেই।'
                : 'No products currently available in this filter.'}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:hidden">
                {filteredCatalog.slice(0, 12).map((product) => (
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

              <div
                className={
                  catalogLayout === 'list'
                    ? 'hidden sm:flex sm:flex-col gap-3'
                    : 'hidden sm:grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4'
                }
              >
                {filteredCatalog.slice(0, 16).map((product) => (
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

              <div className="pt-2 flex justify-center">
                <CommerceCtaLink
                  variant="cart"
                  size="md"
                  to={{ kind: 'shop' }}
                  onNavigate={onNavigate}
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {lang === 'bn'
                      ? 'উন্নত ফিল্টারসহ সম্পূর্ণ ক্যাটালগ দেখুন'
                      : 'Open Full Catalog with Filters'}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </CommerceCtaLink>
              </div>
            </>
          )}
        </section>

        {/* Active Promo Strip (Only When Real Promo Exists) */}
        {activeOffer && (
          <section className="bg-[#EDF5F0] border border-[#C5DFCF] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#14532D]">
                {lang === 'bn' ? 'সক্রিয় ডিসকাউন্ট কুপন' : 'Active Store Coupon'}
              </p>
              <h3 className="font-editorial text-lg font-bold text-[#18181B]">
                {lang === 'bn' ? activeOffer.titleBn : activeOffer.titleEn}
              </h3>
              {activeOffer.minOrderBdt > 0 && (
                <p className="text-xs text-[#52525B] font-mono-tabular">
                  {lang === 'bn'
                    ? `সর্বনিম্ন অর্ডার ${formatCurrencyBdt(activeOffer.minOrderBdt, 'bn')}`
                    : `Minimum order ${formatCurrencyBdt(activeOffer.minOrderBdt, 'en')}`}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onApplyPromoCode?.(activeOffer.code)}
                className="h-10 px-4 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-bold font-mono-tabular inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{activeOffer.code}</span>
              </button>
              <AppLink
                to={{ kind: 'offers' }}
                onNavigate={onNavigate}
                className="h-10 px-3.5 rounded-lg bg-white border border-[#C5DFCF] text-[#14532D] text-xs font-semibold inline-flex items-center"
              >
                {localizeCtaText('All Offers', lang)}
              </AppLink>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
