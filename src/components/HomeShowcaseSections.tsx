import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  MapPin,
  ShoppingCart,
} from 'lucide-react';
import { getProductType, type Language, type ProductRecord } from '../shared/commerce';
import type { AppRoute } from '../shared/router';
import {
  deriveProductCardPresentation,
  formatBdtPrice,
  getInitialVariantId,
  isVariableProduct,
} from '../shared/productCardModel';
import {
  formatNumber,
  formatPaddedNumber,
  localizeFileFormat,
  localizeSellerName,
} from '../shared/localeFormat';
import type { MainCategorySection } from '../shared/homeSections';
import { AppLink } from './AppLink';
import { CommerceCtaButton, CommerceCtaLink } from './CommerceCtaButton';
import { MobileProductTile } from './MobileProductTile';
import { ProductCard } from './ProductCard';
import { ProductPlateVisual } from './ProductPlateVisual';
import { useWishlist } from './WishlistContext';
import ProductList, { type ProductItem } from './ui/shadcn-studio-product-list-01';
import ProductCard1, { type ProductCard1Item } from './ui/product-card-1';

interface SharedShowcaseProps {
  lang: Language;
  sellerSlugById: Map<string, string>;
  recentlyAddedKey: string | null;
  onNavigate: (route: AppRoute) => void;
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  onBuyNow: (product: ProductRecord, variantId: string) => void;
}

/**
 * Enforces storefront CTA contract consistently across custom editorial layouts:
 * - Variable products -> single Buy Now CTA navigating to product detail page
 * - Single-variant products -> both Add to Cart and Buy Now CTAs
 */
