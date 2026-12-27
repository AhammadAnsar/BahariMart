import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderManagementRows,
  buildOrdersCsv,
  computeOrderKpis,
  filterAndSortOrders,
} from './orderManagement';
import type { AdminOverviewPayload } from '../types/commerce';

const mockOverview: AdminOverviewPayload = {
  metrics: {
    gmvBdt: 2150,
    commissionRevenueBdt: 200,
    activeVendors: 2,
    totalProducts: 2,
    totalOrders: 2,
    pendingReturns: 0,
    pendingJobs: 0,
  },
  products: [
    {
      id: 'p-1',
      slug: 'honey',
      productType: 'physical',
      sellerId: 's-1',
      sellerName: 'Sundarbans Apiary',
      categorySlug: 'organic-pantry',
      categoryEn: 'Organic Pantry',
      categoryBn: 'অর্গানিক',
      titleEn: 'Sundarbans Khalisha Honey',
      titleBn: 'সুন্দরবনের মধু',
      subtitleEn: 'Raw honey',
      subtitleBn: 'খাঁটি মধু',
      descriptionEn: 'Raw',
      descriptionBn: 'খাঁটি',
      originEn: 'Satkhira',
      originBn: 'সাতক্ষীরা',
      imageUrl: '/src/assets/images/prod_sundarbans_honey_1796528091648.jpg',
      keywords: ['honey'],
      featuredRank: 1,
      active: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      variants: [
        {
          id: 'v-1',
          sku: 'HN-500',
          labelEn: '500g',
          labelBn: '৫০০ গ্রাম',
          priceBdt: 780,
          stock: 20,
          reservedStock: 0,
          weightGrams: 500,
        },
      ],
    },
    {
      id: 'p-2',
      slug: 'mpo-pack',
      productType: 'digital',
      sellerId: 's-1',
      sellerName: 'BahariMart Official',
      categorySlug: 'documents-forms',
      categoryEn: 'Documents & Forms',
      categoryBn: 'ডকুমেন্টস',
      titleEn: 'School MPO Forms Pack',
      titleBn: 'এমপিও ফরম',
      subtitleEn: 'DOCX + PDF',
      subtitleBn: 'ডক',
      descriptionEn: 'Forms',
      descriptionBn: 'ফরম',
      originEn: 'Digital',
      originBn: 'ডিজিটাল',
      imageUrl: null,
      keywords: ['mpo'],
      featuredRank: 2,
      active: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      variants: [
        {
          id: 'v-2',
          sku: 'MPO-01',
          labelEn: 'DOCX + PDF',
          labelBn: 'ডক',
          priceBdt: 250,
          stock: 999999,
          reservedStock: 0,
          weightGrams: 0,
          fulfillmentMode: 'digital',
          unlimitedStock: true,
        },
      ],
    },
  ],
  sellers: [],
  orders: [
    {
      id: 'o-1',
      orderNumber: 'BM-2026-0001',
      customerName: 'Nadia Rahman',
      phone: '01711223344',
      division: 'Dhaka Metro',
      address: 'Dhanmondi',
      paymentMethod: 'COD',
      paymentStatus: 'PENDING_COD',
      gatewayRef: 'COD-1',
      cartComposition: 'PHYSICAL_ONLY',
      subtotalBdt: 1560,
      promoDiscountBdt: 0,
      promoCodeApplied: null,
      deliveryFeeBdt: 60,
      totalPayableBdt: 1620,
      estimatedDays: '1-2 days',
      timeline: [],
      createdAt: '2026-12-06T08:00:00.000Z',
    },
    {
      id: 'o-2',
      orderNumber: 'BM-2026-0002',
      customerName: 'Kamrul Islam',
      phone: '01811223344',
      division: 'Dhaka Metro',
      address: 'Instant Digital',
      paymentMethod: 'BKASH',
      paymentStatus: 'PAID_SANDBOX',
      gatewayRef: 'BK-2',
      cartComposition: 'DIGITAL_ONLY',
      subtotalBdt: 500,
      promoDiscountBdt: 0,
      promoCodeApplied: null,
      deliveryFeeBdt: 0,
      totalPayableBdt: 500,
      estimatedDays: 'Instant',
      timeline: [],
      createdAt: '2026-11-01T08:00:00.000Z',
    },
  ],
  subOrders: [
    {
      id: 'sub-1',
      subOrderNumber: 'SUB-1',
      orderId: 'o-1',
      orderNumber: 'BM-2026-0001',
      sellerId: 's-1',
      sellerName: 'Sundarbans Apiary',
      status: 'PENDING',
      fulfillmentType: 'PHYSICAL',
      subtotalBdt: 1560,
      promoShareBdt: 0,
      commissionRatePct: 10,
      commissionAmountBdt: 156,
      netSellerPayoutBdt: 1404,
      courierName: 'Steadfast',
      trackingCode: 'SF-1',
      items: [
        {
          productId: 'p-1',
          variantId: 'v-1',
          sku: 'HN-500',
          titleEn: 'Sundarbans Khalisha Honey',
          titleBn: 'সুন্দরবনের মধু',
          variantLabelEn: '500g',
          variantLabelBn: '৫০০ গ্রাম',
          unitPriceBdt: 780,
          quantity: 2,
          lineTotalBdt: 1560,
          productType: 'physical',
        },
      ],
      createdAt: '2026-12-06T08:00:00.000Z',
      updatedAt: '2026-12-06T08:00:00.000Z',
    },
    {
      id: 'sub-2',
      subOrderNumber: 'SUB-2',
      orderId: 'o-2',
      orderNumber: 'BM-2026-0002',
      sellerId: 's-1',
      sellerName: 'BahariMart Official',
      status: 'DELIVERED',
      fulfillmentType: 'DIGITAL',
      subtotalBdt: 500,
      promoShareBdt: 0,
      commissionRatePct: 10,
      commissionAmountBdt: 50,
      netSellerPayoutBdt: 450,
      courierName: 'Instant Digital',
      trackingCode: 'DIG-2',
      items: [
        {
          productId: 'p-2',
          variantId: 'v-2',
          sku: 'MPO-01',
          titleEn: 'School MPO Forms Pack',
          titleBn: 'এমপিও ফরম',
          variantLabelEn: 'DOCX + PDF',
          variantLabelBn: 'ডক',
          unitPriceBdt: 250,
          quantity: 2,
          lineTotalBdt: 500,
          productType: 'digital',
        },
      ],
      createdAt: '2026-11-01T08:00:00.000Z',
      updatedAt: '2026-11-01T08:00:00.000Z',
    },
  ],
  returns: [],
  settlements: [],
  jobs: [],
  cacheStats: { entries: 2, hits: 5, misses: 1 },
  customers: [],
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
    termsAndConditions: '',
    businessLogoUrl: null,
    businessLogoName: null,
    updatedAt: '2026-12-06T00:00:00.000Z',
  },
  courierDispatches: [],
};

