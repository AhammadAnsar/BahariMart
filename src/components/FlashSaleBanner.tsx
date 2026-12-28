import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Clock, Copy, Sparkles } from 'lucide-react';
import type { Language } from '../shared/commerce';
import type { EventRecord, OfferRecord } from '../shared/cms';
import type { AppRoute } from '../shared/router';
import {
  computeFlashCountdown,
  formatFlashDiscountSummary,
  padCountdownDigit,
  selectActiveFlashCampaigns,
  type FlashCampaignTheme,
} from '../shared/flashSale';
import { formatCurrencyBdt } from '../shared/localeFormat';
import { AppLink } from './AppLink';

interface FlashSaleBannerProps {
  lang: Language;
  events: EventRecord[];
  offers: OfferRecord[];
  onNavigate: (route: AppRoute) => void;
  onApplyPromoCode?: (code: string) => void;
  variant: 'desktop' | 'mobile';
}

const THEME_STYLES: Record<
  FlashCampaignTheme,
  {
    surface: string;
    border: string;
    accentText: string;
    tabActive: string;
    timerCell: string;
    promoBtn: string;
    ctaBtn: string;
    motifStroke: string;
  }
> = {
  eid: {
    surface: 'bg-gradient-to-br from-[#14532D] via-[#104425] to-[#0B301A] text-white',
    border: 'border-[#1E6A3C]/80',
    accentText: 'text-[#FDE68A]',
    tabActive: 'bg-white text-[#14532D] shadow-xs',
    timerCell: 'bg-white/10 border-white/15 text-white',
    promoBtn: 'border-[#FDE68A]/35 bg-white/10 hover:bg-white/18 text-white',
    ctaBtn: 'bg-white hover:bg-[#EDF5F0] text-[#14532D]',
    motifStroke: '#FDE68A',
  },
  boishakh: {
    surface: 'bg-gradient-to-br from-[#611A16] via-[#4D1411] to-[#340C0A] text-white',
    border: 'border-[#8B2B25]/70',
    accentText: 'text-[#FDE68A]',
    tabActive: 'bg-[#FFFDF8] text-[#5C1916] shadow-xs',
    timerCell: 'bg-white/10 border-white/15 text-white',
    promoBtn: 'border-[#FDE68A]/35 bg-white/10 hover:bg-white/18 text-white',
    ctaBtn: 'bg-[#FFFDF8] hover:bg-[#FEF3C7] text-[#4D1411]',
    motifStroke: '#FDE68A',
  },
  flash: {
    surface: 'bg-gradient-to-br from-[#18181B] via-[#1C241E] to-[#14532D] text-white',
    border: 'border-[#2D4735]/80',
    accentText: 'text-[#FDE68A]',
    tabActive: 'bg-white text-[#14532D] shadow-xs',
    timerCell: 'bg-white/10 border-white/15 text-white',
    promoBtn: 'border-white/30 bg-white/10 hover:bg-white/18 text-white',
    ctaBtn: 'bg-white hover:bg-[#EDF5F0] text-[#14532D]',
    motifStroke: '#FDE68A',
  },
};

function getThemeShortTabLabel(theme: FlashCampaignTheme, lang: Language, fallbackTitle: string) {
  if (theme === 'eid') {
    return lang === 'bn' ? 'ঈদ ফ্ল্যাশ সেল' : 'Eid Flash Sale';
  }
  if (theme === 'boishakh') {
    return lang === 'bn' ? 'পহেলা বৈশাখ' : 'Pohela Boishakh';
  }
  return fallbackTitle;
}

function getThemeCtaLabel(theme: FlashCampaignTheme, lang: Language) {
  if (theme === 'eid') {
    return lang === 'bn' ? 'ঈদ অফার দেখুন' : 'Shop Eid Deals';
  }
  if (theme === 'boishakh') {
    return lang === 'bn' ? 'বৈশাখী অফার দেখুন' : 'Shop Boishakh Deals';
  }
  return lang === 'bn' ? 'ফ্ল্যাশ ডিল দেখুন' : 'Shop Flash Deals';
}

