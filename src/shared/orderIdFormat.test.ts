import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveOrderPaymentCategory,
  deriveVendorShortCode,
  generateVendorOrderNumber,
  resolveOrderPaidAmountBdt,
} from './orderIdFormat';

test('deriveVendorShortCode produces clean 2-letter vendor codes', () => {
  assert.equal(deriveVendorShortCode('Dhaka Naturals'), 'DN');
  assert.equal(deriveVendorShortCode('Nangalkot Electronics'), 'NE');
  assert.equal(deriveVendorShortCode('BahariMart Official'), 'BO');
  assert.equal(deriveVendorShortCode('Sylhet'), 'SY');
  assert.equal(deriveVendorShortCode('  '), 'BM');
});

test('generateVendorOrderNumber formats BM<VC>-YYMM001 and sequences per vendor & month', () => {
  const dec2026 = new Date('2026-12-18T10:00:00.000Z');
  const jan2027 = new Date('2027-01-05T10:00:00.000Z');

  // First order for Dhaka Naturals in Dec 2026
  const first = generateVendorOrderNumber({
    vendorName: 'Dhaka Naturals',
    date: dec2026,
    existingOrderNumbers: [],
  });
  assert.equal(first, 'BMDN-2612001');

  // Second order for Dhaka Naturals in Dec 2026
  const second = generateVendorOrderNumber({
    vendorName: 'Dhaka Naturals',
    date: dec2026,
    existingOrderNumbers: [first],
  });
  assert.equal(second, 'BMDN-2612002');

  // Different vendor in same month starts at 001
  const otherVendor = generateVendorOrderNumber({
    vendorName: 'Nangalkot Electronics',
    date: dec2026,
    existingOrderNumbers: [first, second],
  });
  assert.equal(otherVendor, 'BMNE-2612001');

  // New month resets counter to 001 for Dhaka Naturals
  const nextMonth = generateVendorOrderNumber({
    vendorName: 'Dhaka Naturals',
    date: jan2027,
    existingOrderNumbers: [first, second, otherVendor],
  });
  assert.equal(nextMonth, 'BMDN-2701001');

  // High sequence numbers stay cleanly formatted
  const high = generateVendorOrderNumber({
    vendorName: 'Nangalkot Electronics',
    date: dec2026,
    existingOrderNumbers: ['BMNE-2612099', 'BMNE-2612999'],
  });
  assert.equal(high, 'BMNE-26121000');
});

test('deriveOrderPaymentCategory & resolveOrderPaidAmountBdt classify COD, Partial Pay, and Digital Pay', () => {
  assert.equal(
    deriveOrderPaymentCategory({
      paymentMethod: 'COD',
      paymentStatus: 'PENDING_COD',
      totalPayableBdt: 1500,
      paidAmountBdt: 0,
    }),
    'COD'
  );
  assert.equal(
    deriveOrderPaymentCategory({
      paymentMethod: 'COD',
      paymentStatus: 'PARTIAL_PAID',
      totalPayableBdt: 1500,
      paidAmountBdt: 500,
    }),
    'Partial Pay'
  );
  assert.equal(
    deriveOrderPaymentCategory({
      paymentMethod: 'BKASH',
      paymentStatus: 'PAID_SANDBOX',
      totalPayableBdt: 1500,
      paidAmountBdt: 1500,
    }),
    'Digital Pay'
  );
  assert.equal(
    resolveOrderPaidAmountBdt({
      paymentStatus: 'PAID_SANDBOX',
      totalPayableBdt: 1850,
    }),
    1850
  );
  assert.equal(
    resolveOrderPaidAmountBdt({
      paymentStatus: 'PARTIAL_PAID',
      totalPayableBdt: 1850,
      paidAmountBdt: 600,
    }),
    600
  );
});
