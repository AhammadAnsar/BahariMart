import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { Language, ProductRecord, ProductType } from '../shared/commerce';
import { normalizeSlug, type PublicCmsPayload } from '../shared/cms';
import type { CatalogFacets, CatalogSortKey } from '../shared/catalogDiscovery';
import {
  extractBookAuthors,
  extractBookPublishers,
  type AppRoute,
} from '../shared/router';
import { api } from '../lib/api';
import { formatCurrencyBdt, formatNumber, localizeLocationText } from '../shared/localeFormat';
import { AppLink } from './AppLink';
import { MobileProductTile } from './MobileProductTile';
import { ProductCard } from './ProductCard';
import type { CategorySummary } from './StorefrontSubnav';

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

interface UrlFilterState {
  category: string;
  productType: 'all' | ProductType;
  brandId: string;
  sellerId: string;
  minPrice: string;
  maxPrice: string;
  inStockOnly: boolean;
  attributeFilters: Record<string, string[]>;
  sort: CatalogSortKey;
  page: number;
}

function readInitialFiltersFromUrl(): UrlFilterState {
  if (typeof window === 'undefined') {
    return {
      category: 'all',
      productType: 'all',
      brandId: 'all',
      sellerId: 'all',
      minPrice: '',
      maxPrice: '',
      inStockOnly: false,
      attributeFilters: {},
      sort: 'featured',
      page: 1,
    };
  }
  const sp = new URLSearchParams(window.location.search);
  const sortRaw = sp.get('sort');
  const sort: CatalogSortKey =
    sortRaw === 'price_asc' ||
    sortRaw === 'price_desc' ||
    sortRaw === 'newest' ||
    sortRaw === 'rating'
      ? sortRaw
      : 'featured';
  const ptRaw = sp.get('type');
  const productType: 'all' | ProductType =
    ptRaw === 'book' || ptRaw === 'digital' || ptRaw === 'physical' ? ptRaw : 'all';
  const pageRaw = Number(sp.get('page') || 1);
  const attributeFilters: Record<string, string[]> = {};
  sp.forEach((val, key) => {
    if (key.startsWith('attr_') && val.trim()) {
      const attrCode = key.slice(5).trim().toLowerCase();
      const vals = val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (attrCode && vals.length > 0) {
        attributeFilters[attrCode] = vals;
      }
    }
  });

  return {
    category: sp.get('cat') || 'all',
    productType,
    brandId: sp.get('brand') || 'all',
    sellerId: sp.get('seller') || 'all',
    minPrice: sp.get('minPrice') || '',
    maxPrice: sp.get('maxPrice') || '',
    inStockOnly: sp.get('inStock') === 'true',
    attributeFilters,
    sort,
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1,
  };
}

