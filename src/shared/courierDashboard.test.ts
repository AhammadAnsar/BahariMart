import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultBangladeshPoliceStations,
  buildSteadfastCreateOrderPayload,
  computeCourierDashboardMetrics,
  computeLocalPaymentReconciliation,
  estimateBdCourierDeliveryChargeBdt,
  filterCourierDispatches,
  getParcelStatusPresentation,
  matchesParcelFilterTab,
  normalizeSteadfastPhone,
  validateSteadfastParcelInput,
} from './courierDashboard';
import { buildInitialBangladeshCouriers, sanitizeCourierForClient, type CourierDispatchRecord } from './courierIntegrations';

const SAMPLE_DISPATCHES: CourierDispatchRecord[] = [
  {
    id: 'dsp-1',
    orderId: 'ord-1',
    orderNumber: 'BM-2026-1001',
    subOrderId: 'sub-1',
    subOrderNumber: 'BM-2026-1001-S1',
    courierId: 'courier-steadfast',
    courierSlug: 'steadfast',
    courierName: 'SteadFast Courier',
    consignmentId: '323453082',
    trackingCode: 'STF-323453082',
    mode: 'sandbox',
    recipientName: 'মোহাম্মদ রাকিব',
    recipientPhone: '01711223344',
    recipientAddress: 'ঢাকা মিরপুর টেকনিক্যাল ট্রেনিং সেন্টার, Mirpur, Dhaka',
    codAmountBdt: 800,
    deliveryChargeBdt: 78,
    settlementStatus: 'cleared',
    deliveryType: 0,
    note: 'Call before delivery',
    status: 'partial_delivered',
    createdAt: '2026-11-20T17:10:00.000Z',
    updatedAt: '2026-11-21T10:00:00.000Z',
  },
  {
    id: 'dsp-2',
    orderId: 'ord-2',
    orderNumber: 'BM-2026-1002',
    subOrderId: 'sub-2',
    subOrderNumber: 'BM-2026-1002-S1',
    courierId: 'courier-steadfast',
    courierSlug: 'steadfast',
    courierName: 'SteadFast Courier',
    consignmentId: '323453046',
    trackingCode: 'STF-323453046',
    mode: 'live',
    recipientName: 'জারিয়াহ্ এগ্রো',
    recipientPhone: '01819334455',
    recipientAddress: 'শিকারপুর, নিমসার, বুড়িচং, কুমিল্লা-৩৫০০',
    codAmountBdt: 5200,
    deliveryChargeBdt: 172,
    settlementStatus: 'cleared',
    deliveryType: 0,
    note: '',
    status: 'delivered',
    createdAt: '2026-11-20T16:10:00.000Z',
    updatedAt: '2026-11-22T12:00:00.000Z',
  },
  {
    id: 'dsp-3',
    orderId: 'ord-3',
    orderNumber: 'BM-2026-1003',
    subOrderId: 'sub-3',
    subOrderNumber: 'BM-2026-1003-S1',
    courierId: 'courier-steadfast',
    courierSlug: 'steadfast',
    courierName: 'SteadFast Courier',
    consignmentId: '317672748',
    trackingCode: 'STF-317672748',
    mode: 'sandbox',
    recipientName: 'Sheikh Hafiz',
    recipientPhone: '01912776655',
    recipientAddress: 'Faridpur Kotwali Thana',
    codAmountBdt: 2330,
    deliveryChargeBdt: 143,
    settlementStatus: 'pending',
    deliveryType: 1,
    note: 'Hub pickup',
    status: 'cancelled',
    createdAt: '2026-11-07T09:57:00.000Z',
    updatedAt: '2026-11-08T09:57:00.000Z',
  },
  {
    id: 'dsp-4',
    orderId: 'ord-4',
    orderNumber: 'BM-2026-1004',
    subOrderId: 'sub-4',
    subOrderNumber: 'BM-2026-1004-S1',
    courierId: 'courier-steadfast',
    courierSlug: 'steadfast',
    courierName: 'SteadFast Courier',
    consignmentId: '316814987',
    trackingCode: 'STF-316814987',
    mode: 'sandbox',
    recipientName: 'Ferose',
    recipientPhone: '01755221100',
    recipientAddress: 'Madaripur Sadar',
    codAmountBdt: 2265,
    deliveryChargeBdt: 143,
    settlementStatus: 'pending',
    deliveryType: 0,
    note: '',
    status: 'in_review',
    createdAt: '2026-11-05T05:28:00.000Z',
    updatedAt: '2026-11-05T05:28:00.000Z',
  },
];

