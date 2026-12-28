import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Star,
} from 'lucide-react';
import type { Language } from '../shared/commerce';
import type { AppRoute } from '../shared/router';
import {
  resolveVendorBrandTheme,
  type PublicSellerSummary,
  type VendorBrandTheme,
} from '../shared/vendorPerformance';
import { formatNumber, localizeLocationText } from '../shared/localeFormat';
import { AppLink } from './AppLink';

interface BestVendorsCarouselProps {
  sellers: PublicSellerSummary[];
  lang: Language;
  onNavigate: (route: AppRoute) => void;
  variant: 'desktop' | 'mobile';
}

function VendorLogoMark({
  seller,
  size = 'md',
}: {
  seller: PublicSellerSummary;
  size?: 'sm' | 'md';
}) {
  const [imgError, setImgError] = useState(false);
  const theme: VendorBrandTheme = resolveVendorBrandTheme(
    seller.slug,
    seller.storeName,
    seller.primaryCategoryEn
  );
  const boxClass = size === 'sm' ? 'w-12 h-12 rounded-xl' : 'w-14 h-14 rounded-2xl';
  const svgSize = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';

  if (seller.logoUrl && !imgError) {
    return (
      <div
        className={`${boxClass} overflow-hidden border border-zinc-200/85 bg-white flex items-center justify-center shrink-0`}
      >
        <img
          src={seller.logoUrl}
          alt={seller.storeName}
          onError={() => setImgError(true)}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: theme.surfaceBg,
        borderColor: theme.borderColor,
      }}
      aria-hidden="true"
      className={`${boxClass} border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-[1.03]`}
    >
      {theme.style === 'official' && (
        <svg viewBox="0 0 36 36" fill="none" className={svgSize}>
          <path
            d="M18 3.5L29.5 8.5V17.5C29.5 24.4 24.6 29.8 18 32.5C11.4 29.8 6.5 24.4 6.5 17.5V8.5L18 3.5Z"
            stroke={theme.accentColor}
            strokeWidth="1.6"
          />
          <path
            d="M18 7.5L26 11V17.2C26 22.1 22.6 26.1 18 28.2C13.4 26.1 10 22.1 10 17.2V11L18 7.5Z"
            stroke={theme.accentColor}
            strokeOpacity="0.32"
            strokeWidth="1.1"
          />
          <text
            x="18"
            y="21.2"
            textAnchor="middle"
            fill={theme.inkColor}
            fontSize="10.5"
            fontWeight="700"
            fontFamily="var(--font-display)"
            letterSpacing="0.04em"
          >
            BM
          </text>
        </svg>
      )}

      {theme.style === 'botanical' && (
        <svg viewBox="0 0 36 36" fill="none" className={svgSize}>
          <path
            d="M18 5.5C23.5 10.2 26.5 15.2 26.5 20.5C26.5 25.3 22.7 29.5 18 29.5C13.3 29.5 9.5 25.3 9.5 20.5C9.5 15.2 12.5 10.2 18 5.5Z"
            stroke={theme.accentColor}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M18 11.5V26.5M18 17.5L13.8 14.5M18 21.5L22.2 18.5"
            stroke={theme.accentColor}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      )}

      {theme.style === 'press' && (
        <svg viewBox="0 0 36 36" fill="none" className={svgSize}>
          <path
            d="M18 11.5C15.2 9.5 11.2 8.8 7 9.5V25.5C11.2 24.8 15.2 25.5 18 27.5C20.8 25.5 24.8 24.8 29 25.5V9.5C24.8 8.8 20.8 9.5 18 11.5Z"
            stroke={theme.accentColor}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M18 11.5V27.5"
            stroke={theme.accentColor}
            strokeWidth="1.4"
          />
          <path
            d="M10.5 14.5H14.5M10.5 18.5H14.5M21.5 14.5H25.5M21.5 18.5H25.5"
            stroke={theme.accentColor}
            strokeOpacity="0.55"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </svg>
      )}

      {theme.style === 'tea' && (
        <svg viewBox="0 0 36 36" fill="none" className={svgSize}>
          <path
            d="M18 24.5C18 17.2 22.2 11.5 28.5 9.5C28.2 16.2 24.5 21.5 18 24.5Z"
            stroke={theme.accentColor}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M18 24.5C17.8 18.8 14 14.2 8.5 13C8.8 18.5 12.2 22.8 18 24.5Z"
            stroke={theme.accentColor}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M8.5 28.5C12.2 26.8 15.3 26.4 18 27.2C21.2 28.1 24.5 27.8 28 26.3"
            stroke={theme.accentColor}
            strokeOpacity="0.55"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      )}

      {theme.style === 'smart' && (
        <svg viewBox="0 0 36 36" fill="none" className={svgSize}>
          <path
            d="M6.5 17.5L18 8L29.5 17.5"
            stroke={theme.accentColor}
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M10.5 15V27.5H25.5V15"
            stroke={theme.accentColor}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx="18"
            cy="21"
            r="3"
            stroke={theme.accentColor}
            strokeWidth="1.5"
          />
          <path
            d="M18 14.5V16"
            stroke={theme.accentColor}
            strokeOpacity="0.6"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      )}

      {theme.style === 'monogram' && (
        <svg viewBox="0 0 36 36" fill="none" className={svgSize}>
          <rect
            x="4.5"
            y="4.5"
            width="27"
            height="27"
            rx="7"
            stroke={theme.accentColor}
            strokeOpacity="0.4"
            strokeWidth="1.3"
          />
          <text
            x="18"
            y="22"
            textAnchor="middle"
            fill={theme.inkColor}
            fontSize="12.5"
            fontWeight="700"
            fontFamily="var(--font-display)"
            letterSpacing="0.06em"
          >
            {theme.monogram}
          </text>
        </svg>
      )}
    </div>
  );
}