function ShowcaseProductActions({
  product,
  lang,
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  onBuyNow,
  size = 'sm',
  compact = false,
}: {
  product: ProductRecord;
  lang: Language;
  recentlyAddedKey: string | null;
  onNavigate: (route: AppRoute) => void;
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  onBuyNow: (product: ProductRecord, variantId: string) => void;
  size?: 'xs' | 'sm' | 'md';
  compact?: boolean;
}) {
  const isBn = lang === 'bn';
  const variantId = getInitialVariantId(product);
  const hasVariants = isVariableProduct(product);
  const presentation = deriveProductCardPresentation(product, variantId, lang, true);
  const isOut = presentation.stock === 'out-of-stock';
  const isAdded = Boolean(
    recentlyAddedKey && variantId && recentlyAddedKey === `${product.id}:${variantId}`
  );

  if (hasVariants) {
    return (
      <CommerceCtaLink
        variant="buy"
        size={size}
        to={{ kind: 'product', slug: product.slug }}
        onNavigate={onNavigate}
        className={compact ? '' : 'w-full'}
      >
        <span>{isBn ? 'এখনই কিনুন' : 'Buy Now'}</span>
      </CommerceCtaLink>
    );
  }

  return (
    <div className={`flex items-center gap-2 ${compact ? '' : 'w-full'}`}>
      <CommerceCtaButton
        variant="cart"
        size={size}
        disabled={isOut || !variantId}
        onClick={() => variantId && onAddToCart(product, variantId)}
        className={compact ? '' : 'flex-1'}
      >
        {isAdded ? (
          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ShoppingCart className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>
          {isAdded
            ? isBn
              ? 'যুক্ত হয়েছে'
              : 'Added'
            : isBn
              ? 'ব্যাগে যোগ'
              : 'Add to Cart'}
        </span>
      </CommerceCtaButton>
      <CommerceCtaButton
        variant="buy"
        size={size}
        disabled={isOut || !variantId}
        onClick={() => variantId && onBuyNow(product, variantId)}
        className={compact ? '' : 'flex-1'}
      >
        <span>{isBn ? 'এখনই কিনুন' : 'Buy Now'}</span>
      </CommerceCtaButton>
    </div>
  );
}

function getPriceSnapshot(product: ProductRecord, lang: Language) {
  const variantId = getInitialVariantId(product);
  const pres = deriveProductCardPresentation(product, variantId, lang, true);
  const displayPrice = pres.salePrice ?? pres.price ?? 0;
  const originalPrice = pres.salePrice && pres.price ? pres.price : null;
  const savingsPct =
    originalPrice && originalPrice > displayPrice
      ? Math.round(((originalPrice - displayPrice) / originalPrice) * 100)
      : 0;
  return {
    displayPrice,
    originalPrice,
    savingsPct,
    hasVariants: isVariableProduct(product),
    variantCount: product.variants.length,
    pres,
  };
}

/* ============================================================================
 * 1. FEATURED PRODUCTS — Asymmetric Editorial Bento Showcase
 *    Desktop: 5-col Warm Paper Lead Feature Plate + 7-col 2×2 Horizontal Cards
 *    Mobile:  1 Full-Width Lead Feature Card + 2-col Compact Pair Below
 * ==========================================================================*/
export function HomeFeaturedSection({
  products,
  lang,
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  onBuyNow,
  variant,
}: SharedShowcaseProps & {
  products: ProductRecord[];
  variant: 'desktop' | 'mobile';
}) {
  const isBn = lang === 'bn';
  if (products.length === 0) return null;

  const lead = products[0];
  const secondary = products.slice(1, 5);
  const leadTitle = isBn ? lead.titleBn : lead.titleEn;
  const leadSubtitle = isBn ? lead.subtitleBn : lead.subtitleEn;
  const leadSnap = getPriceSnapshot(lead, lang);

  if (variant === 'mobile') {
    return (
      <section
        aria-label={isBn ? 'ফিচারড প্রোডাক্ট' : 'Featured Products'}
        className="space-y-3.5"
      >
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B45309]">
              {isBn ? 'সম্পাদকের নির্বাচন' : "Editor's Pick"}
            </p>
            <h2 className="font-editorial text-[19px] font-bold tracking-tight text-[#18181B] mt-0.5">
              {isBn ? 'ফিচারড প্রোডাক্ট' : 'Featured Products'}
            </h2>
          </div>
          <AppLink
            to={{ kind: 'shop' }}
            onNavigate={onNavigate}
            className="inline-flex items-center gap-0.5 text-[12.5px] font-semibold text-[#14532D] shrink-0"
          >
            <span>{isBn ? 'সব দেখুন' : 'See all'}</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </AppLink>
        </div>

        {/* Lead Warm Paper Feature Card */}
        <article className="bg-white border border-[#E5E4DF] rounded-2xl overflow-hidden">
          <AppLink
            to={{ kind: 'product', slug: lead.slug }}
            onNavigate={onNavigate}
            className="block aspect-[16/10] bg-[#F3F2EE] overflow-hidden"
          >
            {lead.imageUrl ? (
              <img
                src={lead.imageUrl}
                alt={leadTitle}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <ProductPlateVisual product={lead} lang={lang} className="w-full h-full" />
            )}
          </AppLink>
          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#52525B]">
              <span className="font-semibold text-[#14532D] truncate">
                {isBn ? lead.categoryBn : lead.categoryEn}
              </span>
              {leadSnap.hasVariants && (
                <span className="shrink-0 font-mono-tabular">
                  {formatNumber(leadSnap.variantCount, lang)} {isBn ? 'টি অপশন' : 'options'}
                </span>
              )}
            </div>
            <AppLink
              to={{ kind: 'product', slug: lead.slug }}
              onNavigate={onNavigate}
              className="block font-editorial text-[17px] font-bold text-[#18181B] leading-snug"
            >
              {leadTitle}
            </AppLink>
            <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">{leadSubtitle}</p>
            <div className="flex items-baseline gap-2 pt-0.5">
              <span className="font-mono-tabular text-lg font-bold text-[#14532D]">
                {formatBdtPrice(leadSnap.displayPrice, lang)}
              </span>
              {leadSnap.originalPrice && (
                <span className="font-mono-tabular text-xs text-[#71717A] line-through">
                  {formatBdtPrice(leadSnap.originalPrice, lang)}
                </span>
              )}
              {leadSnap.savingsPct > 0 && (
                <span className="text-[11px] font-semibold text-[#B45309] font-mono-tabular">
                  {formatNumber(leadSnap.savingsPct, lang)}% {isBn ? 'ছাড়' : 'off'}
                </span>
              )}
            </div>
            <div className="pt-1">
              <ShowcaseProductActions
                product={lead}
                lang={lang}
                recentlyAddedKey={recentlyAddedKey}
                onNavigate={onNavigate}
                onAddToCart={onAddToCart}
                onBuyNow={onBuyNow}
                size="sm"
              />
            </div>
          </div>
        </article>

        {/* Secondary 2-Col Compact Tiles */}
        {secondary.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {secondary.slice(0, 4).map((item) => (
              <MobileProductTile
                key={item.id}
                product={item}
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
    );
  }

  return (
    <section
      aria-label={isBn ? 'ফিচারড প্রোডাক্ট' : 'Featured Products'}
      className="space-y-6"
    >
      <div className="flex items-end justify-between gap-4 pb-4 border-b border-[#E5E4DF]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B45309]">
            {isBn ? 'সম্পাদকের বিশেষ নির্বাচন' : "Editor's Curated Selection"}
          </p>
          <h2 className="font-editorial text-2xl font-bold tracking-tight text-[#18181B] mt-0.5">
            {isBn ? 'ফিচারড প্রোডাক্ট' : 'Featured Products'}
          </h2>
        </div>

        <AppLink
          to={{ kind: 'shop' }}
          onNavigate={onNavigate}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D] hover:underline transition-colors shrink-0"
        >
          <span>{isBn ? 'সব ফিচারড দেখুন' : 'View all featured'}</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </AppLink>
      </div>

      {/* 12-Col Asymmetric Bento: 5-Col Lead Feature Plate + 7-Col 2×2 Horizontal Plates */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <article className="lg:col-span-5 bg-white border border-[#E5E4DF] rounded-2xl overflow-hidden flex flex-col justify-between group">
          <div>
            <AppLink
              to={{ kind: 'product', slug: lead.slug }}
              onNavigate={onNavigate}
              className="block relative aspect-[4/3] bg-[#F3F2EE] overflow-hidden"
            >
              {lead.imageUrl ? (
                <img
                  src={lead.imageUrl}
                  alt={leadTitle}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              ) : (
                <ProductPlateVisual product={lead} lang={lang} className="w-full h-full" />
              )}
              {leadSnap.savingsPct > 0 && (
                <span className="absolute top-3.5 left-3.5 px-2.5 py-1 rounded-md bg-[#FEF6EC] border border-[#F5D5AD] text-[#B45309] text-[11px] font-bold font-mono-tabular shadow-xs">
                  {formatNumber(leadSnap.savingsPct, lang)}% {isBn ? 'ছাড়' : 'OFF'}
                </span>
              )}
            </AppLink>

            <div className="p-6 pb-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs text-[#52525B]">
                <span className="font-semibold text-[#14532D]">
                  {isBn ? lead.categoryBn : lead.categoryEn}
                </span>
                <span className="text-[#71717A]">
                  {localizeSellerName(lead.sellerName, undefined, lang)}
                </span>
              </div>

              <AppLink
                to={{ kind: 'product', slug: lead.slug }}
                onNavigate={onNavigate}
                className="block font-editorial text-xl font-bold text-[#18181B] group-hover:text-[#14532D] leading-snug transition-colors"
              >
                {leadTitle}
              </AppLink>

              <p className="text-xs sm:text-[13px] text-[#52525B] leading-relaxed line-clamp-2">
                {leadSubtitle}
              </p>
            </div>
          </div>

          <div className="px-6 pb-6 pt-3 border-t border-[#E5E4DF] space-y-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="font-mono-tabular text-2xl font-bold text-[#14532D]">
                  {formatBdtPrice(leadSnap.displayPrice, lang)}
                </span>
                {leadSnap.originalPrice && (
                  <span className="font-mono-tabular text-xs text-[#71717A] line-through">
                    {formatBdtPrice(leadSnap.originalPrice, lang)}
                  </span>
                )}
              </div>
              {leadSnap.hasVariants && (
                <span className="text-xs text-[#71717A] font-mono-tabular">
                  {formatNumber(leadSnap.variantCount, lang)}{' '}
                  {isBn ? 'টি ভ্যারিয়েশন' : 'options'}
                </span>
              )}
            </div>

            <ShowcaseProductActions
              product={lead}
              lang={lang}
              recentlyAddedKey={recentlyAddedKey}
              onNavigate={onNavigate}
              onAddToCart={onAddToCart}
              onBuyNow={onBuyNow}
              size="md"
            />
          </div>
        </article>

        {/* Right 7 Cols: 2x2 Crisp Horizontal Split Feature Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {secondary.map((item) => {
            const title = isBn ? item.titleBn : item.titleEn;
            const subtitle = isBn ? item.subtitleBn : item.subtitleEn;
            const snap = getPriceSnapshot(item, lang);
            return (
              <article
                key={item.id}
                className="bg-white border border-[#E5E4DF] hover:border-[#14532D]/40 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(20,83,45,0.06)] group"
              >
                <div className="flex items-start gap-4">
                  <AppLink
                    to={{ kind: 'product', slug: item.slug }}
                    onNavigate={onNavigate}
                    className="w-[116px] h-[132px] rounded-xl bg-[#F3F2EE] overflow-hidden shrink-0 border border-[#E5E4DF]"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <ProductPlateVisual product={item} lang={lang} className="w-full h-full" />
                    )}
                  </AppLink>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-[11px] font-semibold text-[#14532D] truncate">
                      {isBn ? item.categoryBn : item.categoryEn}
                    </p>
                    <AppLink
                      to={{ kind: 'product', slug: item.slug }}
                      onNavigate={onNavigate}
                      className="block font-editorial text-[15px] font-bold text-[#18181B] group-hover:text-[#14532D] leading-snug line-clamp-2 transition-colors"
                    >
                      {title}
                    </AppLink>
                    {subtitle && (
                      <p className="text-[11.5px] text-[#52525B] leading-relaxed line-clamp-2">
                        {subtitle}
                      </p>
                    )}
                    <div className="flex flex-wrap items-baseline gap-1.5 pt-1">
                      <span className="font-mono-tabular text-base font-bold text-[#14532D]">
                        {formatBdtPrice(snap.displayPrice, lang)}
                      </span>
                      {snap.originalPrice && (
                        <span className="font-mono-tabular text-[11px] text-[#71717A] line-through">
                          {formatBdtPrice(snap.originalPrice, lang)}
                        </span>
                      )}
                    </div>
                    {snap.hasVariants && (
                      <p className="text-[11px] text-emerald-700 font-medium">
                        {isBn
                          ? `স্টকে আছে · ${formatNumber(snap.variantCount, 'bn')}টি ভ্যারিয়েশন`
                          : `In stock · ${snap.variantCount} options`}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-zinc-100">
                  <ShowcaseProductActions
                    product={item}
                    lang={lang}
                    recentlyAddedKey={recentlyAddedKey}
                    onNavigate={onNavigate}
                    onAddToCart={onAddToCart}
                    onBuyNow={onBuyNow}
                    size="sm"
                  />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * 2. NEW ARRIVALS — Deep Ink Architectural Runway Carousel
 *    Distinct dark #14202B band with elevated crisp white scroll-snap tiles
 * ==========================================================================*/
export function HomeNewArrivalsSection({
  products,
  lang,
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  onBuyNow,
  variant,
}: SharedShowcaseProps & {
  products: ProductRecord[];
  variant: 'desktop' | 'mobile';
}) {
  const isBn = lang === 'bn';
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    syncScroll();
    const el = trackRef.current;
    if (!el) return;
    el.addEventListener('scroll', syncScroll, { passive: true });
    window.addEventListener('resize', syncScroll);
    return () => {
      el.removeEventListener('scroll', syncScroll);
      window.removeEventListener('resize', syncScroll);
    };
  }, [products.length, syncScroll]);

  const scrollByStep = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(260, Math.round(el.clientWidth * 0.72)), behavior: 'smooth' });
  };

  if (products.length === 0) return null;

  const isMobile = variant === 'mobile';

  return (
    <section
      aria-label={isBn ? 'নতুন আগত প্রোডাক্ট' : 'New Arrivals'}
      className={`bg-[#14532D] text-white ${
        isMobile ? 'rounded-2xl p-4 space-y-4' : 'rounded-2xl p-7 lg:p-8 space-y-6'
      }`}
    >
      <div className="flex items-end justify-between gap-4 border-b border-white/15 pb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FDE68A]">
            {isBn ? 'সদ্য সংযোজিত কালেকশন' : 'Freshly Added'}
          </p>
          <h2
            className={`font-editorial font-bold tracking-tight text-white mt-0.5 ${
              isMobile ? 'text-[19px]' : 'text-2xl'
            }`}
          >
            {isBn ? 'নতুন আগত প্রোডাক্ট' : 'New Arrivals'}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isMobile && (
            <AppLink
              to={{ kind: 'shop' }}
              onNavigate={onNavigate}
              className="text-xs font-medium text-white/80 hover:text-white mr-2 transition-colors"
            >
              {isBn ? 'সব দেখুন' : 'Explore all'}
            </AppLink>
          )}
          <button
            type="button"
            onClick={() => scrollByStep(-1)}
            disabled={!canPrev}
            aria-label={isBn ? 'পূর্ববর্তী নতুন পণ্য' : 'Previous new arrivals'}
            className="w-8 h-8 rounded-lg border border-white/20 bg-white/5 hover:bg-white/15 text-white disabled:opacity-30 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollByStep(1)}
            disabled={!canNext}
            aria-label={isBn ? 'পরবর্তী নতুন পণ্য' : 'Next new arrivals'}
            className="w-8 h-8 rounded-lg border border-white/20 bg-white/5 hover:bg-white/15 text-white disabled:opacity-30 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className={`flex overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1 ${
          isMobile ? 'gap-3 -mx-1 px-1' : 'gap-4'
        }`}
      >
        {products.map((item) => {
          const title = isBn ? item.titleBn : item.titleEn;
          const snap = getPriceSnapshot(item, lang);
          const isDigital = getProductType(item) === 'digital';
          return (
            <article
              key={item.id}
              className={`${
                isMobile ? 'w-[228px]' : 'w-[264px]'
              } shrink-0 snap-start bg-white text-zinc-900 rounded-2xl overflow-hidden flex flex-col justify-between shadow-[0_8px_24px_rgba(0,0,0,0.22)] group`}
            >
              <div>
                <AppLink
                  to={{ kind: 'product', slug: item.slug }}
                  onNavigate={onNavigate}
                  className="block relative aspect-[4/3] bg-zinc-100 overflow-hidden"
                >
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <ProductPlateVisual product={item} lang={lang} className="w-full h-full" />
                  )}
                </AppLink>

                <div className="p-3.5 pb-2 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#52525B] min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-[#14532D] text-[#FDE68A] text-[9.5px] font-bold tracking-wide uppercase shrink-0">
                      {isBn ? 'নতুন' : 'New'}
                    </span>
                    <span className="truncate">
                      {isBn ? item.categoryBn : item.categoryEn}
                      {isDigital ? ` · ${isBn ? 'ডিজিটাল' : 'Digital'}` : ''}
                    </span>
                  </div>
                  <AppLink
                    to={{ kind: 'product', slug: item.slug }}
                    onNavigate={onNavigate}
                    className="block text-[14px] font-bold text-[#18181B] group-hover:text-[#14532D] leading-snug line-clamp-2 min-h-[2.45rem]"
                  >
                    {title}
                  </AppLink>
                </div>
              </div>

              <div className="px-3.5 pb-3.5 pt-2 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono-tabular text-[15px] font-bold text-zinc-950">
                      {formatBdtPrice(snap.displayPrice, lang)}
                    </span>
                    {snap.originalPrice && (
                      <span className="font-mono-tabular text-[11px] text-zinc-400 line-through">
                        {formatBdtPrice(snap.originalPrice, lang)}
                      </span>
                    )}
                  </div>
                  {snap.hasVariants && (
                    <span className="text-[10.5px] text-zinc-500 font-mono-tabular">
                      {formatNumber(snap.variantCount, lang)} {isBn ? 'অপশন' : 'opts'}
                    </span>
                  )}
                </div>

                <ShowcaseProductActions
                  product={item}
                  lang={lang}
                  recentlyAddedKey={recentlyAddedKey}
                  onNavigate={onNavigate}
                  onAddToCart={onAddToCart}
                  onBuyNow={onBuyNow}
                  size="xs"
                />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/* ============================================================================
 * 3. MAIN CATEGORY SECTIONS — Distinct Architectural Template Per Category
 * ==========================================================================*/
function localizeElectronicsSubtag(raw: string, lang: Language): string {
  if (lang !== 'bn') return raw;
  const map: Record<string, string> = {
    'Diabetes Care': 'ডায়াবেটিস কেয়ার',
    'Portable WiFi Camera': 'ওয়াইফাই ক্যামেরা',
    'Exhaust Fan': 'এগজস্ট ফ্যান',
    'Pest Control': 'পেস্ট কন্ট্রোল',
    'Electronics & Care': 'ইলেকট্রনিক্স ও কেয়ার',
  };
  return map[raw] || raw;
}

function SlateCategoryCarousel({
  section,
  lang,
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  isMobile,
}: SharedShowcaseProps & { section: MainCategorySection; isMobile: boolean }) {
  const isBn = lang === 'bn';
  const { isWishlisted, toggleWishlist } = useWishlist();
  const title = isBn ? section.nameBn : section.nameEn;

  const items: ProductItem[] = section.products.map((product) => {
    const productTitle = isBn ? product.titleBn : product.titleEn;
    const variantId = getInitialVariantId(product);
    const snap = getPriceSnapshot(product, lang);
    const isOut = snap.pres.stock === 'out-of-stock';
    const isAdded = Boolean(
      recentlyAddedKey && variantId && recentlyAddedKey === `${product.id}:${variantId}`
    );

    const primaryBadge = localizeElectronicsSubtag(
      product.categoryEn || (isBn ? section.nameBn : section.nameEn),
      lang
    );
    const secondaryBadge = snap.hasVariants
      ? isBn
        ? `${formatNumber(snap.variantCount, 'bn')}টি অপশন`
        : `${snap.variantCount} Options`
      : localizeSellerName(product.sellerName, undefined, lang);

    const badges = Array.from(new Set([primaryBadge, secondaryBadge].filter(Boolean))).slice(0, 2);

    const regularPrice = snap.originalPrice ?? snap.displayPrice;
    const salePrice = snap.originalPrice ? snap.displayPrice : null;

    return {
      id: product.id,
      href: `/product/${product.slug}`,
      image: product.imageUrl,
      imgAlt: productTitle,
      fallbackVisual: (
        <ProductPlateVisual product={product} lang={lang} className="w-full h-full" />
      ),
      name: productTitle,
      price: regularPrice,
      salePrice,
      saleBadgeLabel: isBn ? 'সেল' : 'Sale',
      formattedPrice: formatBdtPrice(regularPrice, lang),
      formattedSalePrice: salePrice ? formatBdtPrice(salePrice, lang) : null,
      badges,
      liked: isWishlisted(product.id),
      addedToCart: isAdded,
      cartDisabled: !snap.hasVariants && (isOut || !variantId),
      likeLabel: isBn ? 'পছন্দের তালিকায় রাখুন' : 'Save to wishlist',
      cartTextLabel: isBn ? 'কিনুন' : 'Buy',
      cartAddedLabel: isBn ? 'যুক্ত' : 'Added',
      cartLabel: snap.hasVariants
        ? isBn
          ? 'অপশন দেখে কিনুন'
          : 'Select options & Buy Now'
        : isBn
          ? 'কিনুন (ব্যাগে যোগ)'
          : 'Buy (Add to cart)',
      onOpen: () => onNavigate({ kind: 'product', slug: product.slug }),
      onToggleLike: () => toggleWishlist(product.id),
      onCartAction: () => {
        if (snap.hasVariants) {
          onNavigate({ kind: 'product', slug: product.slug });
        } else if (variantId) {
          onAddToCart(product, variantId);
        }
      },
    };
  });

  return (
    <ProductList
      products={items}
      eyebrow={`${isBn ? 'ক্যাটাগরি কালেকশন' : 'Curated Collection'} · ${formatNumber(section.totalCount, lang)} ${isBn ? 'টি পণ্য' : 'items'}`}
      heading={title}
      viewAllLabel={
        isBn
          ? `সব ${formatNumber(section.totalCount, 'bn')}টি দেখুন`
          : `View all ${section.totalCount}`
      }
      viewAllHref={`/category/${section.slug}`}
      onViewAll={(e) => {
        e.preventDefault();
        onNavigate({ kind: 'category', slug: section.slug });
      }}
      prevLabel={isBn ? 'পূর্ববর্তী পণ্য' : 'Previous products'}
      nextLabel={isBn ? 'পরবর্তী পণ্য' : 'Next products'}
    />
  );
}

export function HomeMainCategorySections({
  sections,
  lang,
  sellerSlugById,
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  onBuyNow,
  variant,
}: SharedShowcaseProps & {
  sections: MainCategorySection[];
  variant: 'desktop' | 'mobile';
}) {
  const isBn = lang === 'bn';
  const isMobile = variant === 'mobile';

  if (sections.length === 0) return null;

  return (
    <div className={isMobile ? 'space-y-6' : 'space-y-12'}>
      {sections.map((section) => {
        const title = isBn ? section.nameBn : section.nameEn;

        /* TEMPLATE 1: Organic Pantry — Clean Flush ProductCard1 Grid (Desktop 4-col max 8 · Mobile 2-col max 6) */
        if (section.layoutVariant === 'heritage-split') {
          const maxVisible = isMobile ? 6 : 8;
          const organicItems: ProductCard1Item[] = section.products
            .slice(0, maxVisible)
            .map((product) => {
              const itemTitle = isBn ? product.titleBn : product.titleEn;
              const variantId = getInitialVariantId(product);
              const snap = getPriceSnapshot(product, lang);
              const isOut = snap.pres.stock === 'out-of-stock';
              const isAdded = Boolean(
                recentlyAddedKey && variantId && recentlyAddedKey === `${product.id}:${variantId}`
              );

              return {
                id: product.id,
                href: `/product/${product.slug}`,
                title: itemTitle,
                image: product.imageUrl,
                fallbackVisual: (
                  <ProductPlateVisual product={product} lang={lang} className="w-full h-full" />
                ),
                price: snap.displayPrice,
                originalPrice: snap.originalPrice,
                formattedPrice: formatBdtPrice(snap.displayPrice, lang),
                formattedOriginalPrice: snap.originalPrice
                  ? formatBdtPrice(snap.originalPrice, lang)
                  : null,
                hasVariants: snap.hasVariants,
                addedToCart: isAdded,
                disabled: isOut || !variantId,
                addToCartLabel: isBn ? 'ব্যাগে যোগ' : 'Add to Cart',
                addedLabel: isBn ? 'যুক্ত হয়েছে' : 'Added',
                buyNowLabel: isBn ? 'এখনই কিনুন' : 'Buy Now',
                onOpen: () => onNavigate({ kind: 'product', slug: product.slug }),
                onAddToCart: () => variantId && onAddToCart(product, variantId),
                onBuyNow: () => variantId && onBuyNow(product, variantId),
              };
            });

          return (
            <ProductCard1
              key={section.slug}
              products={organicItems}
              eyebrow={`${isBn ? 'মূল ক্যাটাগরি' : 'Main Category'} · ${formatNumber(section.totalCount, lang)} ${isBn ? 'টি পণ্য' : 'items'}`}
              heading={title}
              viewAllLabel={
                isBn
                  ? `সব দেখুন (${formatNumber(section.totalCount, 'bn')})`
                  : `View all (${section.totalCount})`
              }
              viewAllHref={`/category/${section.slug}`}
              onViewAll={(e) => {
                e.preventDefault();
                onNavigate({ kind: 'category', slug: section.slug });
              }}
              maxItems={maxVisible}
            />
          );
        }

        /* TEMPLATE 2: Literary Monograph Shelf (Top Heavy Rule + Portrait Book-Plate Cards) */
        if (section.layoutVariant === 'literary-shelf') {
          return (
            <section
              key={section.slug}
              aria-label={title}
              className="border-t-2 border-zinc-900 pt-5 sm:pt-6 space-y-5"
            >
              <div className="flex items-end justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-zinc-900 text-white flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      {isBn ? 'পাঠকের সংগ্রহশালা' : 'Curated Reading Shelf'}
                    </p>
                    <h2
                      className={`font-editorial font-bold tracking-tight text-zinc-900 ${
                        isMobile ? 'text-[19px]' : 'text-2xl'
                      }`}
                    >
                      {title}
                    </h2>
                  </div>
                </div>

                <AppLink
                  to={{ kind: 'category', slug: section.slug }}
                  onNavigate={onNavigate}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-800 hover:text-zinc-950 border-b border-zinc-900 pb-0.5 shrink-0"
                >
                  <span>{isBn ? 'সব বই দেখুন' : 'Browse shelf'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </AppLink>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {section.products.map((book) => {
                  const bookTitle = isBn ? book.titleBn : book.titleEn;
                  const authorLabel = book.bookMeta
                    ? isBn
                      ? book.bookMeta.authorNameBn
                      : book.bookMeta.authorName
                    : localizeSellerName(book.sellerName, undefined, lang);
                  const snap = getPriceSnapshot(book, lang);
                  return (
                    <article
                      key={book.id}
                      className="bg-white border border-zinc-200/85 hover:border-zinc-900/40 rounded-2xl p-4 flex gap-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(15,23,42,0.06)] group"
                    >
                      <AppLink
                        to={{ kind: 'product', slug: book.slug }}
                        onNavigate={onNavigate}
                        className="w-[96px] sm:w-[108px] aspect-[3/4] rounded-xl bg-[#F3EFE8] overflow-hidden shrink-0 border border-zinc-200/80 shadow-xs self-start"
                      >
                        {book.imageUrl ? (
                          <img
                            src={book.imageUrl}
                            alt={bookTitle}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        ) : (
                          <ProductPlateVisual product={book} lang={lang} className="w-full h-full" />
                        )}
                      </AppLink>

                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-[#8B3A2B] truncate">
                            {authorLabel}
                          </p>
                          <AppLink
                            to={{ kind: 'product', slug: book.slug }}
                            onNavigate={onNavigate}
                            className="block font-editorial text-[15px] font-bold text-zinc-900 group-hover:text-[#14532D] leading-snug line-clamp-2"
                          >
                            {bookTitle}
                          </AppLink>
                          <div className="flex items-baseline gap-1.5 pt-1">
                            <span className="font-mono-tabular text-base font-bold text-zinc-950">
                              {formatBdtPrice(snap.displayPrice, lang)}
                            </span>
                            {snap.originalPrice && (
                              <span className="font-mono-tabular text-[11px] text-zinc-400 line-through">
                                {formatBdtPrice(snap.originalPrice, lang)}
                              </span>
                            )}
                          </div>
                          {snap.hasVariants && (
                            <p className="text-[11px] text-zinc-500">
                              {isBn
                                ? `${formatNumber(snap.variantCount, 'bn')}টি সংস্করণ উপলব্ধ`
                                : `${snap.variantCount} editions available`}
                            </p>
                          )}
                        </div>

                        <ShowcaseProductActions
                          product={book}
                          lang={lang}
                          recentlyAddedKey={recentlyAddedKey}
                          onNavigate={onNavigate}
                          onAddToCart={onAddToCart}
                          onBuyNow={onBuyNow}
                          size="xs"
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        }

        /* TEMPLATE 3: Structured Digital Catalog Directory Matrix */
        if (section.layoutVariant === 'digital-matrix') {
          return (
            <section
              key={section.slug}
              aria-label={title}
              className="bg-white border border-[#E5E4DF] rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(24,24,27,0.03)]"
            >
              <div className="bg-[#FAFAF8] border-b border-[#E5E4DF] px-5 sm:px-6 py-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[#14532D] text-white flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {isBn ? 'তাৎক্ষণিক ডিজিটাল ডাউনলোড' : 'Instant Digital Downloads'}
                    </p>
                    <h2
                      className={`font-editorial font-bold tracking-tight text-zinc-900 truncate ${
                        isMobile ? 'text-[18px]' : 'text-xl sm:text-2xl'
                      }`}
                    >
                      {title}
                    </h2>
                  </div>
                </div>

                <AppLink
                  to={{ kind: 'category', slug: section.slug }}
                  onNavigate={onNavigate}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-zinc-200 hover:border-zinc-900 text-xs font-semibold text-zinc-800 transition-colors shrink-0"
                >
                  <span>
                    {isBn
                      ? `সব ${formatNumber(section.totalCount, 'bn')}টি`
                      : `All ${section.totalCount}`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </AppLink>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-zinc-200/70">
                {section.products.map((doc, idx) => {
                  const docTitle = isBn ? doc.titleBn : doc.titleEn;
                  const snap = getPriceSnapshot(doc, lang);
                  const formatTag = localizeFileFormat(
                    doc.variants[0]?.fileFormat || doc.digitalMeta?.fileFormat,
                    lang
                  );

                  return (
                    <article
                      key={doc.id}
                      className="bg-white p-4 sm:p-5 flex flex-col justify-between gap-3.5 hover:bg-[#FAFBFD] transition-colors group"
                    >
                      <div className="flex items-start gap-3">
                        <span className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200/80 text-slate-600 font-mono-tabular text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {formatPaddedNumber(idx + 1, lang)}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <AppLink
                            to={{ kind: 'product', slug: doc.slug }}
                            onNavigate={onNavigate}
                            className="block text-sm font-bold text-zinc-900 group-hover:text-[#1A56A6] leading-snug line-clamp-2 transition-colors"
                          >
                            {docTitle}
                          </AppLink>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono-tabular">
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <Download className="w-3 h-3" aria-hidden="true" />
                              {formatTag}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{isBn ? 'ইনস্ট্যান্ট ফাইল' : 'Instant file'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-zinc-100">
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono-tabular text-base font-bold text-zinc-950">
                            {formatBdtPrice(snap.displayPrice, lang)}
                          </span>
                          {snap.originalPrice && (
                            <span className="font-mono-tabular text-[11px] text-zinc-400 line-through">
                              {formatBdtPrice(snap.originalPrice, lang)}
                            </span>
                          )}
                        </div>

                        <ShowcaseProductActions
                          product={doc}
                          lang={lang}
                          recentlyAddedKey={recentlyAddedKey}
                          onNavigate={onNavigate}
                          onAddToCart={onAddToCart}
                          onBuyNow={onBuyNow}
                          size="xs"
                          compact
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        }

        /* TEMPLATE 4: Cool Architectural Slate Horizontal Carousel */
        if (section.layoutVariant === 'slate-carousel') {
          return (
            <SlateCategoryCarousel
              key={section.slug}
              section={section}
              lang={lang}
              sellerSlugById={sellerSlugById}
              recentlyAddedKey={recentlyAddedKey}
              onNavigate={onNavigate}
              onAddToCart={onAddToCart}
              onBuyNow={onBuyNow}
              isMobile={isMobile}
            />
          );
        }

        /* TEMPLATE 5: Magazine Feature Duo (Balanced 2-Item Horizontal Split Plates) */
        if (section.layoutVariant === 'magazine-duo') {
          return (
            <section key={section.slug} aria-label={title} className="space-y-5">
              <div className="flex items-end justify-between gap-4 pb-3.5 border-b border-zinc-200/80">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    {isBn ? 'ডিজিটাল ক্রিয়েটিভ কিট' : 'Curated Digital Editions'}
                  </p>
                  <h2
                    className={`font-editorial font-bold tracking-tight text-zinc-900 mt-0.5 ${
                      isMobile ? 'text-[19px]' : 'text-2xl'
                    }`}
                  >
                    {title}
                  </h2>
                </div>
                <AppLink
                  to={{ kind: 'category', slug: section.slug }}
                  onNavigate={onNavigate}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 hover:text-zinc-950 shrink-0"
                >
                  <span>{isBn ? 'সব দেখুন' : 'See all'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </AppLink>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {section.products.map((item) => {
                  const itemTitle = isBn ? item.titleBn : item.titleEn;
                  const itemSub = isBn ? item.subtitleBn : item.subtitleEn;
                  const snap = getPriceSnapshot(item, lang);
                  return (
                    <article
                      key={item.id}
                      className="bg-white border border-zinc-200/85 border-l-4 border-l-[#14532D] rounded-2xl p-5 flex flex-col sm:flex-row gap-4 justify-between transition-all hover:shadow-[0_10px_26px_rgba(15,23,42,0.06)] group"
                    >
                      <AppLink
                        to={{ kind: 'product', slug: item.slug }}
                        onNavigate={onNavigate}
                        className="w-full sm:w-[136px] aspect-[4/3] sm:aspect-square rounded-xl bg-zinc-100 overflow-hidden shrink-0 border border-zinc-200/70"
                      >
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={itemTitle}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ProductPlateVisual product={item} lang={lang} className="w-full h-full" />
                        )}
                      </AppLink>

                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <AppLink
                            to={{ kind: 'product', slug: item.slug }}
                            onNavigate={onNavigate}
                            className="block font-editorial text-base font-bold text-zinc-900 group-hover:text-[#14532D] leading-snug line-clamp-2"
                          >
                            {itemTitle}
                          </AppLink>
                          <p className="text-xs text-zinc-500 line-clamp-2 leading-relaxed">
                            {itemSub}
                          </p>
                          <div className="flex items-baseline gap-2 pt-0.5">
                            <span className="font-mono-tabular text-lg font-bold text-zinc-950">
                              {formatBdtPrice(snap.displayPrice, lang)}
                            </span>
                            {snap.originalPrice && (
                              <span className="font-mono-tabular text-xs text-zinc-400 line-through">
                                {formatBdtPrice(snap.originalPrice, lang)}
                              </span>
                            )}
                          </div>
                        </div>

                        <ShowcaseProductActions
                          product={item}
                          lang={lang}
                          recentlyAddedKey={recentlyAddedKey}
                          onNavigate={onNavigate}
                          onAddToCart={onAddToCart}
                          onBuyNow={onBuyNow}
                          size="xs"
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        }

        /* TEMPLATE 6: Boutique Light Spotlight (Left Photo + Right Editorial Feature for 1-item category) */
        if (section.layoutVariant === 'boutique-spotlight') {
          const item = section.products[0];
          const itemTitle = isBn ? item.titleBn : item.titleEn;
          const itemDesc = isBn ? item.descriptionBn || item.subtitleBn : item.descriptionEn || item.subtitleEn;
          const origin = isBn ? item.originBn : item.originEn;
          const snap = getPriceSnapshot(item, lang);

          return (
            <section
              key={section.slug}
              aria-label={title}
              className="bg-white border border-zinc-200/90 rounded-[28px] overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
            >
              <AppLink
                to={{ kind: 'product', slug: item.slug }}
                onNavigate={onNavigate}
                className="md:col-span-6 relative bg-[#F4F0E8] aspect-[16/10] md:aspect-auto md:min-h-[320px] overflow-hidden block group"
              >
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={itemTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <ProductPlateVisual product={item} lang={lang} className="w-full h-full" />
                )}
              </AppLink>

              <div className="md:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9A4A24]">
                      {title}
                    </h2>
                    <AppLink
                      to={{ kind: 'category', slug: section.slug }}
                      onNavigate={onNavigate}
                      className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
                    >
                      {isBn ? 'ক্যাটাগরি দেখুন →' : 'View category →'}
                    </AppLink>
                  </div>

                  <AppLink
                    to={{ kind: 'product', slug: item.slug }}
                    onNavigate={onNavigate}
                    className="block font-editorial text-2xl sm:text-[26px] font-bold text-zinc-900 hover:text-[#14532D] leading-snug"
                  >
                    {itemTitle}
                  </AppLink>

                  <p className="text-sm text-zinc-600 leading-relaxed line-clamp-3">{itemDesc}</p>

                  {origin && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                      <MapPin className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                      <span>{origin}</span>
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-zinc-100 space-y-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono-tabular text-2xl font-bold text-zinc-950">
                        {formatBdtPrice(snap.displayPrice, lang)}
                      </span>
                      {snap.originalPrice && (
                        <span className="font-mono-tabular text-sm text-zinc-400 line-through">
                          {formatBdtPrice(snap.originalPrice, lang)}
                        </span>
                      )}
                    </div>
                    {snap.hasVariants && (
                      <span className="text-xs text-zinc-500 font-mono-tabular">
                        {formatNumber(snap.variantCount, lang)}{' '}
                        {isBn ? 'টি ভ্যারিয়েশন' : 'options'}
                      </span>
                    )}
                  </div>

                  <div className="max-w-sm">
                    <ShowcaseProductActions
                      product={item}
                      lang={lang}
                      recentlyAddedKey={recentlyAddedKey}
                      onNavigate={onNavigate}
                      onAddToCart={onAddToCart}
                      onBuyNow={onBuyNow}
                      size="md"
                    />
                  </div>
                </div>
              </div>
            </section>
          );
        }

        /* TEMPLATE 7: Deep Forest Botanical Reverse Spotlight (Left Editorial Copy + Right Photo) */
        const item = section.products[0];
        const itemTitle = isBn ? item.titleBn : item.titleEn;
        const itemDesc = isBn
          ? item.descriptionBn || item.subtitleBn
          : item.descriptionEn || item.subtitleEn;
        const origin = isBn ? item.originBn : item.originEn;
        const snap = getPriceSnapshot(item, lang);

        return (
          <section
            key={section.slug}
            aria-label={title}
            className="bg-[#163329] text-white rounded-[28px] overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch"
          >
            <div className="md:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-5 order-2 md:order-1">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#A7DFC5]">
                    {title}
                  </h2>
                  <AppLink
                    to={{ kind: 'category', slug: section.slug }}
                    onNavigate={onNavigate}
                    className="text-xs font-medium text-white/75 hover:text-white"
                  >
                    {isBn ? 'ক্যাটাগরি দেখুন →' : 'View category →'}
                  </AppLink>
                </div>

                <AppLink
                  to={{ kind: 'product', slug: item.slug }}
                  onNavigate={onNavigate}
                  className="block font-editorial text-2xl sm:text-[26px] font-bold text-white hover:text-[#D9F3E6] leading-snug"
                >
                  {itemTitle}
                </AppLink>

                <p className="text-sm text-emerald-50/80 leading-relaxed line-clamp-3">
                  {itemDesc}
                </p>

                {origin && (
                  <p className="inline-flex items-center gap-1.5 text-xs text-emerald-100/75">
                    <MapPin className="w-3.5 h-3.5 text-[#A7DFC5]" aria-hidden="true" />
                    <span>{origin}</span>
                  </p>
                )}
              </div>

              <div className="pt-4 border-t border-white/15 space-y-4">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono-tabular text-2xl font-bold text-white">
                    {formatBdtPrice(snap.displayPrice, lang)}
                  </span>
                  {snap.originalPrice && (
                    <span className="font-mono-tabular text-sm text-emerald-200/60 line-through">
                      {formatBdtPrice(snap.originalPrice, lang)}
                    </span>
                  )}
                </div>

                <div className="max-w-sm">
                  <ShowcaseProductActions
                    product={item}
                    lang={lang}
                    recentlyAddedKey={recentlyAddedKey}
                    onNavigate={onNavigate}
                    onAddToCart={onAddToCart}
                    onBuyNow={onBuyNow}
                    size="md"
                  />
                </div>
              </div>
            </div>

            <AppLink
              to={{ kind: 'product', slug: item.slug }}
              onNavigate={onNavigate}
              className="md:col-span-6 relative bg-[#0F261E] aspect-[16/10] md:aspect-auto md:min-h-[320px] overflow-hidden block order-1 md:order-2 group"
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={itemTitle}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              ) : (
                <ProductPlateVisual product={item} lang={lang} className="w-full h-full" />
              )}
            </AppLink>
          </section>
        );
      })}
    </div>
  );
}
