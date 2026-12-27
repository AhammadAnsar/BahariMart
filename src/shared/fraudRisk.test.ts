import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FRAUD_RULES,
  evaluatePhoneRisk,
  markIncompleteCheckoutsConverted,
  parsePhoneBatchInput,
  upsertIncompleteCheckout,
} from './fraudRisk';
import type { OrderRecord, SubOrderRecord } from '../types/commerce';
import type { CourierDispatchRecord } from './courierIntegrations';

function makeOrder(id: string, phone: string, createdAt: string): OrderRecord {
  return {
    id,
    orderNumber: `BM-${id}`,
    customerName: 'Test Buyer',
    phone,
    division: 'Dhaka Metro',
    address: 'Dhanmondi, Dhaka',
    paymentMethod: 'COD',
    paymentStatus: 'PENDING_COD',
    gatewayRef: 'COD',
    subtotalBdt: 1200,
    promoDiscountBdt: 0,
    promoCodeApplied: null,
    deliveryFeeBdt: 60,
    totalPayableBdt: 1260,
    estimatedDays: '1-2 days',
    timeline: [],
    createdAt,
  };
}

function makeSubOrder(orderId: string, status: SubOrderRecord['status']): SubOrderRecord {
  return {
    id: `sub-${orderId}`,
    subOrderNumber: `SUB-${orderId}`,
    orderId,
    orderNumber: `BM-${orderId}`,
    sellerId: 'seller-1',
    sellerName: 'Test Seller',
    status,
    subtotalBdt: 1200,
    promoShareBdt: 0,
    commissionRatePct: 10,
    commissionAmountBdt: 120,
    netSellerPayoutBdt: 1080,
    courierName: 'Steadfast',
    trackingCode: 'TRK-1',
    items: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

test('parsePhoneBatchInput extracts unique valid BD phone numbers', () => {
  const phones = parsePhoneBatchInput('01711-223344, +8801811223344\n01711223344 invalid 01200000000');
  assert.deepEqual(phones, ['01711223344', '01811223344']);
});

test('evaluatePhoneRisk blocks blocklisted phones and disables COD', () => {
  const report = evaluatePhoneRisk({
    phone: '01711223344',
    orders: [],
    subOrders: [],
    courierDispatches: [],
    blocklist: [
      {
        id: 'blk-1',
        phone: '01711223344',
        reason: 'Repeated fake COD refusals',
        createdBy: 'admin',
        createdAt: new Date().toISOString(),
      },
    ],
    trustedPhones: [],
  });
  assert.equal(report.isBlocked, true);
  assert.equal(report.codAllowed, false);
  assert.equal(report.decision, 'manual_review');
  assert.equal(report.score, 95);
});

test('evaluatePhoneRisk allows trusted phones immediately even with poor history', () => {
  const now = new Date().toISOString();
  const report = evaluatePhoneRisk({
    phone: '01755667788',
    orders: [makeOrder('o1', '01755667788', now), makeOrder('o2', '01755667788', now)],
    subOrders: [makeSubOrder('o1', 'CANCELLED'), makeSubOrder('o2', 'CANCELLED')],
    courierDispatches: [],
    blocklist: [],
    trustedPhones: [
      {
        id: 'tr-1',
        phone: '01755667788',
        note: 'Verified corporate buyer',
        createdBy: 'admin',
        createdAt: now,
      },
    ],
  });
  assert.equal(report.isTrusted, true);
  assert.equal(report.score, 0);
  assert.equal(report.decision, 'allow');
  assert.equal(report.codAllowed, true);
});

test('evaluatePhoneRisk scores poor delivery history, high velocity, and noCodBelowPct policy', () => {
  const nowMs = Date.UTC(2026, 11, 25, 10, 0, 0);
  const recent = new Date(nowMs - 60 * 60 * 1000).toISOString();
  const orders = [
    makeOrder('o1', '01911223344', recent),
    makeOrder('o2', '01911223344', recent),
    makeOrder('o3', '01911223344', recent),
  ];
  const subOrders = [
    makeSubOrder('o1', 'CANCELLED'),
    makeSubOrder('o2', 'CANCELLED'),
    makeSubOrder('o3', 'DELIVERED'),
  ];
  const dispatches: CourierDispatchRecord[] = [
    {
      id: 'd1',
      orderId: 'o1',
      orderNumber: 'BM-o1',
      subOrderId: 'sub-o1',
      subOrderNumber: 'BM-o1-1',
      courierId: 'cour-sf',
      courierSlug: 'steadfast',
      courierName: 'Steadfast',
      mode: 'live',
      recipientName: 'Buyer',
      recipientPhone: '01911223344',
      recipientAddress: 'Dhaka',
      codAmountBdt: 1260,
      trackingCode: 'SF-1',
      consignmentId: '101',
      note: '',
      status: 'cancelled',
      createdAt: recent,
      updatedAt: recent,
    },
  ];
  const report = evaluatePhoneRisk({
    phone: '01911223344',
    subtotalBdt: 6500,
    orders,
    subOrders,
    courierDispatches: dispatches,
    blocklist: [],
    trustedPhones: [],
    rules: { ...DEFAULT_FRAUD_RULES, noCodBelowPct: 60 },
    nowMs,
  });
  assert.equal(report.totalOrders, 3);
  assert.equal(report.deliveredOrders, 1);
  assert.equal(report.cancelledOrReturnedOrders, 2);
  assert.equal(report.deliverySuccessRatePct, 33);
  assert.equal(report.codAllowed, false);
  assert.ok(report.score >= 80);
  assert.equal(report.courierBreakdown.length, 1);
});

test('upsertIncompleteCheckout deduplicates within 24h and converts when order is placed', () => {
  const t1 = '2026-12-25T08:00:00.000Z';
  const t2 = '2026-12-25T08:05:00.000Z';
  const first = upsertIncompleteCheckout(
    [],
    {
      phone: '01799887766',
      customerName: 'Rahim',
      items: [
        {
          productId: 'p1',
          variantId: 'v1',
          titleEn: 'Wild Honey',
          titleBn: 'সুন্দরবনের মধু',
          variantLabel: '500g',
          quantity: 1,
          unitPriceBdt: 650,
        },
      ],
      subtotalBdt: 650,
    },
    t1
  );
  assert.equal(first.list.length, 1);
  assert.equal(first.record?.status, 'STARTED');

  const second = upsertIncompleteCheckout(
    first.list,
    {
      phone: '+8801799887766',
      customerName: 'Rahim Uddin',
      address: 'Mirpur 10',
      items: [
        {
          productId: 'p1',
          variantId: 'v1',
          titleEn: 'Wild Honey',
          titleBn: 'সুন্দরবনের মধু',
          variantLabel: '500g',
          quantity: 2,
          unitPriceBdt: 650,
        },
      ],
      subtotalBdt: 1300,
    },
    t2
  );
  assert.equal(second.list.length, 1);
  assert.equal(second.list[0].subtotalBdt, 1300);
  assert.equal(second.list[0].customerName, 'Rahim Uddin');

  const converted = markIncompleteCheckoutsConverted(second.list, '01799887766', 'BM-2612009');
  assert.equal(converted[0].status, 'CONVERTED');
  assert.equal(converted[0].convertedOrderNumber, 'BM-2612009');
});
