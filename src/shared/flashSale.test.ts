import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFlashCountdown,
  detectFlashCampaignTheme,
  formatFlashDiscountSummary,
  padCountdownDigit,
  selectActiveFlashCampaigns,
} from './flashSale';
import type { EventRecord, OfferRecord } from './cms';

function makeEvent(overrides: Partial<EventRecord>): EventRecord {
  const now = '2026-12-01T00:00:00.000Z';
  return {
    id: 'event-test',
    slug: 'test-campaign',
    kickerBn: 'কিকার',
    kickerEn: 'Kicker',
    titleBn: 'শিরোনাম',
    titleEn: 'Title',
    descBn: '',
    descEn: '',
    ctaBn: 'দেখুন',
    ctaEn: 'Shop',
    dateLabelBn: 'চলমান',
    dateLabelEn: 'Active',
    startsAt: null,
    endsAt: null,
    image: '/src/assets/images/hero_bahari_editorial_1796528093056.jpg',
    imageAlt: 'Campaign',
    categorySlugs: [],
    productIds: [],
    offerId: null,
    featuredOnHero: true,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeOffer(overrides: Partial<OfferRecord>): OfferRecord {
  const now = '2026-12-01T00:00:00.000Z';
  return {
    id: 'offer-test',
    code: 'EIDFLASH20',
    titleBn: 'ঈদ ছাড়',
    titleEn: 'Eid Discount',
    descriptionBn: '',
    descriptionEn: '',
    discountType: 'PERCENT',
    discountValue: 20,
    minOrderBdt: 600,
    maxDiscountBdt: 400,
    appliesToProductType: 'all',
    productIds: [],
    eventId: null,
    startsAt: null,
    endsAt: null,
    usageLimit: 500,
    usageCount: 0,
    active: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test('computeFlashCountdown computes exact DD:HH:MM:SS, urgency, and expiration boundaries', () => {
  const base = Date.parse('2026-12-14T10:00:00.000Z');
  const endIn3Days = new Date(base + (3 * 86400 + 5 * 3600 + 9 * 60 + 4) * 1000).toISOString();
  const res = computeFlashCountdown(endIn3Days, base);
  assert.equal(res.expired, false);
  assert.equal(res.urgent, false);
  assert.equal(res.days, 3);
  assert.equal(res.hours, 5);
  assert.equal(res.minutes, 9);
  assert.equal(res.seconds, 4);
  assert.equal(padCountdownDigit(res.hours), '05');

  const endIn2Hours = new Date(base + 2 * 3600 * 1000).toISOString();
  const urgentRes = computeFlashCountdown(endIn2Hours, base);
  assert.equal(urgentRes.expired, false);
  assert.equal(urgentRes.urgent, true);

  const past = new Date(base - 1000).toISOString();
  const expiredRes = computeFlashCountdown(past, base);
  assert.equal(expiredRes.expired, true);
  assert.equal(expiredRes.totalMs, 0);
});

test('selectActiveFlashCampaigns filters expired/draft events, resolves linked offers, and sorts soonest first', () => {
  const now = Date.parse('2026-12-14T10:00:00.000Z');
  const boishakhEvent = makeEvent({
    id: 'ev-boishakh',
    slug: 'pohela-boishakh-flash',
    titleEn: 'Pohela Boishakh Noboborsho Flash Sale',
    endsAt: new Date(now + 9 * 86400 * 1000).toISOString(),
    offerId: 'offer-boishakh',
  });
  const eidEvent = makeEvent({
    id: 'ev-eid',
    slug: 'eid-flash-sale',
    titleEn: 'Eid Mubarak Grand Flash Sale',
    endsAt: new Date(now + 4 * 86400 * 1000).toISOString(),
    offerId: 'offer-eid',
  });
  const expiredEvent = makeEvent({
    id: 'ev-old',
    slug: 'eid-old',
    endsAt: new Date(now - 5000).toISOString(),
  });
  const futureEvent = makeEvent({
    id: 'ev-future',
    slug: 'eid-upcoming',
    startsAt: new Date(now + 86400 * 1000).toISOString(),
    endsAt: new Date(now + 5 * 86400 * 1000).toISOString(),
  });

  const offers = [
    makeOffer({ id: 'offer-eid', code: 'EIDFLASH20', discountType: 'PERCENT', discountValue: 20 }),
    makeOffer({ id: 'offer-boishakh', code: 'BOISHAKH15', discountType: 'PERCENT', discountValue: 15 }),
  ];

  const selected = selectActiveFlashCampaigns(
    [boishakhEvent, expiredEvent, futureEvent, eidEvent],
    offers,
    now
  );

  assert.equal(selected.length, 2);
  assert.equal(selected[0].event.id, 'ev-eid');
  assert.equal(selected[0].theme, 'eid');
  assert.equal(selected[0].offer?.code, 'EIDFLASH20');
  assert.equal(selected[1].event.id, 'ev-boishakh');
  assert.equal(selected[1].theme, 'boishakh');
  assert.equal(selected[1].offer?.code, 'BOISHAKH15');
  assert.equal(detectFlashCampaignTheme(boishakhEvent), 'boishakh');
  assert.equal(formatFlashDiscountSummary(selected[0].offer, 'en'), 'Flat 20% OFF');
});