export function ArchivePageView({
  route,
  lang,
  allProducts,
  categories,
  sellers,
  cms,
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  onBuyNow,
}: ArchivePageViewProps) {
  const [filters, setFilters] = useState<UrlFilterState>(readInitialFiltersFromUrl);
  const [viewLayout, setViewLayout] = useState<'grid' | 'list'>('grid');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [inlineSearch, setInlineSearch] = useState(route.kind === 'search' ? route.query : '');

  const [items, setItems] = useState<ProductRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [facets, setFacets] = useState<CatalogFacets | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [fetching, setFetching] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const routeKey = JSON.stringify(route);

  // Reset route-scoped filter overrides when navigating to a different archive route
  useEffect(() => {
    setFilters(readInitialFiltersFromUrl());
    setInlineSearch(route.kind === 'search' ? route.query : '');
  }, [routeKey]);

  // Sync non-default filters cleanly into URL query params without losing pathname or ?q=
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    if (route.kind === 'search') {
      if (route.query) sp.set('q', route.query);
      else sp.delete('q');
    }
    const setOrDel = (key: string, val: string | boolean, defaultVal: string | boolean) => {
      if (val === defaultVal || val === '' || val === false) sp.delete(key);
      else sp.set(key, String(val));
    };
    setOrDel('cat', filters.category, 'all');
    setOrDel('type', filters.productType, 'all');
    setOrDel('brand', filters.brandId, 'all');
    setOrDel('seller', filters.sellerId, 'all');
    setOrDel('minPrice', filters.minPrice, '');
    setOrDel('maxPrice', filters.maxPrice, '');
    setOrDel('inStock', filters.inStockOnly, false);
    setOrDel('sort', filters.sort, 'featured');
    setOrDel('page', filters.page > 1 ? String(filters.page) : '', '');

    Array.from(sp.keys())
      .filter((k) => k.startsWith('attr_'))
      .forEach((k) => sp.delete(k));
    for (const [code, vals] of Object.entries(filters.attributeFilters)) {
      if (vals.length > 0) sp.set(`attr_${code}`, vals.join(','));
    }

    const qs = sp.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [filters, route]);

  // Authoritative server-side discovery query across entire catalog
  useEffect(() => {
    const controller = new AbortController();
    setFetching(true);
    setFetchError(null);

    const minP = filters.minPrice.trim() ? Number(filters.minPrice) : undefined;
    const maxP = filters.maxPrice.trim() ? Number(filters.maxPrice) : undefined;

    api
      .getProducts(
        {
          q: route.kind === 'search' ? route.query : undefined,
          category:
            route.kind === 'category'
              ? route.slug
              : filters.category !== 'all'
                ? filters.category
                : undefined,
          productType:
            route.kind === 'product-type'
              ? route.productType
              : filters.productType !== 'all'
                ? filters.productType
                : undefined,
          brandId: filters.brandId !== 'all' ? filters.brandId : undefined,
          sellerId: filters.sellerId !== 'all' ? filters.sellerId : undefined,
          sellerSlug: route.kind === 'vendor' ? route.slug : undefined,
          authorSlug: route.kind === 'author' ? route.slug : undefined,
          publisherSlug: route.kind === 'publisher' ? route.slug : undefined,
          tagSlug: route.kind === 'tag' ? route.slug : undefined,
          topicSlug: route.kind === 'topic' ? route.slug : undefined,
          eventSlug: route.kind === 'event' ? route.slug : undefined,
          minPrice: minP && Number.isFinite(minP) ? minP : undefined,
          maxPrice: maxP && Number.isFinite(maxP) ? maxP : undefined,
          attributeFilters:
            Object.keys(filters.attributeFilters).length > 0
              ? filters.attributeFilters
              : undefined,
          inStock: filters.inStockOnly || undefined,
          sort: filters.sort,
          page: filters.page,
          limit: 24,
          includeFacets: true,
        },
        controller.signal
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        setFacets(res.facets ?? null);
        setSuggestions(res.suggestions ?? []);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setFetchError(err instanceof Error ? err.message : 'Unable to load catalog');
      })
      .finally(() => {
        if (!controller.signal.aborted) setFetching(false);
      });

    return () => controller.abort();
  }, [routeKey, filters]);

  const sellerSlugById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sellers) map.set(s.id, s.slug);
    return map;
  }, [sellers]);

  const allAuthors = useMemo(() => extractBookAuthors(allProducts), [allProducts]);
  const allPublishers = useMemo(() => extractBookPublishers(allProducts), [allProducts]);

  const headerMeta = useMemo(() => {
    if (route.kind === 'shop') {
      return {
        eyebrow: lang === 'bn' ? 'মার্কেটপ্লেস ক্যাটালগ' : 'Marketplace Catalog',
        title: lang === 'bn' ? 'সব পণ্য সংগ্রহ' : 'Shop All Products',
        description:
          lang === 'bn'
            ? 'খাঁটি খাদ্যপণ্য, বই, ডিজিটাল ডাউনলোড ও দৈনন্দিন পণ্য — যাচাইকৃত সেলার থেকে ৬৪ জেলায় ডেলিভারি।'
            : 'Authentic pantry goods, books, digital downloads, and everyday essentials from verified sellers across 64 districts.',
        vendor: null as PublicSellerItem | null,
      };
    }
    if (route.kind === 'search') {
      return {
        eyebrow: lang === 'bn' ? 'সার্চ ফলাফল' : 'Search Results',
        title: route.query
          ? lang === 'bn'
            ? `“${route.query}” এর ফলাফল`
            : `Results for “${route.query}”`
          : lang === 'bn'
            ? 'পণ্য খুঁজুন'
            : 'Search Catalog',
        description: '',
        vendor: null,
      };
    }
    if (route.kind === 'category') {
      const cat = categories.find((c) => normalizeSlug(c.slug) === normalizeSlug(route.slug));
      return {
        eyebrow: lang === 'bn' ? 'বিভাগ' : 'Category',
        title: cat ? (lang === 'bn' ? cat.nameBn : cat.nameEn) : route.slug,
        description: '',
        vendor: null,
      };
    }
    if (route.kind === 'product-type') {
      const labels: Record<ProductType, { en: string; bn: string; descEn: string; descBn: string }> = {
        book: {
          en: 'Books & E-Books',
          bn: 'বই ও ই-বুক',
          descEn: 'Printed & E-Book editions with Look Inside preview.',
          descBn: 'প্রিন্টেড ও ই-বুক সংস্করণ এবং নমুনা প্রিভিউ।',
        },
        digital: {
          en: 'Digital Products',
          bn: 'ডিজিটাল প্রোডাক্ট',
          descEn: '৳0 shipping with instant file download after payment.',
          descBn: '৳০ শিপিং এবং পেমেন্টের সাথে সাথে তাৎক্ষণিক ডাউনলোড।',
        },
        physical: {
          en: 'Physical Goods',
          bn: 'ফিজিক্যাল পণ্য',
          descEn: 'Nationwide 64-district home delivery & Cash on Delivery.',
          descBn: 'সারাদেশে ৬৪ জেলায় হোম ডেলিভারি ও ক্যাশ অন ডেলিভারি।',
        },
      };
      const meta = labels[route.productType];
      return {
        eyebrow: lang === 'bn' ? 'বিভাগ' : 'Department',
        title: lang === 'bn' ? meta.bn : meta.en,
        description: lang === 'bn' ? meta.descBn : meta.descEn,
        vendor: null,
      };
    }
    if (route.kind === 'vendor') {
      const seller = sellers.find((s) => normalizeSlug(s.slug) === normalizeSlug(route.slug)) || null;
      return {
        eyebrow: lang === 'bn' ? 'ভেরিফায়েড সেলার শপ' : 'Verified Seller Store',
        title: seller ? (lang === 'bn' ? seller.storeNameBn || seller.storeName : seller.storeName) : route.slug,
        description: seller ? localizeLocationText(seller.city, lang) : '',
        vendor: seller,
      };
    }
    if (route.kind === 'author') {
      const a = allAuthors.find((x) => x.slug === route.slug);
      return {
        eyebrow: lang === 'bn' ? 'লেখক' : 'Author',
        title: a ? (lang === 'bn' ? a.nameBn : a.nameEn) : route.slug,
        description: a ? (lang === 'bn' ? a.bioBn : a.bioEn) : '',
        vendor: null,
      };
    }
    if (route.kind === 'publisher') {
      const p = allPublishers.find((x) => x.slug === route.slug);
      return {
        eyebrow: lang === 'bn' ? 'প্রকাশনী' : 'Publisher',
        title: p ? (lang === 'bn' ? p.nameBn : p.nameEn) : route.slug,
        description: p ? (lang === 'bn' ? p.descBn : p.descEn) : '',
        vendor: null,
      };
    }
    if (route.kind === 'tag') {
      const tag = cms.tags.find((t) => normalizeSlug(t.slug) === normalizeSlug(route.slug));
      return {
        eyebrow: lang === 'bn' ? 'ট্যাগ' : 'Tag',
        title: `#${tag ? (lang === 'bn' ? tag.nameBn : tag.nameEn) : route.slug}`,
        description: tag ? (lang === 'bn' ? tag.descriptionBn : tag.descriptionEn) : '',
        vendor: null,
      };
    }
    if (route.kind === 'topic') {
      const topic = cms.topics.find((t) => normalizeSlug(t.slug) === normalizeSlug(route.slug));
      return {
        eyebrow: lang === 'bn' ? 'সংগ্রহ' : 'Curated Collection',
        title: topic ? (lang === 'bn' ? topic.titleBn : topic.titleEn) : route.slug,
        description: topic ? (lang === 'bn' ? topic.descBn : topic.descEn) : '',
        vendor: null,
      };
    }
    const ev = cms.events.find((e) => normalizeSlug(e.slug) === normalizeSlug(route.slug));
    return {
      eyebrow: lang === 'bn' ? 'ক্যাম্পেইন' : 'Campaign',
      title: ev ? (lang === 'bn' ? ev.titleBn : ev.titleEn) : route.slug,
      description: ev ? (lang === 'bn' ? ev.descBn : ev.descEn) : '',
      vendor: null,
    };
  }, [allAuthors, allPublishers, categories, cms.events, cms.tags, cms.topics, lang, route, sellers]);

  const updateFilter = (patch: Partial<UrlFilterState>) => {
    setFilters((prev) => ({
      ...prev,
      ...patch,
      page: patch.page !== undefined ? patch.page : 1,
    }));
  };

  const resetFilters = () => {
    setFilters({
      category: 'all',
      productType: 'all',
      brandId: 'all',
      sellerId: 'all',
      minPrice: '',
      maxPrice: '',
      inStockOnly: false,
      attributeFilters: {},
      sort: 'featured',
      page: 1,
    });
  };

  const togglePimAttributeValue = (attrCode: string, normalizedValue: string) => {
    setFilters((prev) => {
      const current = prev.attributeFilters[attrCode] || [];
      const exists = current.includes(normalizedValue);
      const nextVals = exists
        ? current.filter((v) => v !== normalizedValue)
        : [...current, normalizedValue];
      const nextMap = { ...prev.attributeFilters };
      if (nextVals.length === 0) delete nextMap[attrCode];
      else nextMap[attrCode] = nextVals;
      return {
        ...prev,
        attributeFilters: nextMap,
        page: 1,
      };
    });
  };

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (filters.category !== 'all' && route.kind !== 'category') {
      const c = facets?.categories.find((x) => x.slug === filters.category);
      chips.push({
        key: 'cat',
        label: c ? (lang === 'bn' ? c.labelBn : c.labelEn) : filters.category,
        onClear: () => updateFilter({ category: 'all' }),
      });
    }
    if (filters.productType !== 'all' && route.kind !== 'product-type') {
      const pt = facets?.productTypes.find((x) => x.id === filters.productType);
      chips.push({
        key: 'type',
        label: pt ? (lang === 'bn' ? pt.labelBn : pt.labelEn) : filters.productType,
        onClear: () => updateFilter({ productType: 'all' }),
      });
    }
    if (filters.brandId !== 'all') {
      const b = facets?.brands.find((x) => x.id === filters.brandId);
      chips.push({
        key: 'brand',
        label: b ? (lang === 'bn' ? b.labelBn : b.labelEn) : filters.brandId,
        onClear: () => updateFilter({ brandId: 'all' }),
      });
    }
    if (filters.sellerId !== 'all' && route.kind !== 'vendor') {
      const s = facets?.sellers.find((x) => x.id === filters.sellerId);
      chips.push({
        key: 'seller',
        label: s ? (lang === 'bn' ? s.labelBn : s.labelEn) : filters.sellerId,
        onClear: () => updateFilter({ sellerId: 'all' }),
      });
    }
    if (filters.minPrice || filters.maxPrice) {
      const minText = filters.minPrice ? formatCurrencyBdt(Number(filters.minPrice), lang) : '৳0';
      const maxText = filters.maxPrice ? formatCurrencyBdt(Number(filters.maxPrice), lang) : '∞';
      chips.push({
        key: 'price',
        label: `${minText} – ${maxText}`,
        onClear: () => updateFilter({ minPrice: '', maxPrice: '' }),
      });
    }
    if (filters.inStockOnly) {
      chips.push({
        key: 'stock',
        label: lang === 'bn' ? 'শুধু স্টকে আছে' : 'In stock only',
        onClear: () => updateFilter({ inStockOnly: false }),
      });
    }
    for (const [code, vals] of Object.entries(filters.attributeFilters)) {
      const group = facets?.pimAttributes?.find((g) => g.code === code);
      for (const val of vals) {
        const opt = group?.options.find((o) => o.valueKey === val);
        const attrTitle = group ? (lang === 'bn' ? group.nameBn : group.nameEn) : code;
        const optTitle = opt ? (lang === 'bn' ? opt.labelBn : opt.labelEn) : val;
        chips.push({
          key: `attr:${code}:${val}`,
          label: `${attrTitle}: ${optTitle}`,
          onClear: () => togglePimAttributeValue(code, val),
        });
      }
    }
    return chips;
  }, [facets, filters, lang, route.kind]);

  const renderFacetPanel = () => (
    <div className="space-y-5 text-xs">
      {/* Availability */}
      <div className="pb-4 border-b border-[#E5E4DF]">
        <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
          <span className="font-semibold text-[#18181B]">
            {lang === 'bn' ? 'শুধু স্টকে আছে' : 'In stock only'}
          </span>
          <input
            type="checkbox"
            checked={filters.inStockOnly}
            onChange={(e) => updateFilter({ inStockOnly: e.target.checked })}
            className="w-4 h-4 accent-[#14532D] rounded cursor-pointer"
          />
        </label>
      </div>

      {/* Price Range */}
      <div className="pb-4 border-b border-[#E5E4DF] space-y-2.5">
        <p className="font-semibold text-[#18181B]">
          {lang === 'bn' ? 'মূল্য সীমা (৳)' : 'Price range (৳)'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="facet-min-price" className="sr-only">
              {lang === 'bn' ? 'সর্বনিম্ন মূল্য' : 'Minimum price'}
            </label>
            <input
              id="facet-min-price"
              type="number"
              min={0}
              value={filters.minPrice}
              onChange={(e) => updateFilter({ minPrice: e.target.value })}
              placeholder={
                facets?.priceBounds.min
                  ? String(facets.priceBounds.min)
                  : lang === 'bn'
                    ? 'সর্বনিম্ন'
                    : 'Min'
              }
              className="w-full h-9 px-2.5 rounded-lg border border-[#E5E4DF] focus:border-[#14532D] bg-[#FAFAF8] focus:bg-white text-xs text-[#18181B] tabular-nums focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="facet-max-price" className="sr-only">
              {lang === 'bn' ? 'সর্বোচ্চ মূল্য' : 'Maximum price'}
            </label>
            <input
              id="facet-max-price"
              type="number"
              min={0}
              value={filters.maxPrice}
              onChange={(e) => updateFilter({ maxPrice: e.target.value })}
              placeholder={
                facets?.priceBounds.max
                  ? String(facets.priceBounds.max)
                  : lang === 'bn'
                    ? 'সর্বোচ্চ'
                    : 'Max'
              }
              className="w-full h-9 px-2.5 rounded-lg border border-[#E5E4DF] focus:border-[#14532D] bg-[#FAFAF8] focus:bg-white text-xs text-[#18181B] tabular-nums focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Department / Product Type */}
      {route.kind !== 'product-type' && facets && facets.productTypes.length > 1 && (
        <div className="pb-4 border-b border-[#E5E4DF] space-y-2">
          <p className="font-semibold text-[#18181B]">
            {lang === 'bn' ? 'পণ্যের ধরন' : 'Department'}
          </p>
          <div className="space-y-1">
            {facets.productTypes.map((opt) => {
              const selected = filters.productType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    updateFilter({
                      productType: selected ? 'all' : (opt.id as ProductType),
                    })
                  }
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#EDF5F0] text-[#14532D] font-semibold'
                      : 'text-[#52525B] hover:bg-[#F3F2EE] hover:text-[#18181B]'
                  }`}
                >
                  <span className="truncate">{lang === 'bn' ? opt.labelBn : opt.labelEn}</span>
                  <span className="text-[11px] font-mono-tabular opacity-75">
                    {formatNumber(opt.count, lang)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Categories */}
      {route.kind !== 'category' && facets && facets.categories.length > 0 && (
        <div className="pb-4 border-b border-[#E5E4DF] space-y-2">
          <p className="font-semibold text-[#18181B]">
            {lang === 'bn' ? 'বিভাগসমূহ' : 'Categories'}
          </p>
          <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
            {facets.categories.map((opt) => {
              const slug = opt.slug || opt.id;
              const selected = filters.category === slug;
              return (
                <button
                  key={slug}
                  type="button"
                  onClick={() => updateFilter({ category: selected ? 'all' : slug })}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#EDF5F0] text-[#14532D] font-semibold'
                      : 'text-[#52525B] hover:bg-[#F3F2EE] hover:text-[#18181B]'
                  }`}
                >
                  <span className="truncate">{lang === 'bn' ? opt.labelBn : opt.labelEn}</span>
                  <span className="text-[11px] font-mono-tabular opacity-75">
                    {formatNumber(opt.count, lang)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Brands */}
      {facets && facets.brands.length > 0 && (
        <div className="pb-4 border-b border-[#E5E4DF] space-y-2">
          <p className="font-semibold text-[#18181B]">{lang === 'bn' ? 'ব্র্যান্ড' : 'Brands'}</p>
          <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
            {facets.brands.map((opt) => {
              const selected = filters.brandId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateFilter({ brandId: selected ? 'all' : opt.id })}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#EDF5F0] text-[#14532D] font-semibold'
                      : 'text-[#52525B] hover:bg-[#F3F2EE] hover:text-[#18181B]'
                  }`}
                >
                  <span className="truncate">{lang === 'bn' ? opt.labelBn : opt.labelEn}</span>
                  <span className="text-[11px] font-mono-tabular opacity-75">
                    {formatNumber(opt.count, lang)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Dynamic Category-Scoped PIM Attribute Filters (OR within attribute, AND across attributes) */}
      {facets && facets.pimAttributes && facets.pimAttributes.length > 0 && (
        <div className="pb-4 border-b border-[#E5E4DF] space-y-4">
          {facets.pimAttributes.map((attrGroup) => {
            const selectedVals = filters.attributeFilters[attrGroup.code] || [];
            return (
              <div key={attrGroup.attributeId} className="space-y-2">
                <p className="font-semibold text-[#18181B]">
                  {lang === 'bn' ? attrGroup.nameBn : attrGroup.nameEn}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {attrGroup.options.map((opt) => {
                    const isSelected = selectedVals.includes(opt.valueKey);
                    return (
                      <button
                        key={opt.valueKey}
                        type="button"
                        onClick={() =>
                          togglePimAttributeValue(attrGroup.code, opt.valueKey)
                        }
                        aria-pressed={isSelected}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#14532D] bg-[#EDF5F0] text-[#14532D] font-semibold'
                            : 'border-[#E5E4DF] bg-white text-[#52525B] hover:border-[#14532D]/60 hover:text-[#18181B]'
                        }`}
                      >
                        {opt.hexColor && (
                          <span
                            aria-hidden="true"
                            className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                            style={{ backgroundColor: opt.hexColor }}
                          />
                        )}
                        <span>{lang === 'bn' ? opt.labelBn : opt.labelEn}</span>
                        <span className="font-mono-tabular opacity-70">
                          {formatNumber(opt.count, lang)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sellers */}
      {route.kind !== 'vendor' && facets && facets.sellers.length > 1 && (
        <div className="space-y-2">
          <p className="font-semibold text-[#18181B]">
            {lang === 'bn' ? 'ভেরিফায়েড সেলার' : 'Verified Sellers'}
          </p>
          <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
            {facets.sellers.map((opt) => {
              const selected = filters.sellerId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateFilter({ sellerId: selected ? 'all' : opt.id })}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#EDF5F0] text-[#14532D] font-semibold'
                      : 'text-[#52525B] hover:bg-[#F3F2EE] hover:text-[#18181B]'
                  }`}
                >
                  <span className="truncate">{lang === 'bn' ? opt.labelBn : opt.labelEn}</span>
                  <span className="text-[11px] font-mono-tabular opacity-75">
                    {formatNumber(opt.count, lang)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {activeFilterChips.length > 0 && (
        <button
          type="button"
          onClick={resetFilters}
          className="w-full h-9 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#F3F2EE] text-[#18181B] text-xs font-semibold cursor-pointer transition-colors"
        >
          {lang === 'bn' ? 'সব ফিল্টার রিসেট করুন' : 'Reset all filters'}
        </button>
      )}
    </div>
  );

  return (
    <main className="bg-[#FAFAF8] min-h-[75vh] pb-24 md:pb-16">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#52525B]">
          <AppLink
            to={{ kind: 'home' }}
            onNavigate={onNavigate}
            className="hover:text-[#14532D] font-medium inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'হোম' : 'Home'}</span>
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-[#71717A]" aria-hidden="true" />
          <span className="text-[#18181B] font-semibold truncate">{headerMeta.title}</span>
        </nav>

        {/* Archive Header */}
        <section className="bg-white border border-[#E5E4DF] rounded-xl p-4 sm:p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#14532D]">
              {headerMeta.eyebrow}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#18181B] tracking-tight">
                {headerMeta.title}
              </h1>
              {headerMeta.vendor?.verified && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EDF5F0] text-[#14532D] text-[11px] font-semibold">
                  <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'ভেরিফায়েড' : 'Verified'}</span>
                </span>
              )}
            </div>
            {headerMeta.description && (
              <p className="text-xs sm:text-sm text-[#52525B] max-w-2xl flex items-center gap-1.5">
                {headerMeta.vendor && <MapPin className="w-3.5 h-3.5 shrink-0 text-[#14532D]" aria-hidden="true" />}
                <span>{headerMeta.description}</span>
              </p>
            )}
          </div>

          {route.kind === 'search' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onNavigate({ kind: 'search', query: inlineSearch.trim() });
              }}
              className="w-full md:w-80 flex items-stretch border border-[#E5E4DF] focus-within:border-[#14532D] rounded-lg overflow-hidden bg-[#FAFAF8] focus-within:bg-white"
            >
              <label htmlFor="archive-refine-search" className="sr-only">
                {lang === 'bn' ? 'আবার খুঁজুন' : 'Refine search'}
              </label>
              <input
                id="archive-refine-search"
                type="search"
                value={inlineSearch}
                onChange={(e) => setInlineSearch(e.target.value)}
                placeholder={lang === 'bn' ? 'পণ্য, বই, লেখক বা SKU...' : 'Product, book, author or SKU...'}
                className="flex-1 h-10 px-3 text-xs text-[#18181B] bg-transparent focus:outline-none"
              />
              <button
                type="submit"
                className="h-10 px-3.5 bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </form>
          )}
        </section>

        {/* Main 2-Column Layout: Desktop Facets Sidebar + Results Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <aside
            aria-label={lang === 'bn' ? 'ফিল্টারসমূহ' : 'Filters'}
            className="hidden lg:block lg:col-span-3 bg-white border border-[#E5E4DF] rounded-xl p-5 sticky top-28"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-[#18181B]">
                {lang === 'bn' ? 'ফিল্টার' : 'Filter Results'}
              </h2>
              {activeFilterChips.length > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  {lang === 'bn' ? 'রিসেট' : 'Clear'}
                </button>
              )}
            </div>
            {renderFacetPanel()}
          </aside>

          <div className="lg:col-span-9 space-y-4 min-w-0">
            {/* Toolbar: Count + Mobile Filter Trigger + Sort + Grid/List */}
            <div className="bg-white border border-[#E5E4DF] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(true)}
                  className="lg:hidden h-9 px-3 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#14532D]" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'ফিল্টার' : 'Filters'}</span>
                  {activeFilterChips.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[#14532D] text-white text-[10px] font-mono-tabular">
                      {formatNumber(activeFilterChips.length, lang)}
                    </span>
                  )}
                </button>
                <p className="text-xs text-[#52525B] font-mono-tabular">
                  {fetching
                    ? lang === 'bn'
                      ? 'লোড হচ্ছে...'
                      : 'Loading...'
                    : lang === 'bn'
                      ? `${formatNumber(total, 'bn')}টি পণ্য পাওয়া গেছে`
                      : `${formatNumber(total, 'en')} products found`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="archive-sort-select" className="sr-only">
                  {lang === 'bn' ? 'সাজান' : 'Sort by'}
                </label>
                <select
                  id="archive-sort-select"
                  value={filters.sort}
                  onChange={(e) => updateFilter({ sort: e.target.value as CatalogSortKey })}
                  className="h-9 px-2.5 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] text-xs font-medium text-[#18181B] focus:border-[#14532D] focus:outline-none cursor-pointer"
                >
                  <option value="featured">{lang === 'bn' ? 'জনপ্রিয়তা' : 'Featured'}</option>
                  <option value="newest">{lang === 'bn' ? 'নতুন আগমন' : 'Newest'}</option>
                  <option value="price_asc">{lang === 'bn' ? 'দাম: কম থেকে বেশি' : 'Price: Low to High'}</option>
                  <option value="price_desc">{lang === 'bn' ? 'দাম: বেশি থেকে কম' : 'Price: High to Low'}</option>
                  <option value="rating">{lang === 'bn' ? 'সর্বোচ্চ রেটিং' : 'Top Rated'}</option>
                </select>

                <div className="hidden sm:inline-flex rounded-lg border border-[#E5E4DF] p-0.5 bg-[#FAFAF8]">
                  <button
                    type="button"
                    onClick={() => setViewLayout('grid')}
                    aria-label="Grid view"
                    aria-pressed={viewLayout === 'grid'}
                    className={`p-1.5 rounded-md cursor-pointer ${
                      viewLayout === 'grid' ? 'bg-white text-[#14532D] shadow-2xs' : 'text-[#71717A]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewLayout('list')}
                    aria-label="List view"
                    aria-pressed={viewLayout === 'list'}
                    className={`p-1.5 rounded-md cursor-pointer ${
                      viewLayout === 'list' ? 'bg-white text-[#14532D] shadow-2xs' : 'text-[#71717A]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Active Filter Chips */}
            {activeFilterChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {activeFilterChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onClear}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EDF5F0] border border-[#C5DFCF] text-[#14532D] text-xs font-semibold cursor-pointer hover:bg-[#DCECE2]"
                  >
                    <span>{chip.label}</span>
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-semibold text-[#52525B] hover:text-[#14532D] underline underline-offset-2 cursor-pointer"
                >
                  {lang === 'bn' ? 'সব মুছুন' : 'Clear all'}
                </button>
              </div>
            )}

            {/* Error State */}
            {fetchError && (
              <div
                role="alert"
                className="bg-white border border-red-200 rounded-xl p-6 text-center space-y-2"
              >
                <p className="text-sm font-semibold text-red-700">{fetchError}</p>
                <button
                  type="button"
                  onClick={() => updateFilter({ page: filters.page })}
                  className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                >
                  {lang === 'bn' ? 'আবার চেষ্টা করুন' : 'Try again'}
                </button>
              </div>
            )}

            {/* Loading Skeleton */}
            {fetching && !fetchError && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[#E5E4DF] bg-white overflow-hidden animate-pulse"
                  >
                    <div className="aspect-[4/3] bg-[#F3F2EE]" />
                    <div className="p-3.5 space-y-2.5">
                      <div className="h-3 w-1/3 bg-[#F3F2EE] rounded" />
                      <div className="h-4 w-4/5 bg-[#F3F2EE] rounded" />
                      <div className="h-4 w-1/3 bg-[#F3F2EE] rounded" />
                      <div className="h-8 w-full bg-[#F3F2EE] rounded-lg" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Empty State with Truthful Suggestions */}
            {!fetching && !fetchError && items.length === 0 && (
              <div className="bg-white border border-[#E5E4DF] rounded-xl p-8 text-center space-y-4">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-[#18181B]">
                    {lang === 'bn' ? 'কোনো পণ্য পাওয়া যায়নি' : 'No matching products found'}
                  </h2>
                  <p className="text-xs text-[#52525B] max-w-md mx-auto">
                    {lang === 'bn'
                      ? 'অন্য কোনো শব্দ দিয়ে খুঁজুন অথবা চালু থাকা ফিল্টারগুলো কমিয়ে দেখুন।'
                      : 'Try a different keyword, check spelling, or widen your active filters.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {activeFilterChips.length > 0 && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="h-9 px-4 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold cursor-pointer"
                    >
                      {lang === 'bn' ? 'ফিল্টার রিসেট করুন' : 'Reset filters'}
                    </button>
                  )}
                  <AppLink
                    to={{ kind: 'shop' }}
                    onNavigate={onNavigate}
                    className="h-9 px-4 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] hover:bg-[#F3F2EE] text-[#18181B] text-xs font-semibold inline-flex items-center"
                  >
                    {lang === 'bn' ? 'সব পণ্য দেখুন' : 'Browse all products'}
                  </AppLink>
                </div>
                {suggestions.length > 0 && (
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
                    <span className="text-[#71717A]">
                      {lang === 'bn' ? 'জনপ্রিয় বিভাগ:' : 'Popular categories:'}
                    </span>
                    {suggestions.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => onNavigate({ kind: 'search', query: term })}
                        className="px-2.5 py-1 rounded-lg bg-[#F3F2EE] hover:bg-[#EDF5F0] text-[#18181B] hover:text-[#14532D] font-medium cursor-pointer"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Results Grid / List */}
            {!fetching && !fetchError && items.length > 0 && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:hidden">
                  {items.map((product) => (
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
                    viewLayout === 'list'
                      ? 'hidden sm:flex sm:flex-col gap-3'
                      : 'hidden sm:grid sm:grid-cols-2 md:grid-cols-3 gap-4'
                  }
                >
                  {items.map((product) => (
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

                {/* Server Pagination */}
                {totalPages > 1 && (
                  <nav
                    aria-label="Pagination"
                    className="pt-4 flex items-center justify-center gap-2"
                  >
                    <button
                      type="button"
                      disabled={filters.page <= 1}
                      onClick={() => {
                        updateFilter({ page: Math.max(1, filters.page - 1) });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="h-9 px-3 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#F3F2EE] disabled:opacity-40 text-xs font-semibold text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{lang === 'bn' ? 'পূর্ববর্তী' : 'Prev'}</span>
                    </button>
                    <span className="px-3 text-xs font-mono-tabular text-[#52525B]">
                      {lang === 'bn'
                        ? `পৃষ্ঠা ${formatNumber(filters.page, 'bn')} / ${formatNumber(totalPages, 'bn')}`
                        : `Page ${filters.page} of ${totalPages}`}
                    </span>
                    <button
                      type="button"
                      disabled={filters.page >= totalPages}
                      onClick={() => {
                        updateFilter({ page: Math.min(totalPages, filters.page + 1) });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="h-9 px-3 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#F3F2EE] disabled:opacity-40 text-xs font-semibold text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{lang === 'bn' ? 'পরবর্তী' : 'Next'}</span>
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Facet Bottom Sheet */}
      {mobileFilterOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'bn' ? 'ফিল্টারসমূহ' : 'Filters'}
          className="lg:hidden fixed inset-0 z-50 bg-black/45 flex items-end"
          onClick={() => setMobileFilterOpen(false)}
        >
          <div
            className="w-full max-h-[82vh] bg-white rounded-t-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-[#E5E4DF] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#18181B]">
                {lang === 'bn' ? 'ফিল্টার করুন' : 'Filter Results'}
              </h2>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close filters'}
                className="p-1.5 rounded-lg text-[#52525B] hover:bg-[#F3F2EE] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">{renderFacetPanel()}</div>
            <div className="p-3.5 border-t border-[#E5E4DF] bg-[#FAFAF8]">
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="w-full h-11 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'bn'
                  ? `ফলাফল দেখুন (${formatNumber(total, 'bn')})`
                  : `Show ${formatNumber(total, 'en')} results`}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