test('validateSteadfastParcelInput and buildSteadfastCreateOrderPayload follow Packzy v1 spec', () => {
  assert.equal(normalizeSteadfastPhone('+8801711-223344'), '01711223344');

  const validRes = validateSteadfastParcelInput({
    invoice: 'BM-2026-9991',
    recipientName: 'Ariful Islam',
    recipientPhone: '+8801712345678',
    recipientAddress: 'House 14, Road 6, Dhanmondi, Dhaka',
    codAmountBdt: 1450,
    note: 'Call before arrival',
    itemDescription: 'Sundarbans Honey 1kg',
    totalLot: 2,
    deliveryType: 0,
  });
  assert.equal(validRes.valid, true);

  const payloadWithNotes = buildSteadfastCreateOrderPayload(
    {
      invoice: 'BM-2026-9991',
      recipientName: 'Ariful Islam',
      recipientPhone: '+8801712345678',
      recipientAddress: 'House 14, Road 6, Dhanmondi, Dhaka',
      codAmountBdt: 1450,
      note: 'Call before arrival',
      itemDescription: 'Sundarbans Honey 1kg',
      totalLot: 2,
      deliveryType: 0,
    },
    true
  );
  assert.equal(payloadWithNotes.recipient_phone, '01712345678');
  assert.equal(payloadWithNotes.note, 'Call before arrival');
  assert.equal(payloadWithNotes.total_lot, 2);

  const payloadWithoutNotes = buildSteadfastCreateOrderPayload(
    {
      invoice: 'BM-2026-9991',
      recipientName: 'Ariful Islam',
      recipientPhone: '01712345678',
      recipientAddress: 'House 14, Road 6, Dhanmondi, Dhaka',
      codAmountBdt: 1450,
      note: 'Should be omitted',
    },
    false
  );
  assert.equal('note' in payloadWithoutNotes, false);

  const invalidRes = validateSteadfastParcelInput({
    invoice: 'BAD INVOICE!',
    recipientName: 'A',
    recipientPhone: '0110000',
    recipientAddress: 'BD',
    codAmountBdt: -50,
  });
  assert.equal(invalidRes.valid, false);
  if (!invalidRes.valid) {
    assert.ok(invalidRes.fieldErrors.invoice);
    assert.ok(invalidRes.fieldErrors.recipientPhone);
    assert.ok(invalidRes.fieldErrors.codAmountBdt);
  }
});

test('filterCourierDispatches filters accurately by SteadFast status tabs, search field, and date range', () => {
  assert.equal(matchesParcelFilterTab(SAMPLE_DISPATCHES[0], 'partly_delivered'), true);
  assert.equal(matchesParcelFilterTab(SAMPLE_DISPATCHES[2], 'pick_n_drop'), true);
  assert.equal(getParcelStatusPresentation('partial_delivered').label, 'Partial delivery');

  const byCid = filterCourierDispatches(SAMPLE_DISPATCHES, {
    tab: 'all',
    searchField: 'consignment_id',
    query: '323453046',
  });
  assert.equal(byCid.length, 1);
  assert.equal(byCid[0].orderNumber, 'BM-2026-1002');

  const byDate = filterCourierDispatches(SAMPLE_DISPATCHES, {
    tab: 'all',
    searchField: 'consignment_id',
    query: '',
    dateFrom: '2026-11-19',
    dateTo: '2026-11-21',
  });
  assert.equal(byDate.length, 2);

  const byInReview = filterCourierDispatches(SAMPLE_DISPATCHES, {
    tab: 'in_review',
    searchField: 'invoice',
    query: '',
  });
  assert.equal(byInReview.length, 1);
  assert.equal(byInReview[0].consignmentId, '316814987');
});

test('computeCourierDashboardMetrics and computeLocalPaymentReconciliation compute exact totals', () => {
  const couriers = buildInitialBangladeshCouriers('2026-12-01T00:00:00.000Z').map((c) =>
    sanitizeCourierForClient(c)
  );
  const metrics = computeCourierDashboardMetrics(SAMPLE_DISPATCHES, [], couriers);
  assert.equal(metrics.totalParcels, 4);
  assert.equal(metrics.deliveredCount, 1);
  assert.equal(metrics.partlyDeliveredCount, 1);
  assert.equal(metrics.cancelledCount, 1);
  assert.equal(metrics.inReviewCount, 1);
  assert.equal(metrics.pickNDropCount, 1);
  assert.equal(metrics.totalCodBdt, 800 + 5200 + 2330 + 2265);
  assert.equal(metrics.clearedCodBdt, 6000);
  assert.equal(metrics.unsettledCodBdt, 2265);
  assert.equal(metrics.deliverySuccessRatePct, 67);

  const payments = computeLocalPaymentReconciliation(SAMPLE_DISPATCHES);
  assert.equal(payments.length, 1);
  assert.equal(payments[0].codCollectedTotalBdt, 6000);
  assert.equal(payments[0].deliveryChargeTotalBdt, 250);
  assert.equal(payments[0].amountBdt, 5750);
  assert.equal(payments[0].status, 'paid');
});

test('estimateBdCourierDeliveryChargeBdt and default police stations cover Dhaka and nationwide zones', () => {
  assert.equal(estimateBdCourierDeliveryChargeBdt('Mirpur, Dhaka', 1000, 0), 80);
  assert.equal(estimateBdCourierDeliveryChargeBdt('Nangalkot, Cumilla', 1000, 0), 130);
  assert.equal(estimateBdCourierDeliveryChargeBdt('Nangalkot, Cumilla', 1000, 1), 110);
  const stations = buildDefaultBangladeshPoliceStations();
  assert.ok(stations.length >= 20);
  assert.ok(stations.some((s) => s.thana === 'Nangalkot'));
});
