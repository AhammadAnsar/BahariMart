import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  Calendar,
  ChevronRight,
  FileText,
  Hash,
  Layers,
  LayoutGrid,
  List,
  MapPin,
  Package,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  isVariantUnlimitedStock,
  scoreCatalogMatch,
  type Language,
  type ProductRecord,
} from '../shared/commerce';
import {
  normalizeSlug,
  resolveProductsForEvent,
  resolveProductsForTag,
  resolveProductsForTopic,
  type EventRecord,
  type OfferRecord,
  type PublicCmsPayload,
} from '../shared/cms';
import {
  extractBookAuthors,
  extractBookPublishers,
  filterProductsByAuthor,
  filterProductsByPublisher,
  filterProductsByType,
  slugifyTag,
  type AppRoute,
} from '../shared/router';
import { t } from '../i18n/copy';
import { formatNumber, localizeLocationText } from '../shared/localeFormat';
import { ProductCard as UiProductCard } from '@/components/ui/product-card';
import { AppLink } from './AppLink';
import { MobileProductTile } from './MobileProductTile';
import { ProductCard } from './ProductCard';
import { StorefrontSubnav, type CategorySummary } from './StorefrontSubnav';

interface PublicSellerItem {
  id: string;
  slug: string;
  storeName: string;
  storeNameBn: string;
  city: string;
  verified: boolean;
}

type ArchiveRoute = Extract<
  AppRoute,
  {
    kind:
      | 'shop'
      | 'product-type'
      | 'author'
      | 'publisher'
      | 'category'
      | 'tag'
      | 'topic'
      | 'event'
      | 'vendor'
      | 'search';
  }
>;

interface ArchivePageViewProps {
  route: ArchiveRoute;
  lang: Language;
  onToggleLang: (lang: Language) => void;
  allProducts: ProductRecord[];
  categories: CategorySummary[];
  sellers: PublicSellerItem[];
  cms: PublicCmsPayload;
  loading: boolean;
  recentlyAddedKey: string | null;
  onNavigate: (route: AppRoute) => void;
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  onBuyNow: (product: ProductRecord, variantId: string) => void;
}