export function BestVendorsCarousel({
  sellers,
  lang,
  onNavigate,
  variant,
}: BestVendorsCarouselProps) {
  const isBn = lang === 'bn';
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    syncScrollState();
    const el = trackRef.current;
    if (!el) return;
    const handleScroll = () => syncScrollState();
    el.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', syncScrollState);
    return () => {
      el.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', syncScrollState);
    };
  }, [sellers.length, syncScrollState]);

  const scrollTrack = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  if (sellers.length === 0) return null;

  if (variant === 'mobile') {
    return (
      <section
        aria-label={isBn ? 'বেস্ট পারফর্মিং ভেন্ডর' : 'Best Performing Vendors'}
        className="space-y-3.5"
      >
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              {isBn ? 'বিশ্বস্ত পার্টনার স্টোর' : 'Trusted Partner Stores'}
            </p>
            <h2 className="font-editorial text-[19px] font-bold tracking-tight text-zinc-900 mt-0.5">
              {isBn ? 'বেস্ট পারফর্মিং ভেন্ডর' : 'Best Performing Vendors'}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollTrack(-1)}
              disabled={!canPrev}
              aria-label={isBn ? 'পূর্ববর্তী ভেন্ডর' : 'Previous vendors'}
              className="w-7 h-7 rounded-lg border border-zinc-200 bg-white text-zinc-700 disabled:opacity-35 flex items-center justify-center cursor-pointer disabled:cursor-default"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollTrack(1)}
              disabled={!canNext}
              aria-label={isBn ? 'পরবর্তী ভেন্ডর' : 'Next vendors'}
              className="w-7 h-7 rounded-lg border border-zinc-200 bg-white text-zinc-700 disabled:opacity-35 flex items-center justify-center cursor-pointer disabled:cursor-default"
            >
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          ref={trackRef}
          className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 pb-1"
        >
          {sellers.map((seller) => {
            const displayName = isBn
              ? seller.storeNameBn || seller.storeName
              : seller.storeName;
            const categoryLabel = isBn
              ? seller.primaryCategoryBn
              : seller.primaryCategoryEn;

            return (
              <AppLink
                key={seller.id}
                to={{ kind: 'vendor', slug: seller.slug }}
                onNavigate={onNavigate}
                className="group w-[228px] shrink-0 snap-start bg-white rounded-[20px] p-4 border border-zinc-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] active:scale-[0.99] transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <VendorLogoMark seller={seller} size="sm" />
                    {seller.verified && (
                      <span
                        title={isBn ? 'ভেরিফায়েড ভেন্ডর' : 'Verified Vendor'}
                        className="inline-flex items-center gap-1 text-[10.5px] font-medium text-emerald-700"
                      >
                        <BadgeCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{isBn ? 'ভেরিফায়েড' : 'Verified'}</span>
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 font-editorial text-[15px] font-bold text-zinc-900 leading-snug line-clamp-1">
                    {displayName}
                  </h3>

                  <p className="mt-1 flex items-center gap-1 text-[11.5px] text-zinc-500 line-clamp-1">
                    <MapPin className="w-3 h-3 shrink-0 text-zinc-400" aria-hidden="true" />
                    <span className="truncate">{localizeLocationText(seller.city, lang)}</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500 truncate">{categoryLabel}</p>
                </div>

                <div className="mt-3.5 pt-3 border-t border-zinc-100 flex items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex items-center gap-2 text-zinc-600 font-mono-tabular min-w-0">
                    <span>
                      {isBn
                        ? `${formatNumber(seller.productCount, 'bn')}টি পণ্য`
                        : `${formatNumber(seller.productCount, 'en')} items`}
                    </span>
                    {seller.avgRating !== null && (
                      <span className="inline-flex items-center gap-0.5 text-zinc-800 font-semibold">
                        <Star
                          className="w-3 h-3 fill-amber-400 text-amber-400"
                          aria-hidden="true"
                        />
                        {formatNumber(seller.avgRating, lang, { maximumFractionDigits: 1 })}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-0.5 font-semibold text-[#14532D] shrink-0">
                    <span>{isBn ? 'স্টোর' : 'Visit'}</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>
              </AppLink>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={isBn ? 'বেস্ট পারফর্মিং ভেন্ডর' : 'Best Performing Vendors'}
      className="space-y-6"
    >
      <div className="flex items-end justify-between gap-4 pb-4 border-b border-zinc-200/80">
        <div>
          <p className="text-xs font-medium text-zinc-500">
            {isBn ? 'বিশ্বস্ত পার্টনার স্টোর' : 'Trusted Partner Stores'}
          </p>
          <h2 className="font-editorial text-2xl font-bold tracking-tight text-zinc-900 mt-0.5">
            {isBn ? 'বেস্ট পারফর্মিং ভেন্ডর' : 'Best Performing Vendors'}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-mono-tabular text-zinc-400 mr-1">
            {formatNumber(sellers.length, lang)} {isBn ? 'স্টোর' : 'stores'}
          </span>
          <button
            type="button"
            onClick={() => scrollTrack(-1)}
            disabled={!canPrev}
            aria-label={isBn ? 'পূর্ববর্তী ভেন্ডর' : 'Previous vendors'}
            className="w-8 h-8 rounded-lg border border-zinc-200 bg-white hover:border-zinc-900 text-zinc-600 hover:text-zinc-900 disabled:opacity-35 disabled:hover:border-zinc-200 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollTrack(1)}
            disabled={!canNext}
            aria-label={isBn ? 'পরবর্তী ভেন্ডর' : 'Next vendors'}
            className="w-8 h-8 rounded-lg border border-zinc-200 bg-white hover:border-zinc-900 text-zinc-600 hover:text-zinc-900 disabled:opacity-35 disabled:hover:border-zinc-200 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className="flex gap-5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-2 -mb-2"
      >
        {sellers.map((seller) => {
          const displayName = isBn
            ? seller.storeNameBn || seller.storeName
            : seller.storeName;
          const categoryLabel = isBn
            ? seller.primaryCategoryBn
            : seller.primaryCategoryEn;

          return (
            <AppLink
              key={seller.id}
              to={{ kind: 'vendor', slug: seller.slug }}
              onNavigate={onNavigate}
              className="group w-[280px] md:w-[calc((100%-40px)/3)] lg:w-[calc((100%-60px)/4)] shrink-0 snap-start bg-white border border-zinc-200/85 hover:border-zinc-400 rounded-2xl p-5 flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_rgba(15,23,42,0.06)]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <VendorLogoMark seller={seller} size="md" />
                  {seller.verified && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 pt-0.5">
                      <BadgeCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{isBn ? 'ভেরিফায়েড' : 'Verified'}</span>
                    </span>
                  )}
                </div>

                <h3 className="mt-4 font-editorial text-[17px] font-bold text-[#18181B] group-hover:text-[#14532D] leading-snug line-clamp-1 transition-colors">
                  {displayName}
                </h3>

                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-500">
                  <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">{localizeLocationText(seller.city, lang)}</span>
                  <span className="text-zinc-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="truncate">{categoryLabel}</span>
                </div>
              </div>

              <div className="mt-5 pt-3.5 border-t border-zinc-100 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 text-zinc-600 font-mono-tabular min-w-0">
                  <span>
                    {isBn
                      ? `${formatNumber(seller.productCount, 'bn')}টি পণ্য`
                      : `${formatNumber(seller.productCount, 'en')} items`}
                  </span>
                  {seller.avgRating !== null ? (
                    <span className="inline-flex items-center gap-1 text-zinc-900 font-semibold">
                      <Star
                        className="w-3.5 h-3.5 fill-amber-400 text-amber-400"
                        aria-hidden="true"
                      />
                      {formatNumber(seller.avgRating, lang, { maximumFractionDigits: 1 })}
                    </span>
                  ) : seller.completedOrders > 0 ? (
                    <span className="text-zinc-500">
                      · {formatNumber(seller.completedOrders, lang)} {isBn ? 'অর্ডার' : 'orders'}
                    </span>
                  ) : null}
                </div>

                <span className="inline-flex items-center gap-1 font-medium text-zinc-700 group-hover:text-zinc-950 shrink-0">
                  <span>{isBn ? 'স্টোর দেখুন' : 'Visit Store'}</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
            </AppLink>
          );
        })}
      </div>
    </section>
  );
}