test('buildOrderManagementRows and computeOrderKpis categorize physical COD and delivered digital orders', () => {
  const rows = buildOrderManagementRows(mockOverview);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].bucket, 'pending_payment');
  assert.equal(rows[0].totalQty, 2);
  assert.equal(rows[0].paymentCategory, 'COD');
  assert.equal(rows[0].productTypeLabel, 'Physical');
  assert.equal(rows[0].shippingAddress, 'Dhanmondi, Dhaka Metro');
  assert.equal(rows[0].shippedViaCourier, 'Steadfast');
  assert.equal(rows[0].shippedViaConsignmentId, 'SF-1');
  assert.equal(rows[1].bucket, 'delivered');
  assert.equal(rows[1].paymentCategory, 'Digital Pay');
  assert.equal(rows[1].productTypeLabel, 'Digital');
  assert.equal(rows[1].division, 'Instant Digital');

  const kpis = computeOrderKpis(rows);
  assert.equal(kpis.length, 8);
  assert.equal(kpis.find((k) => k.id === 'all')?.count, 2);
  assert.equal(kpis.find((k) => k.id === 'pending_payment')?.count, 1);
  assert.equal(kpis.find((k) => k.id === 'delivered')?.count, 1);
});

test('filterAndSortOrders filters by search, bucket, dateRange, productType and sorts by price', () => {
  const rows = buildOrderManagementRows(mockOverview);
  const nowMs = Date.parse('2026-12-06T12:00:00.000Z');

  const recentOnly = filterAndSortOrders(rows, {
    query: '',
    bucket: 'all',
    dateRange: '7d',
    productType: 'all',
    paymentMethod: 'all',
    sortField: 'date',
    sortDir: 'desc',
    nowMs,
  });
  assert.equal(recentOnly.length, 1);
  assert.equal(recentOnly[0].orderNumber, 'BM-2026-0001');

  const digitalSearch = filterAndSortOrders(rows, {
    query: 'MPO',
    bucket: 'all',
    dateRange: 'all',
    productType: 'digital',
    paymentMethod: 'BKASH',
    sortField: 'price',
    sortDir: 'asc',
    nowMs,
  });
  assert.equal(digitalSearch.length, 1);
  assert.equal(digitalSearch[0].orderNumber, 'BM-2026-0002');
});

test('buildOrdersCsv escapes commas and formats valid header and rows', () => {
  const rows = buildOrderManagementRows(mockOverview);
  const csv = buildOrdersCsv(rows);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith('Order ID,Customer Name,Customer ID (Phone),Order Date'));
  assert.ok(lines[1].includes('BM-2026-0001'));
  assert.ok(lines[2].includes('"01 Nov, 2026"'));
});