export function ArchivePageView({
  route,
  lang,
  onToggleLang,
  allProducts,
  categories,
  sellers,
  cms,
  loading,
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  onBuyNow,
}: ArchivePageViewProps) {
  const copy = t(lang);
  const [sortMode, setSortMode] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [viewLayout, setViewLayout] = useState<'grid' | 'list'>('grid');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mobileInlineSearch, setMobileInlineSearch] = useState(
    route.kind === 'search' ? route.query : ''
  );

  const sellerSlugById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sellers) map.set(s.id, s.slug);
    return map;
  }, [sellers]);

  const allAuthors = useMemo(() => extractBookAuthors(allProducts), [allProducts]);
  const allPublishers = useMemo(() => extractBookPublishers(allProducts), [allProducts]);

  const resolved = useMemo(() => {
    if (route.kind === 'shop') {
      return {
        sectionLabel: lang === 'bn' ? 'শপ' : 'Shop',
        title: lang === 'bn' ? 'সব পণ্য সংগ্রহ' : 'Shop All Products',
        description:
          lang === 'bn'
            ? 'খাঁটি অর্গানিক খাদ্য, ধ্রুপদী বাংলা বই, ডিজিটাল প্রোডাক্ট ও দৈনন্দিন পণ্য — এক শপে ৬৪ জেলায় ডেলিভারি।'
            : 'Authentic organic pantry, classic Bengali books, instant digital files, and everyday goods delivered across 64 districts.',
        products: allProducts,
        activeCategorySlug: 'all',
        eventBanner: null as EventRecord | null,
        linkedOffer: null as OfferRecord | null,
        vendorMeta: null,
      };
    }

    if (route.kind === 'product-type') {
      const matched = filterProductsByType(allProducts, route.productType);
      if (route.productType === 'book') {
        return {
          sectionLabel: lang === 'bn' ? 'বই ও ই-বুক' : 'Books & E-Books',
          title: lang === 'bn' ? 'বই ও ই-বুক' : 'Books & E-Books',
          description:
            lang === 'bn'
              ? 'প্রিন্টেড ও ই-বুক সংস্করণ এবং নমুনা প্রিভিউ।'
              : 'Printed and E-Book editions with Look Inside preview.',
          products: matched,
          activeCategorySlug: 'all',
          eventBanner: null,
          vendorMeta: null,
        };
      }
      if (route.productType === 'digital') {
        return {
          sectionLabel: lang === 'bn' ? 'ডিজিটাল' : 'Digital',
          title: lang === 'bn' ? 'ডিজিটাল প্রোডাক্ট' : 'Digital Products',
          description:
            lang === 'bn'
              ? '৳০ শিপিং এবং অর্ডার কনফার্মেই তাৎক্ষণিক ডাউনলোড।'
              : '৳0 shipping with instant file download after payment.',
          products: matched,
          activeCategorySlug: 'all',
          eventBanner: null,
          vendorMeta: null,
        };
      }
      return {
        sectionLabel: lang === 'bn' ? 'ফিজিক্যাল পণ্য' : 'Physical Goods',
        title: lang === 'bn' ? 'ফিজিক্যাল পণ্য' : 'Physical Products',
        description:
          lang === 'bn'
            ? 'সারাদেশে ৬৪ জেলায় হোম ডেলিভারি ও ক্যাশ অন ডেলিভারি।'
            : '64-district home delivery with Cash on Delivery.',
        products: matched,
        activeCategorySlug: 'all',
        eventBanner: null,
        vendorMeta: null,
      };
    }

    if (route.kind === 'author') {
      const author = allAuthors.find((a) => a.slug === route.slug);
      const matched = filterProductsByAuthor(allProducts, route.slug);
      return {
        sectionLabel: lang === 'bn' ? 'লেখক' : 'Author',
        title: author ? (lang === 'bn' ? author.nameBn : author.nameEn) : route.slug,
        description: author ? (lang === 'bn' ? author.bioBn : author.bioEn) : '',
        products: matched,
        activeCategorySlug: 'books',
        eventBanner: null,
        vendorMeta: null,
      };
    }

    if (route.kind === 'publisher') {
      const pub = allPublishers.find((p) => p.slug === route.slug);
      const matched = filterProductsByPublisher(allProducts, route.slug);
      return {
        sectionLabel: lang === 'bn' ? 'প্রকাশনী' : 'Publisher',
        title: pub ? (lang === 'bn' ? pub.nameBn : pub.nameEn) : route.slug,
        description: pub ? (lang === 'bn' ? pub.descBn : pub.descEn) : '',
        products: matched,
        activeCategorySlug: 'books',
        eventBanner: null,
        vendorMeta: null,
      };
    }

    if (route.kind === 'category') {
      const cat = categories.find((c) => c.slug === route.slug);
      const matched = allProducts.filter((p) => p.categorySlug === route.slug);
      return {
        sectionLabel: lang === 'bn' ? 'বিভাগ' : 'Category',
        title: cat ? (lang === 'bn' ? cat.nameBn : cat.nameEn) : route.slug,
        description: '',
        products: matched,
        activeCategorySlug: route.slug,
        eventBanner: null,
        vendorMeta: null,
      };
    }

    if (route.kind === 'tag') {
      const normalized = normalizeSlug(route.slug);
      const tagObj = cms.tags.find((item) => normalizeSlug(item.slug) === normalized);
      const label = tagObj ? (lang === 'bn' ? tagObj.nameBn : tagObj.nameEn) : route.slug;
      const matched = resolveProductsForTag(allProducts, tagObj, route.slug);
      return {
        sectionLabel: lang === 'bn' ? 'ট্যাগ' : 'Tag',
        title: `#${label}`,
        description: tagObj ? (lang === 'bn' ? tagObj.descriptionBn : tagObj.descriptionEn) : '',
        products: matched,
        activeCategorySlug: 'all',
        eventBanner: null as EventRecord | null,
        linkedOffer: null as OfferRecord | null,
        vendorMeta: null,
      };
    }

    if (route.kind === 'topic') {
      const topic = cms.topics.find((item) => item.slug === route.slug);
      const matched = topic ? resolveProductsForTopic(allProducts, topic) : [];
      return {
        sectionLabel: lang === 'bn' ? 'টপিক' : 'Topic',
        title: topic ? (lang === 'bn' ? topic.titleBn : topic.titleEn) : route.slug,
        description: topic ? (lang === 'bn' ? topic.descBn : topic.descEn) : '',
        products: matched,
        activeCategorySlug: 'all',
        eventBanner: null as EventRecord | null,
        linkedOffer: null as OfferRecord | null,
        vendorMeta: null,
      };
    }

    if (route.kind === 'event') {
      const ev = cms.events.find((item) => item.slug === route.slug);
      const matched = ev ? resolveProductsForEvent(allProducts, ev) : [];
      const linkedOffer = ev?.offerId
        ? cms.offers.find((o) => o.id === ev.offerId && o.active) || null
        : null;
      return {
        sectionLabel: lang === 'bn' ? 'ইভেন্ট' : 'Event',
        title: ev ? (lang === 'bn' ? ev.titleBn : ev.titleEn) : route.slug,
        description: ev ? (lang === 'bn' ? ev.descBn : ev.descEn) : '',
        products: matched,
        activeCategorySlug: 'all',
        eventBanner: ev || null,
        linkedOffer,
        vendorMeta: null,
      };
    }

    if (route.kind === 'vendor') {
      const seller = sellers.find((s) => s.slug === route.slug || s.id === route.slug);
      const matched = seller
        ? allProducts.filter((p) => p.sellerId === seller.id)
        : allProducts.filter((p) => slugifyTag(p.sellerName) === slugifyTag(route.slug));
      return {
        sectionLabel: lang === 'bn' ? 'বিক্রেতা স্টোর' : 'Seller Store',
        title: seller ? (lang === 'bn' ? seller.storeNameBn : seller.storeName) : route.slug,
        description: '',
        products: matched,
        activeCategorySlug: 'all',
        eventBanner: null,
        vendorMeta: seller || null,
      };
    }

    const q = route.query.trim();
    const matched = q
      ? allProducts
          .map((p) => ({ p, score: scoreCatalogMatch(p, q) }))
          .filter((entry) => entry.score > 0)
          .sort((a, b) => b.score - a.score)
          .map((entry) => entry.p)
      : allProducts;

    return {
      sectionLabel: lang === 'bn' ? 'সার্চ' : 'Search',
      title: q
        ? lang === 'bn'
          ? `"${q}"`
          : `Results for "${q}"`
        : lang === 'bn'
          ? 'সব পণ্য'
          : 'All Products',
      description: '',
      products: matched,
      activeCategorySlug: 'all',
      eventBanner: null as EventRecord | null,
      linkedOffer: null as OfferRecord | null,
      vendorMeta: null,
    };
  }, [route, categories, allProducts, allAuthors, allPublishers, sellers, cms, lang]);

  const displayedProducts = useMemo(() => {
    let list = [...resolved.products];
    if (inStockOnly) {
      list = list.filter((p) =>
        p.variants.some((v) => isVariantUnlimitedStock(p, v) || v.stock - v.reservedStock > 0)
      );
    }
    if (sortMode === 'price_asc') {
      list.sort((a, b) => (a.variants[0]?.priceBdt ?? 0) - (b.variants[0]?.priceBdt ?? 0));
    } else if (sortMode === 'price_desc') {
      list.sort((a, b) => (b.variants[0]?.priceBdt ?? 0) - (a.variants[0]?.priceBdt ?? 0));
    } else if (route.kind !== 'search') {
      list.sort((a, b) => a.featuredRank - b.featuredRank);
    }
    return list;
  }, [resolved.products, inStockOnly, sortMode, route.kind]);

  const relatedTags = useMemo(() => cms.tags.slice(0, 10), [cms.tags]);

  const mobileSortLabel =
    sortMode === 'featured'
      ? copy.sortFeatured
      : sortMode === 'price_asc'
        ? copy.sortPriceAsc
        : copy.sortPriceDesc;

  const mobileFilterPills: Array<{ key: string; label: string; active: boolean; to: AppRoute }> = [
    {
      key: 'all',
      label: lang === 'bn' ? 'সব' : 'All',
      active: route.kind === 'shop' || (route.kind === 'search' && !route.query.trim()),
      to: { kind: 'shop' },
    },
    {
      key: 'book',
      label: lang === 'bn' ? 'বই' : 'Books',
      active: route.kind === 'product-type' && route.productType === 'book',
      to: { kind: 'product-type', productType: 'book' },
    },
    {
      key: 'digital',
      label: lang === 'bn' ? 'ডিজিটাল' : 'Digital',
      active: route.kind === 'product-type' && route.productType === 'digital',
      to: { kind: 'product-type', productType: 'digital' },
    },
    {
      key: 'physical',
      label: lang === 'bn' ? 'ফিজিক্যাল' : 'Physical',
      active: route.kind === 'product-type' && route.productType === 'physical',
      to: { kind: 'product-type', productType: 'physical' },
    },
    ...categories
      .filter((c) => c.slug !== 'common')
      .slice(0, 5)
      .map((c) => ({
        key: `cat-${c.slug}`,
        label: lang === 'bn' ? c.nameBn : c.nameEn,
        active: route.kind === 'category' && route.slug === c.slug,
        to: { kind: 'category' as const, slug: c.slug },
      })),
  ];

  return (
    <main className="pb-28 md:pb-16 bg-[#F5F4F0] md:bg-[#FAFAFA] min-h-screen">
      <div className="hidden md:block">
        <StorefrontSubnav
          lang={lang}
          onToggleLang={onToggleLang}
          categories={categories}
          activeCategorySlug={resolved.activeCategorySlug}
          activeProductType={route.kind === 'product-type' ? route.productType : undefined}
          initialSearchQuery={route.kind === 'search' ? route.query : ''}
          onNavigate={onNavigate}
        />
      </div>

      {/* Ascenda-style Mobile Shop Header & Controls (< md) */}
      <div className="md:hidden px-4 pt-2 space-y-3.5">
        <div>
          <h1 className="font-editorial text-[26px] font-bold tracking-tight text-zinc-900 leading-tight">
            {route.kind === 'shop' || (route.kind === 'search' && !route.query.trim())
              ? lang === 'bn'
                ? 'শপ'
                : 'Shop'
              : resolved.title}
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
            {loading
              ? lang === 'bn'
                ? 'লোড হচ্ছে...'
                : 'Loading...'
              : `${formatNumber(displayedProducts.length, lang)} ${copy.catalogCountSuffix}`}
          </p>
        </div>

        {/* Search Input + Square Dark Charcoal Filter Button */}
        <div className="flex items-center gap-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onNavigate({ kind: 'search', query: mobileInlineSearch.trim() });
            }}
            className="relative flex-1"
          >
            <Search
              className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="mobile-shop-search" className="sr-only">
              {copy.searchPlaceholder}
            </label>
            <input
              id="mobile-shop-search"
              type="search"
              value={mobileInlineSearch}
              onChange={(e) => setMobileInlineSearch(e.target.value)}
              placeholder={
                lang === 'bn' ? 'বই, ডিজিটাল বা পণ্য খুঁজুন...' : 'Search books, digital, goods...'
              }
              className="w-full h-11 pl-10 pr-8 rounded-2xl bg-white border border-zinc-200/80 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#1C2E3F] shadow-2xs"
            />
            {mobileInlineSearch && (
              <button
                type="button"
                onClick={() => {
                  setMobileInlineSearch('');
                  if (route.kind === 'search') onNavigate({ kind: 'search', query: '' });
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={() => setMobileFilterOpen((prev) => !prev)}
            aria-expanded={mobileFilterOpen}
            aria-label={lang === 'bn' ? 'ফিল্টার ও সাজানো' : 'Filter and sort'}
            className="w-11 h-11 rounded-2xl bg-[#1C2E3F] text-white inline-flex items-center justify-center shrink-0 shadow-sm active:scale-95 transition-transform cursor-pointer"
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>

        {/* Expandable Mobile Sort / Stock Filter Sheet */}
        {mobileFilterOpen && (
          <div className="bg-white rounded-2xl border border-zinc-200/80 p-3.5 space-y-3 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-900">
                {lang === 'bn' ? 'সাজানোর ধরন' : 'Sort by'}
              </span>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="text-xs font-medium text-zinc-500 cursor-pointer"
              >
                {lang === 'bn' ? 'সম্পন্ন' : 'Done'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'featured', label: copy.sortFeatured },
                  { id: 'price_asc', label: copy.sortPriceAsc },
                  { id: 'price_desc', label: copy.sortPriceDesc },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortMode(opt.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    sortMode === opt.id
                      ? 'bg-[#1C2E3F] border-[#1C2E3F] text-white'
                      : 'bg-[#F5F4F0] border-zinc-200 text-zinc-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="w-4 h-4 accent-[#1C2E3F] rounded"
              />
              <span>{copy.inStockOnly}</span>
            </label>
          </div>
        )}

        {/* Horizontal Pill Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 py-0.5">
          {mobileFilterPills.map((pill) => (
            <AppLink
              key={pill.key}
              to={pill.to}
              onNavigate={onNavigate}
              className={`h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 transition-colors ${
                pill.active
                  ? 'bg-[#1C2E3F] text-white shadow-xs'
                  : 'bg-white border border-zinc-200/80 text-zinc-700'
              }`}
            >
              {pill.label}
            </AppLink>
          ))}
        </div>

        <p className="text-xs text-zinc-500">
          {lang === 'bn' ? 'সাজানো: ' : 'Sorted by '}
          <strong className="font-semibold text-zinc-900">{mobileSortLabel}</strong>
        </p>
      </div>

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-4 md:pt-5 space-y-6">
        {/* Desktop Breadcrumb */}
        <nav aria-label="Breadcrumb" className="hidden md:flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
          <AppLink to={{ kind: 'home' }} onNavigate={onNavigate} className="hover:text-zinc-900 font-medium">
            {lang === 'bn' ? 'হোম' : 'Home'}
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span>{resolved.sectionLabel}</span>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span className="text-zinc-900 font-semibold truncate max-w-[260px] sm:max-w-md">
            {resolved.title}
          </span>
        </nav>

        {/* Event Banner OR Minimal Archive Header */}
        {resolved.eventBanner ? (
          <section className="relative bg-zinc-900 border border-zinc-200 rounded-2xl overflow-hidden min-h-[240px] sm:min-h-[270px] flex items-center">
            <img
              src={resolved.eventBanner.image}
              alt={resolved.eventBanner.imageAlt}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-zinc-950/70 to-zinc-950/25" />
            <div className="relative z-10 p-6 sm:p-10 max-w-2xl text-white space-y-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {lang === 'bn'
                    ? resolved.eventBanner.dateLabelBn
                    : resolved.eventBanner.dateLabelEn}
                </span>
              </div>
              <h1
                className="font-editorial text-2xl sm:text-3xl font-bold leading-snug text-white"
                style={{ textWrap: 'balance' }}
              >
                {resolved.title}
              </h1>
              {resolved.description && (
                <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                  {resolved.description}
                </p>
              )}
              {'linkedOffer' in resolved && resolved.linkedOffer && (
                <div className="pt-2 inline-flex flex-wrap items-center gap-2 text-xs bg-white/10 border border-white/20 rounded-lg px-3 py-1.5">
                  <span className="text-zinc-200">
                    {lang === 'bn' ? 'প্রোমো কোড:' : 'Promo Code:'}
                  </span>
                  <code className="font-mono-tabular font-bold text-white">
                    {resolved.linkedOffer.code}
                  </code>
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="hidden md:block bg-white border border-zinc-200/80 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500">
                  {route.kind === 'product-type' && route.productType === 'book' && (
                    <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {route.kind === 'product-type' && route.productType === 'digital' && (
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {route.kind === 'product-type' && route.productType === 'physical' && (
                    <Package className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {route.kind === 'author' && <User className="w-3.5 h-3.5" aria-hidden="true" />}
                  {route.kind === 'publisher' && (
                    <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {route.kind === 'tag' && <Hash className="w-3.5 h-3.5" aria-hidden="true" />}
                  {route.kind === 'topic' && <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />}
                  {route.kind === 'category' && <Layers className="w-3.5 h-3.5" aria-hidden="true" />}
                  {route.kind === 'vendor' && (
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {route.kind === 'shop' && <Layers className="w-3.5 h-3.5" aria-hidden="true" />}
                  {route.kind === 'search' && <Search className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>{resolved.sectionLabel}</span>
                </div>
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-zinc-900">
                  {resolved.title}
                </h1>
                {resolved.description && (
                  <p className="text-xs sm:text-sm text-zinc-500 max-w-2xl leading-relaxed">
                    {resolved.description}
                  </p>
                )}
                {resolved.vendorMeta && (
                  <p className="inline-flex items-center gap-1.5 text-xs text-zinc-600 pt-1">
                    <MapPin className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                    <span>
                      {localizeLocationText(`${resolved.vendorMeta.city}, Bangladesh`, lang)}
                    </span>
                  </p>
                )}
              </div>

              <AppLink
                to={{ kind: 'home' }}
                onNavigate={onNavigate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-zinc-200 hover:border-zinc-900 text-xs font-medium text-zinc-700 hover:text-zinc-900 rounded-lg bg-white whitespace-nowrap self-start shrink-0 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? 'হোম' : 'Home'}</span>
              </AppLink>
            </div>

            {((route.kind === 'product-type' && route.productType === 'book') ||
              route.kind === 'author' ||
              route.kind === 'publisher') &&
              (allAuthors.length > 0 || allPublishers.length > 0) && (
                <div className="mt-4 pt-4 border-t border-zinc-100 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="font-semibold text-zinc-500 mb-2">
                      {lang === 'bn' ? 'লেখক:' : 'Authors:'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {allAuthors.map((author) => {
                        const active = route.kind === 'author' && route.slug === author.slug;
                        return (
                          <AppLink
                            key={author.slug}
                            to={{ kind: 'author', slug: author.slug }}
                            onNavigate={onNavigate}
                            className={`px-2.5 py-1 rounded-lg border transition-colors ${
                              active
                                ? 'bg-zinc-900 text-white border-zinc-900 font-semibold'
                                : 'bg-zinc-50 text-zinc-800 border-zinc-200 hover:border-zinc-900'
                            }`}
                          >
                            {lang === 'bn' ? author.nameBn : author.nameEn} (
                            {formatNumber(author.count, lang)})
                          </AppLink>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-zinc-500 mb-2">
                      {lang === 'bn' ? 'প্রকাশনী:' : 'Publishers:'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {allPublishers.map((pub) => {
                        const active = route.kind === 'publisher' && route.slug === pub.slug;
                        return (
                          <AppLink
                            key={pub.slug}
                            to={{ kind: 'publisher', slug: pub.slug }}
                            onNavigate={onNavigate}
                            className={`px-2.5 py-1 rounded-lg border transition-colors ${
                              active
                                ? 'bg-zinc-900 text-white border-zinc-900 font-semibold'
                                : 'bg-zinc-50 text-zinc-800 border-zinc-200 hover:border-zinc-900'
                            }`}
                          >
                            {lang === 'bn' ? pub.nameBn : pub.nameEn} ({formatNumber(pub.count, lang)}
                            )
                          </AppLink>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
          </section>
        )}

        {/* Unboxed Catalog Section */}
        <section className="space-y-5">
          <div className="hidden md:flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-200/80">
            <p className="text-xs sm:text-sm font-medium text-zinc-500 tabular-nums">
              {loading
                ? lang === 'bn'
                  ? 'লোড হচ্ছে...'
                  : 'Loading...'
                : `${formatNumber(displayedProducts.length, lang)} ${copy.catalogCountSuffix}`}
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="w-4 h-4 accent-zinc-900 rounded cursor-pointer"
                />
                <span>{copy.inStockOnly}</span>
              </label>

              <div className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                <label htmlFor="archive-sort" className="sr-only">
                  Sort archive products
                </label>
                <select
                  id="archive-sort"
                  value={sortMode}
                  onChange={(e) =>
                    setSortMode(e.target.value as 'featured' | 'price_asc' | 'price_desc')
                  }
                  className="h-9 px-3 bg-white border border-zinc-200 rounded-lg text-xs font-medium text-zinc-900 focus:outline-none focus:border-zinc-900"
                >
                  <option value="featured">{copy.sortFeatured}</option>
                  <option value="price_asc">{copy.sortPriceAsc}</option>
                  <option value="price_desc">{copy.sortPriceDesc}</option>
                </select>
              </div>

              <div
                role="group"
                aria-label={lang === 'bn' ? 'ভিউ লেআউট' : 'View layout'}
                className="inline-flex items-center rounded-lg border border-zinc-200 bg-white p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setViewLayout('grid')}
                  aria-pressed={viewLayout === 'grid'}
                  aria-label={lang === 'bn' ? 'গ্রিড ভিউ' : 'Grid view'}
                  className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                    viewLayout === 'grid'
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewLayout('list')}
                  aria-pressed={viewLayout === 'list'}
                  aria-label={lang === 'bn' ? 'লিস্ট ভিউ' : 'List view'}
                  className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                    viewLayout === 'list'
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div
              className={
                viewLayout === 'list'
                  ? 'grid grid-cols-1 lg:grid-cols-2 gap-4'
                  : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5'
              }
            >
              {[1, 2, 3, 4].map((idx) => (
                <UiProductCard key={idx} loading layout={viewLayout} />
              ))}
            </div>
          ) : displayedProducts.length === 0 ? (
            <div className="bg-white border border-zinc-200/80 rounded-2xl p-10 text-center space-y-3">
              <h2 className="font-editorial text-lg font-semibold text-zinc-900">
                {copy.noResultsTitle}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-500">{copy.noResultsDesc}</p>
              <AppLink
                to={{ kind: 'home' }}
                onNavigate={onNavigate}
                className="inline-flex items-center px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg"
              >
                {lang === 'bn' ? 'হোমপেইজে যান' : 'Return Home'}
              </AppLink>
            </div>
          ) : (
            <>
              {/* Mobile 2-Column Ascenda Product Grid (< md) */}
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-5 md:hidden">
                {displayedProducts.map((product) => (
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

              {/* Desktop / Tablet Full ProductCard Grid (>= md) */}
              <div
                className={
                  viewLayout === 'list'
                    ? 'hidden md:grid grid-cols-1 lg:grid-cols-2 gap-4'
                    : 'hidden md:grid grid-cols-2 lg:grid-cols-4 gap-5'
                }
              >
                {displayedProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    sellerSlug={sellerSlugById.get(product.sellerId)}
                    lang={lang}
                    layout={viewLayout}
                    recentlyAddedKey={recentlyAddedKey}
                    onNavigate={onNavigate}
                    onAddToCart={onAddToCart}
                    onBuyNow={onBuyNow}
                  />
                ))}
              </div>
            </>
          )}
        </section>

        {/* Cross-Taxonomy Discovery */}
        {(relatedTags.length > 0 || cms.topics.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
            {relatedTags.length > 0 && (
              <div className="lg:col-span-5 bg-white border border-zinc-200/80 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-semibold text-zinc-900">
                  {lang === 'bn' ? 'সংশ্লিষ্ট ট্যাগ' : 'Related Tags'}
                </h2>
                <div className="flex flex-wrap gap-x-3 gap-y-2">
                  {relatedTags.map((tag) => {
                    const isCurrentTag =
                      route.kind === 'tag' && normalizeSlug(route.slug) === normalizeSlug(tag.slug);
                    return (
                      <AppLink
                        key={tag.id}
                        to={{ kind: 'tag', slug: tag.slug }}
                        onNavigate={onNavigate}
                        className={`text-xs transition-colors ${
                          isCurrentTag
                            ? 'text-zinc-900 font-semibold underline'
                            : 'text-zinc-500 hover:text-zinc-900'
                        }`}
                      >
                        #{lang === 'bn' ? tag.nameBn : tag.nameEn}
                      </AppLink>
                    );
                  })}
                </div>
              </div>
            )}

            {cms.topics.length > 0 && (
              <div className="lg:col-span-7 bg-white border border-zinc-200/80 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-semibold text-zinc-900">
                  {lang === 'bn' ? 'টপিক ও কালেকশন' : 'Topics & Collections'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {cms.topics.slice(0, 4).map((topic) => (
                    <AppLink
                      key={topic.id}
                      to={{ kind: 'topic', slug: topic.slug }}
                      onNavigate={onNavigate}
                      className={`p-3 rounded-xl border text-xs transition-colors ${
                        route.kind === 'topic' && route.slug === topic.slug
                          ? 'border-zinc-900 bg-zinc-900 text-white'
                          : 'border-zinc-200 bg-zinc-50/70 hover:border-zinc-900 text-zinc-900'
                      }`}
                    >
                      <p className="font-semibold">
                        {lang === 'bn' ? topic.titleBn : topic.titleEn}
                      </p>
                      <p
                        className={`text-[11px] mt-0.5 line-clamp-1 ${
                          route.kind === 'topic' && route.slug === topic.slug
                            ? 'text-zinc-300'
                            : 'text-zinc-500'
                        }`}
                      >
                        {lang === 'bn' ? topic.descBn : topic.descEn}
                      </p>
                    </AppLink>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
