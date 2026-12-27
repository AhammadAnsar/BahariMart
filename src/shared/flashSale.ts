import type { EventRecord, OfferRecord } from './cms';
import type { Language } from './commerce';
import { formatCurrencyBdt, formatNumber, formatPaddedNumber } from './localeFormat';

export type FlashCampaignTheme = 'eid' | 'boishakh' | 'flash';

export interface FlashCountdownParts {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
  urgent: boolean;
}

export interface ActiveFlashCampaign {
  event: EventRecord;
  offer: OfferRecord | null;
  theme: FlashCampaignTheme;
  endsAtMs: number;
  startsAtMs: number | null;
}

export function detectFlashCampaignTheme(event: Pick<EventRecord, 'slug' | 'titleEn' | 'titleBn'>): FlashCampaignTheme {
  const haystack = `${event.slug} ${event.titleEn} ${event.titleBn}`.toLowerCase();
  if (haystack.includes('boishakh') || haystack.includes('noboborsho') || haystack.includes('বৈশাখ')) {
    return 'boishakh';
  }
  if (haystack.includes('eid') || haystack.includes('ramadan') || haystack.includes('ঈদ')) {
    return 'eid';
  }
  return 'flash';
}

export function computeFlashCountdown(
  endsAtIso: string | null | undefined,
  nowMs: number = Date.now()
): FlashCountdownParts {
  if (!endsAtIso) {
    return {
      totalMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      expired: true,
      urgent: false,
    };
  }
  const endMs = Date.parse(endsAtIso);
  if (!Number.isFinite(endMs)) {
    return {
      totalMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      expired: true,
      urgent: false,
    };
  }

  const diff = Math.max(0, endMs - nowMs);
  if (diff <= 0) {
    return {
      totalMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      expired: true,
      urgent: false,
    };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    totalMs: diff,
    days,
    hours,
    minutes,
    seconds,
    expired: false,
    urgent: diff <= 6 * 3600 * 1000,
  };
}

export function padCountdownDigit(value: number, lang: Language = 'en'): string {
  return formatPaddedNumber(value, lang, 2);
}

export function selectActiveFlashCampaigns(
  events: EventRecord[],
  offers: OfferRecord[],
  nowMs: number = Date.now()
): ActiveFlashCampaign[] {
  const offerById = new Map(offers.map((o) => [o.id, o]));
  const offerByEventId = new Map(
    offers.filter((o) => Boolean(o.eventId)).map((o) => [o.eventId!, o])
  );

  const active: ActiveFlashCampaign[] = [];

  for (const ev of events) {
    if (ev.status !== 'ACTIVE' || !ev.endsAt) continue;
    const endsAtMs = Date.parse(ev.endsAt);
    if (!Number.isFinite(endsAtMs) || endsAtMs <= nowMs) continue;

    const startsAtMs = ev.startsAt ? Date.parse(ev.startsAt) : null;
    if (startsAtMs !== null && Number.isFinite(startsAtMs) && startsAtMs > nowMs) {
      continue;
    }

    const linkedOffer =
      (ev.offerId ? offerById.get(ev.offerId) : undefined) ||
      offerByEventId.get(ev.id) ||
      null;

    active.push({
      event: ev,
      offer: linkedOffer && linkedOffer.active ? linkedOffer : null,
      theme: detectFlashCampaignTheme(ev),
      endsAtMs,
      startsAtMs,
    });
  }

  // Prioritize soonest-ending live campaigns first so urgent Eid / Pohela Boishakh sales lead cleanly
  return active.sort((a, b) => a.endsAtMs - b.endsAtMs);
}

export function formatFlashDiscountSummary(
  offer: OfferRecord | null,
  lang: 'bn' | 'en'
): string {
  if (!offer) {
    return lang === 'bn' ? 'সীমিত সময়ের বিশেষ মূল্যছাড়' : 'Limited-Time Festive Deals';
  }
  if (offer.discountType === 'PERCENT') {
    return lang === 'bn'
      ? `${formatNumber(offer.discountValue, 'bn')}% পর্যন্ত ফ্ল্যাশ ছাড়`
      : `Flat ${formatNumber(offer.discountValue, 'en')}% OFF`;
  }
  return lang === 'bn'
    ? `${formatCurrencyBdt(offer.discountValue, 'bn')} তাৎক্ষণিক ছাড়`
    : `Save ${formatCurrencyBdt(offer.discountValue, 'en')} Instantly`;
}
