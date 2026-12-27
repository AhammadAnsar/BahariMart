import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConfirmationWhatsappHref,
  buildOrderConfirmationSummary,
  composeCustomerName,
  composeFullDeliveryAddress,
  extractConfirmationItems,
  isValidBdPhone,
  normalizeBdPhone,
  resolveDeliveryZoneFromAddress,
  resolveEffectivePaymentMethod,
  validateShippingStep,
} from './checkoutFlow';
import { createEmptyBdAddress } from './bdAddress';
import type { OrderRecord } from '../types/commerce';

test('normalizes and validates Bangladeshi phone numbers', () => {
  assert.equal(normalizeBdPhone('+880 1715-889900'), '01715889900');
  assert.equal(isValidBdPhone('+8801715889900'), true);
  assert.equal(isValidBdPhone('01911223344'), true);
  assert.equal(isValidBdPhone('01234567890'), false);
  assert.equal(isValidBdPhone('0171588'), false);
});

test('validates physical shipping step requires hierarchical BD address, name, and BD phone', () => {
  const invalid = validateShippingStep(
    {
      firstName: '',
      lastName: '',
      email: 'bad-email',
      phone: '123',
      bdAddress: createEmptyBdAddress(),
      division: 'Dhaka Metro',
    },
    { requiresShippingAddress: true, lang: 'en' }
  );
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.firstName);
  assert.ok(invalid.errors.phone);
  assert.ok(invalid.errors.email);
  assert.ok(invalid.errors.bdAddress?.divisionId);
  assert.ok(invalid.errors.bdAddress?.districtId);
  assert.ok(invalid.errors.bdAddress?.upazilaId);
  assert.ok(invalid.errors.bdAddress?.unionId);
  assert.ok(invalid.errors.bdAddress?.postOffice);
  assert.ok(invalid.errors.bdAddress?.village);
  assert.ok(invalid.errors.bdAddress?.houseName);

  const bdAddress = {
    divisionId: 'div-01',
    divisionName: 'Dhaka',
    divisionNameBn: 'ঢাকা',
    districtId: 'dis-01',
    districtName: 'Dhaka',
    districtNameBn: 'ঢাকা',
    upazilaId: 'cc-01',
    upazilaName: 'Dhaka North City Corporation',
    upazilaNameBn: 'ঢাকা উত্তর সিটি কর্পোরেশন',
    upazilaKind: 'city_corp' as const,
    unionId: 'tha-0533',
    unionName: 'Banani',
    unionNameBn: 'বনানী',
    postOffice: 'Banani - 1213',
    village: 'Block C',
    houseName: 'House 12, Road 4',
    landmark: 'Near Banani Park',
  };

  const valid = validateShippingStep(
    {
      firstName: 'Mahmudul',
      lastName: 'Hasan',
      email: '',
      phone: '01715889900',
      bdAddress,
      division: resolveDeliveryZoneFromAddress(bdAddress),
    },
    { requiresShippingAddress: true, lang: 'en' }
  );
  assert.equal(valid.valid, true);
  assert.equal(resolveDeliveryZoneFromAddress(bdAddress), 'Dhaka Metro');
  assert.equal(composeCustomerName('Mahmudul', 'Hasan'), 'Mahmudul Hasan');
  assert.match(composeFullDeliveryAddress(bdAddress, 'en'), /House 12, Road 4.*Banani.*Dhaka/);
});

test('digital-only checkout skips physical address and requires valid email', () => {
  const missingEmail = validateShippingStep(
    {
      firstName: 'Sadia',
      lastName: 'Afrin',
      email: '',
      phone: '01819223344',
      bdAddress: createEmptyBdAddress(),
      division: 'Dhaka Metro',
    },
    { requiresShippingAddress: false, lang: 'en' }
  );
  assert.equal(missingEmail.valid, false);
  assert.ok(missingEmail.errors.email);
  assert.equal(missingEmail.errors.bdAddress, undefined);

  const ok = validateShippingStep(
    {
      firstName: 'Sadia',
      lastName: 'Afrin',
      email: 'sadia@example.com',
      phone: '01819223344',
      bdAddress: createEmptyBdAddress(),
      division: 'Dhaka Metro',
    },
    { requiresShippingAddress: false, lang: 'en' }
  );
  assert.equal(ok.valid, true);
});

