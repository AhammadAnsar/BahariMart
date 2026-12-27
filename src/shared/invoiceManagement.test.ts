import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInvoiceRecords,
  buildInvoicesCsv,
  computeInvoiceKpis,
  deriveInvoiceNumber,
  filterInvoices,
} from './invoiceManagement';
import type { AdminOverviewPayload } from '../types/commerce';

const MOCK_OVERVIEW: AdminOverviewPayload = {
  metrics: {
    gmvBdt: 2140,
    commissionRevenueBdt: 120,
    activeVendors: 1,
    totalProducts: 1,
    totalOrders: 3,
    pendingReturns: 0,
    pendingJobs: 0,
  },
  products: [],
  sellers: [],
  customers: [],
  orders: [
    {
      id: 'ord-1',
      orderNumber: 'BM-2026-1001',
      customerName: 'Mahmudul Hasan',
      phone: '01715889900',
      email: 'mahmud@example.com',
      division: 'Dhaka Metro',
      address: 'House 18, Road 4, Dhanmondi',
      paymentMethod: 'COD',
      paymentStatus: 'PENDING_COD',
      gatewayRef: 'COD-1',
      cartComposition: 'PHYSICAL_ONLY',
      subtotalBdt: 1260,
      promoDiscountBdt: 0,
      promoCodeApplied: null,
      deliveryFeeBdt: 60,
      totalPayableBdt: 1320,
      estimatedDays: '2-3 days',
      timeline: [],
      createdAt: '2026-12-12T10:00:00.000Z',
    },
    {
      id: 'ord-2',
      orderNumber: 'BM-2026-1002',
      customerName: 'Nusrat Jahan',
      phone: '01819223344',
      division: 'Dhaka Metro',
      address: 'Digital Delivery',
      paymentMethod: 'BKASH',
      paymentStatus: 'PAID_SANDBOX',
      gatewayRef: 'BK-2',
      cartComposition: 'DIGITAL_ONLY',
      subtotalBdt: 320,
      promoDiscountBdt: 0,
      promoCodeApplied: null,
      deliveryFeeBdt: 0,
      totalPayableBdt: 320,
      estimatedDays: 'Instant',
      timeline: [],
      createdAt: '2026-12-13T10:00:00.000Z',
    },
    {
      id: 'ord-3',
      orderNumber: 'BM-2026-1003',
      customerName: 'Tariq Hasan',
      phone: '01911223344',
      division: 'Chattogram',
      address: 'Nasirabad',
      paymentMethod: 'COD',
      paymentStatus: 'PENDING_COD',
      gatewayRef: 'COD-3',
      cartComposition: 'PHYSICAL_ONLY',
      subtotalBdt: 500,
      promoDiscountBdt: 0,
      promoCodeApplied: null,
      deliveryFeeBdt: 120,
      totalPayableBdt: 620,
      estimatedDays: '3-5 days',
      timeline: [],
      createdAt: '2026-12-10T10:00:00.000Z',
    },
  ],
  subOrders: [
    {
      id: 'sub-1',
      subOrderNumber: 'BM-2026-1001-S1',
      orderId: 'ord-1',
      orderNumber: 'BM-2026-1001',
      sellerId: 'sel-1',
      sellerName: 'Dhaka Naturals',
      status: 'CONFIRMED',
      fulfillmentType: 'PHYSICAL',
      subtotalBdt: 1260,
      promoShareBdt: 0,
      commissionRatePct: 10,
      commissionAmountBdt: 126,
      netSellerPayoutBdt: 1134,
      courierName: 'SteadFast Courier',
      trackingCode: '',
      items: [
        {
          productId: 'p1',
          variantId: 'v1',
          sku: 'HONEY-1KG',
          titleEn: 'Sundarbans Raw Honey',
          titleBn: 'মধু',
          variantLabelEn: '1kg Jar',
          variantLabelBn: '১ কেজি',
          unitPriceBdt: 1260,
          quantity: 1,
          lineTotalBdt: 1260,
          productType: 'physical',
        },
      ],
      createdAt: '2026-12-12T10:00:00.000Z',
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
    {
      id: 'sub-2',
      subOrderNumber: 'BM-2026-1002-S1',
      orderId: 'ord-2',
      orderNumber: 'BM-2026-1002',
      sellerId: 'sel-1',
      sellerName: 'BahariMart Official',
      status: 'DELIVERED',
      fulfillmentType: 'DIGITAL',
      subtotalBdt: 320,
      promoShareBdt: 0,
      commissionRatePct: 0,
      commissionAmountBdt: 0,
      netSellerPayoutBdt: 320,
      courierName: 'Instant Digital',
      trackingCode: 'DIG-2',
      items: [
        {
          productId: 'p2',
          variantId: 'v2',
          sku: 'MPO-FORM',
          titleEn: 'School MPO Form Pack',
          titleBn: 'এমপিও ফরম',
          variantLabelEn: 'DOCX + PDF',
          variantLabelBn: 'DOCX',
          unitPriceBdt: 320,
          quantity: 1,
          lineTotalBdt: 320,
          productType: 'digital',
        },
      ],
      createdAt: '2026-12-13T10:00:00.000Z',
      updatedAt: '2026-12-13T10:00:00.000Z',
    },
    {
      id: 'sub-3',
      subOrderNumber: 'BM-2026-1003-S1',
      orderId: 'ord-3',
      orderNumber: 'BM-2026-1003',
      sellerId: 'sel-1',
      sellerName: 'Dhaka Naturals',
      status: 'CANCELLED',
      fulfillmentType: 'PHYSICAL',
      subtotalBdt: 500,
      promoShareBdt: 0,
      commissionRatePct: 10,
      commissionAmountBdt: 50,
      netSellerPayoutBdt: 450,
      courierName: 'SteadFast',
      trackingCode: '',
      items: [],
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
    },
  ],
  returns: [],
  settlements: [],
  tags: [],
  topics: [],
  events: [],
  offers: [],
  posts: [],
  pages: [],
  brands: [],
  categories: [],
  attributes: [],
  sizeGuides: [],
  reviews: [],
  wishlists: [],
  couriers: [],
  courierInvoiceSettings: {
    businessName: 'BahariMart',
    businessAddress: 'Boxgonj Bazar, Nangalkot, Cumilla',
    businessEmail: 'baharimart.sales@gmail.com',
    businessNumber: '01970447979',
    termsAndConditions: 'Inspect parcel before paying.',
    businessLogoUrl: null,
    businessLogoName: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  courierDispatches: [
    {
      id: 'dsp-1',
      orderId: 'ord-1',
      orderNumber: 'BM-2026-1001',
      subOrderId: 'sub-1',
      subOrderNumber: 'BM-2026-1001-S1',
      courierId: 'courier-steadfast',
      courierSlug: 'steadfast',
      courierName: 'SteadFast Courier',
      consignmentId: '323453017',
      trackingCode: 'STF-323453017',
      mode: 'sandbox',
      recipientName: 'Mahmudul Hasan',
      recipientPhone: '01715889900',
      recipientAddress: 'House 18, Road 4, Dhanmondi',
      codAmountBdt: 1320,
      note: '',
      status: 'in_review',
      createdAt: '2026-12-12T10:05:00.000Z',
      updatedAt: '2026-12-12T10:05:00.000Z',
    },
  ],
  jobs: [],
  cacheStats: { entries: 0, hits: 0, misses: 0 },
};

test('deriveInvoiceNumber normalizes order numbers into INV identifiers', () => {
  assert.equal(deriveInvoiceNumber('BM-2026-1007'), 'INV-2026-1007');
  assert.equal(deriveInvoiceNumber('INV-99'), 'INV-99');
});

test('buildInvoiceRecords and computeInvoiceKpis separate Paid, COD Due, and Void invoices accurately', () => {
  const invoices = buildInvoiceRecords(MOCK_OVERVIEW);
  assert.equal(invoices.length, 3);
  assert.equal(invoices[0].invoiceNumber, 'INV-2026-1002');
  assert.equal(invoices[0].invoiceStatus, 'Paid');
  assert.equal(invoices[0].isPhysical, false);

  const ord1 = invoices.find((i) => i.orderId === 'ord-1')!;
  assert.equal(ord1.invoiceStatus, 'COD Due');
  assert.equal(ord1.dueAmountBdt, 1320);
  assert.equal(ord1.dispatch?.consignmentId, '323453017');

  const ord3 = invoices.find((i) => i.orderId === 'ord-3')!;
  assert.equal(ord3.invoiceStatus, 'Void');
  assert.equal(ord3.dueAmountBdt, 0);

  const kpis = computeInvoiceKpis(invoices);
  assert.equal(kpis.totalInvoices, 3);
  assert.equal(kpis.paidCount, 1);
  assert.equal(kpis.dueCount, 1);
  assert.equal(kpis.grossBilledBdt, 1640);
  assert.equal(kpis.collectedBdt, 320);
  assert.equal(kpis.dueReceivableBdt, 1320);
});

test('filterInvoices filters by status, search query, and produces valid CSV', () => {
  const invoices = buildInvoiceRecords(MOCK_OVERVIEW);
  const dueOnly = filterInvoices(invoices, {
    query: '',
    status: 'due_cod',
    dateRange: 'all',
    paymentMethod: 'all',
  });
  assert.equal(dueOnly.length, 1);
  assert.equal(dueOnly[0].invoiceNumber, 'INV-2026-1001');

  const searchConsignment = filterInvoices(invoices, {
    query: '323453017',
    status: 'all',
    dateRange: 'all',
    paymentMethod: 'all',
  });
  assert.equal(searchConsignment.length, 1);

  const csv = buildInvoicesCsv(invoices);
  assert.ok(csv.includes('INV-2026-1001'));
  assert.ok(csv.includes('SteadFast Courier #323453017'));
});