export function FlashSaleBanner({
  lang,
  events,
  offers,
  onNavigate,
  onApplyPromoCode,
  variant,
}: FlashSaleBannerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const campaigns = useMemo(
    () => selectActiveFlashCampaigns(events, offers, nowMs),
    [events, offers, nowMs]
  );

  if (campaigns.length === 0) return null;

  const active =
    campaigns.find((c) => c.event.id === selectedEventId) || campaigns[0];
  const countdown = computeFlashCountdown(active.event.endsAt, nowMs);

  if (countdown.expired) return null;

  const styles = THEME_STYLES[active.theme];
  const headline = lang === 'bn' ? active.event.titleBn : active.event.titleEn;
  const discountSummary = formatFlashDiscountSummary(active.offer, lang);
  const minOrderText =
    active.offer && active.offer.minOrderBdt > 0
      ? lang === 'bn'
        ? `সর্বনিম্ন ${formatCurrencyBdt(active.offer.minOrderBdt, 'bn')}`
        : `Min ${formatCurrencyBdt(active.offer.minOrderBdt, 'en')}`
      : null;

  const kickerParts = [
    getThemeShortTabLabel(active.theme, lang, headline),
    discountSummary,
    minOrderText,
  ].filter(Boolean);

  const timeUnits = [
    { value: padCountdownDigit(countdown.days, lang), label: lang === 'bn' ? 'দিন' : 'Days' },
    { value: padCountdownDigit(countdown.hours, lang), label: lang === 'bn' ? 'ঘণ্টা' : 'Hrs' },
    { value: padCountdownDigit(countdown.minutes, lang), label: lang === 'bn' ? 'মি.' : 'Min' },
    { value: padCountdownDigit(countdown.seconds, lang), label: lang === 'bn' ? 'সে.' : 'Sec' },
  ];

  const handleClaimPromo = () => {
    if (!active.offer) return;
    const code = active.offer.code.trim().toUpperCase();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code).catch(() => undefined);
    }
    onApplyPromoCode?.(code);
    setCopiedCode(code);
    window.setTimeout(() => {
      setCopiedCode((prev) => (prev === code ? null : prev));
    }, 3200);
  };

  const isClaimed = Boolean(active.offer && copiedCode === active.offer.code.toUpperCase());

  if (variant === 'mobile') {
    return (
      <section
        aria-label={lang === 'bn' ? 'সীমিত সময়ের ফ্ল্যাশ সেল' : 'Limited-time flash sale'}
        className={`relative overflow-hidden rounded-[24px] border p-4 shadow-[0_12px_30px_rgba(24,24,27,0.12)] ${styles.surface} ${styles.border}`}
      >
        {/* Subtle decorative motif */}
        <svg
          aria-hidden="true"
          viewBox="0 0 120 120"
          className="absolute -right-6 -top-6 w-32 h-32 opacity-[0.1] pointer-events-none"
          fill="none"
        >
          <circle cx="60" cy="60" r="46" stroke={styles.motifStroke} strokeWidth="1.2" strokeDasharray="4 4" />
          <polygon points="60,14 74,46 106,60 74,74 60,106 46,74 14,60 46,46" stroke={styles.motifStroke} strokeWidth="1.2" />
        </svg>

        <div className="relative space-y-3.5">
          {/* Campaign switcher tabs when multiple seasonal flash sales are live */}
          {campaigns.length > 1 && (
            <div
              role="tablist"
              aria-label={lang === 'bn' ? 'সিজনাল ক্যাম্পেইন' : 'Seasonal flash campaigns'}
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/25 border border-white/10 max-w-full overflow-x-auto no-scrollbar"
            >
              {campaigns.map((camp) => {
                const selected = camp.event.id === active.event.id;
                return (
                  <button
                    key={camp.event.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSelectedEventId(camp.event.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selected ? styles.tabActive : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {getThemeShortTabLabel(
                      camp.theme,
                      lang,
                      lang === 'bn' ? camp.event.titleBn : camp.event.titleEn
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Metadata & Balanced Headline */}
          <div className="space-y-1">
            <p className={`text-[10.5px] font-bold uppercase tracking-[0.07em] ${styles.accentText}`}>
              {kickerParts.join(' · ')}
            </p>
            <h2
              className="font-editorial text-[19px] font-bold leading-[1.24] text-white line-clamp-2"
              style={{ textWrap: 'balance' }}
            >
              {headline}
            </h2>
          </div>

          {/* Tabular Countdown Clock */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-white/80">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {countdown.urgent
                    ? lang === 'bn'
                      ? 'শেষ মুহূর্ত চলছে — ৬ ঘণ্টার কম বাকি'
                      : 'Ending soon — under 6 hours left'
                    : lang === 'bn'
                      ? 'অফার শেষ হতে বাকি'
                      : 'Ends in'}
                </span>
              </span>
              {active.offer?.maxDiscountBdt ? (
                <span className="font-mono-tabular text-[11px] text-white/75">
                  {lang === 'bn'
                    ? `সর্বোচ্চ ${formatCurrencyBdt(active.offer.maxDiscountBdt, 'bn')}`
                    : `Up to ${formatCurrencyBdt(active.offer.maxDiscountBdt, 'en')}`}
                </span>
              ) : null}
            </div>

            <div
              role="timer"
              aria-live="off"
              className="grid grid-cols-4 gap-2"
            >
              {timeUnits.map((unit) => (
                <div
                  key={unit.label}
                  className={`rounded-xl border py-2 px-1 text-center ${styles.timerCell}`}
                >
                  <span className="block font-mono-tabular tabular-nums text-[18px] font-bold leading-none">
                    {unit.value}
                  </span>
                  <span className="block text-[10px] uppercase tracking-wider text-white/75 mt-1">
                    {unit.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Action Strip */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <AppLink
              to={{ kind: 'event', slug: active.event.slug }}
              onNavigate={onNavigate}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs active:scale-[0.98] transition-all ${styles.ctaBtn}`}
            >
              <span>{getThemeCtaLabel(active.theme, lang)}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </AppLink>

            {active.offer && (
              <button
                type="button"
                onClick={handleClaimPromo}
                className={`min-h-[42px] flex-1 px-3.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${styles.promoBtn}`}
              >
                {isClaimed ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                    <span className="font-mono-tabular font-semibold">{active.offer.code}</span>
                    <span className="text-emerald-200">
                      {lang === 'bn' ? 'প্রযোজ্য' : 'Applied'}
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono-tabular font-semibold">{active.offer.code}</span>
                    <span className="text-white/80">
                      {lang === 'bn' ? 'কপি ও প্রয়োগ' : 'Copy & Apply'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={lang === 'bn' ? 'সীমিত সময়ের ফ্ল্যাশ সেল' : 'Limited-time flash sale'}
      className={`relative overflow-hidden rounded-2xl border p-5 lg:p-6 shadow-[0_14px_34px_rgba(24,24,27,0.1)] ${styles.surface} ${styles.border}`}
    >
      {/* Subtle heritage lattice motif */}
      <svg
        aria-hidden="true"
        viewBox="0 0 180 180"
        className="absolute right-0 top-0 h-full w-48 opacity-[0.09] pointer-events-none"
        fill="none"
      >
        <circle cx="110" cy="90" r="68" stroke={styles.motifStroke} strokeWidth="1.2" strokeDasharray="5 5" />
        <polygon
          points="110,22 128,72 178,90 128,108 110,158 92,108 42,90 92,72"
          stroke={styles.motifStroke}
          strokeWidth="1.2"
        />
      </svg>

      <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5 lg:gap-7">
        {/* Left: Switcher Tabs + Campaign Copy */}
        <div className="flex items-center gap-4 min-w-0 flex-1">
          {active.event.image && (
            <div className="hidden xl:block w-24 h-24 rounded-xl overflow-hidden border border-white/20 shrink-0 bg-black/20">
              <img
                src={active.event.image}
                alt={active.event.imageAlt || headline}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-3">
              {campaigns.length > 1 && (
                <div
                  role="tablist"
                  aria-label={lang === 'bn' ? 'সিজনাল ক্যাম্পেইন' : 'Seasonal flash campaigns'}
                  className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/25 border border-white/10"
                >
                  {campaigns.map((camp) => {
                    const selected = camp.event.id === active.event.id;
                    return (
                      <button
                        key={camp.event.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setSelectedEventId(camp.event.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          selected ? styles.tabActive : 'text-white/80 hover:text-white'
                        }`}
                      >
                        {getThemeShortTabLabel(
                          camp.theme,
                          lang,
                          lang === 'bn' ? camp.event.titleBn : camp.event.titleEn
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <p className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] ${styles.accentText}`}>
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{kickerParts.join(' · ')}</span>
              </p>
            </div>

            <div className="space-y-1">
              <h2
                className="font-editorial text-xl lg:text-2xl font-bold text-white leading-snug"
                style={{ textWrap: 'balance' }}
              >
                {headline}
              </h2>
              <p className="text-xs lg:text-[13px] text-white/80 line-clamp-1">
                {lang === 'bn' ? active.event.descBn : active.event.descEn}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Tabular Countdown + Action Buttons */}
        <div className="flex flex-col sm:flex-row lg:items-center gap-4 shrink-0">
          {/* Countdown block */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] text-white/80">
              <span className="inline-flex items-center gap-1 font-medium">
                <Clock className="w-3 h-3" aria-hidden="true" />
                <span>
                  {countdown.urgent
                    ? lang === 'bn'
                      ? 'শেষ মুহূর্ত (< ৬ ঘণ্টা)'
                      : 'Under 6h left'
                    : lang === 'bn'
                      ? 'সময় বাকি'
                      : 'Flash ends in'}
                </span>
              </span>
              {active.offer?.maxDiscountBdt ? (
                <span className="font-mono-tabular text-white/75">
                  {lang === 'bn'
                    ? `সর্বোচ্চ ছাড় ${formatCurrencyBdt(active.offer.maxDiscountBdt, 'bn')}`
                    : `Max ${formatCurrencyBdt(active.offer.maxDiscountBdt, 'en')}`}
                </span>
              ) : null}
            </div>

            <div
              role="timer"
              aria-live="off"
              className="flex items-center gap-1.5"
            >
              {timeUnits.map((unit, idx) => (
                <div key={unit.label} className="flex items-center gap-1.5">
                  <div
                    className={`min-w-[52px] rounded-xl border py-1.5 px-2 text-center ${styles.timerCell}`}
                  >
                    <span className="block font-mono-tabular tabular-nums text-lg font-bold leading-none">
                      {unit.value}
                    </span>
                    <span className="block text-[9.5px] uppercase tracking-wider text-white/75 mt-1">
                      {unit.label}
                    </span>
                  </div>
                  {idx < timeUnits.length - 1 && (
                    <span aria-hidden="true" className="text-white/50 font-mono-tabular font-bold text-sm">
                      :
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* CTAs */}
          <div className="flex flex-row sm:flex-col gap-2 shrink-0">
            <AppLink
              to={{ kind: 'event', slug: active.event.slug }}
              onNavigate={onNavigate}
              className={`h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-colors ${styles.ctaBtn}`}
            >
              <span>{getThemeCtaLabel(active.theme, lang)}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </AppLink>

            {active.offer && (
              <button
                type="button"
                onClick={handleClaimPromo}
                className={`h-9 px-3.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${styles.promoBtn}`}
              >
                {isClaimed ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                    <span className="font-mono-tabular font-semibold">{active.offer.code}</span>
                    <span className="text-emerald-200">
                      {lang === 'bn' ? 'চেকআউটে যুক্ত' : 'Ready at checkout'}
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono-tabular font-semibold">{active.offer.code}</span>
                    <span className="text-white/80">
                      {lang === 'bn' ? 'প্রয়োগ করুন' : 'Copy & Apply'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