test('disallows COD fallback on digital/hybrid carts', () => {
  assert.equal(resolveEffectivePaymentMethod('COD', true), 'COD');
  assert.equal(resolveEffectivePaymentMethod('COD', false), 'BKASH');
  assert.equal(resolveEffectivePaymentMethod('NAGAD', false), 'NAGAD');
});

test('builds clean order confirmation summary card data from live order record', () => {
  const order: OrderRecord = {
    id: 'ord-1',
    orderNumber: 'BM-2026-2044',
    customerName: 'Mahmudul Hasan',
    phone: '01715889900',
    division: 'Dhaka Metro',
    address: 'House 12, Dhaka',
    paymentMethod: 'COD',
    paymentStatus: 'PENDING_COD',
    cartComposition: 'PHYSICAL_ONLY',
    subtotalBdt: 1200,
    promoDiscountBdt: 120,
    deliveryFeeBdt: 60,
    totalPayableBdt: 1140,
    gatewayRef: '',
    promoCodeApplied: 'BAHARI100',
    estimatedDays: '1-2 days',
    createdAt: '2026-06-04T15:46:00.000Z',
    timeline: [],
  };

  const summary = buildOrderConfirmationSummary(order, 'en');
  assert.equal(summary.orderId, 'BM-2026-2044');
  assert.equal(summary.paymentMethodLabel, 'Cash on Delivery');
  assert.equal(summary.totalFormatted, '৳1,140');
  assert.equal(summary.isDigitalOnly, false);
  assert.match(summary.dateTimeLabel, /^\d{2}\/\d{2}\/\d{2} \d{2}:\d{2}$/);

  const summaryBn = buildOrderConfirmationSummary(order, 'bn');
  assert.equal(summaryBn.paymentMethodLabel, 'ক্যাশ অন ডেলিভারি');
  assert.equal(summaryBn.totalFormatted, '৳১,১৪০');
  assert.match(summaryBn.dateTimeLabel, /^[০-৯]{2}\/[০-৯]{2}\/[০-৯]{2} [০-৯]{2}:[০-৯]{2}$/);
});

test('extracts localized confirmation line items and builds safe WhatsApp order help URL', () => {
  const items = extractConfirmationItems(
    [
      {
        id: 'sub-1',
        subOrderNumber: 'BMDN-2612001-1',
        orderId: 'ord-1',
        orderNumber: 'BMDN-2612001',
        sellerId: 'sel-1',
        sellerName: 'Dhaka Naturals',
        status: 'PENDING',
        subtotalBdt: 2170,
        promoShareBdt: 0,
        commissionRatePct: 10,
        commissionAmountBdt: 217,
        netSellerPayoutBdt: 1953,
        courierName: 'Steadfast',
        trackingCode: '',
        createdAt: '2026-12-19T10:00:00.000Z',
        updatedAt: '2026-12-19T10:00:00.000Z',
        items: [
          {
            productId: 'prod-1',
            variantId: 'var-1',
            sku: 'UV-20W',
            titleEn: 'UV Insect Killer 20W',
            titleBn: 'ইউভি পোকা মারার ল্যাম্প ২০ ওয়াট',
            variantLabelEn: 'Medium 18 inch',
            variantLabelBn: 'মাঝারি ১৮ ইঞ্চি',
            unitPriceBdt: 2170,
            quantity: 2,
            lineTotalBdt: 4340,
          },
        ],
      },
    ],
    'bn'
  );

  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'ইউভি পোকা মারার ল্যাম্প ২০ ওয়াট');
  assert.equal(items[0].variantLabel, 'মাঝারি ১৮ ইঞ্চি');
  assert.equal(items[0].quantity, 2);

  const waHref = buildConfirmationWhatsappHref(
    'BMDN-2612001',
    '৳ 4,410',
    'BahariMart',
    '01970447979',
    'bn'
  );
  assert.ok(waHref);
  assert.match(waHref, /^https:\/\/wa\.me\/8801970447979\?text=/);
  assert.ok(waHref.includes('BMDN-2612001'));
  assert.equal(
    buildConfirmationWhatsappHref('BMDN-2612001', '৳ 4,410', 'BahariMart', '123', 'en'),
    null
  );
});
