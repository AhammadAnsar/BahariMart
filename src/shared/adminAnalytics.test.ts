import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDashboardReportCsv,
  computeAdminAnalytics,
  formatRelativeTime,
} from './adminAnalytics';
import type { AdminOverviewPayload } from '../types/commerce';

function makeBaseOverview(): AdminOverviewPayload {
  return {
    metrics: {
      gmvBdt: 0,
      commissionRevenueBdt: 0,
      activeVendors: 2,
      totalProducts: 2,
      totalOrders: 0,
      pendingReturns: 0,
      pendingJobs: 0,
    },
    products: [
      {
        id: 'prod-book-1',
        slug: 'shesher-kobita',
        productType: 'book',
        sellerId: 'seller-1',
        sellerName: 'Bangla Sahitya Press',
        categorySlug: 'books',
        categoryEn: 'Books',
        categoryBn: 'বই',
        titleEn: 'Shesher Kobita Hardcover',
        titleBn: 'শেষের কবিতা',
        subtitleEn: 'Collector hardcover edition',
        subtitleBn: 'সংগ্রাহক সংস্করণ',
        descriptionEn: 'Classic novel',
        descriptionBn: 'ধ্রুপদী উপন্যাস',
        originEn: 'Dhaka',
        originBn: 'ঢাকা',
        featuredRank: 1,
        active: true,
        imageUrl: '/src/assets/images/prod_bengali_books_1796528094194.jpg',
        keywords: ['book'],
        createdAt: '2026-12-01T00:00:00.000Z',
        variants: [
          {
            id: 'v-1',
            sku: 'BK-01',
            labelEn: 'Hardcover',
            labelBn: 'হার্ডকভার',
            weightGrams: 350,
            priceBdt: 420,
            compareAtBdt: 480,
            stock: 40,
            reservedStock: 0,
          },
        ],
      },
      {
        id: 'prod-dig-1',
        slug: 'mpo-forms',
        productType: 'digital',
        sellerId: 'seller-2',
        sellerName: 'BahariMart Official',
        categorySlug: 'documents-forms',
        categoryEn: 'Documents & Forms',
        categoryBn: 'ডকুমেন্টস',
        titleEn: 'School MPO Document Kit',
        titleBn: 'স্কুল এমপিও ফরম',
        subtitleEn: 'Editable DOCX + PDF kit',
        subtitleBn: 'এডিটেবল ফাইল প্যাক',
        descriptionEn: 'Editable DOCX pack',
        descriptionBn: 'এডিটেবল ডক',
        originEn: 'Digital',
        originBn: 'ডিজিটাল',
        featuredRank: 2,
        active: true,
        imageUrl: null,
        keywords: ['mpo'],
        createdAt: '2026-12-01T00:00:00.000Z',
        variants: [
          {
            id: 'v-2',
            sku: 'MPO-01',
            labelEn: 'DOCX + PDF',
            labelBn: 'ডক',
            weightGrams: 0,
            priceBdt: 250,
            stock: 999999,
            reservedStock: 0,
            fulfillmentMode: 'digital',
            unlimitedStock: true,
          },
        ],
      },
    ],
    sellers: [
      {
        id: 'seller-1',
        storeName: 'Bangla Sahitya Press',
        storeNameBn: 'বাংলা সাহিত্য প্রেস',
        slug: 'bangla-sahitya',
        ownerName: 'Arif',
        email: 'arif@example.com',
        phone: '01711000011',
        city: 'Dhaka',
        commissionRatePct: 10,
        verified: true,
        status: 'ACTIVE',
        joinedAt: '2026-11-01T00:00:00.000Z',
      },
    ],
    orders: [],
    subOrders: [],
    returns: [],
    settlements: [],
    jobs: [],
    cacheStats: { entries: 4, hits: 10, misses: 2 },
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
}

test('computeAdminAnalytics returns strictly zero metrics when there are no orders (zero hardcoded baselines)', () => {
  const empty = makeBaseOverview();
  const nowMs = Date.parse('2026-12-06T12:00:00.000Z');
  const result = computeAdminAnalytics(empty, nowMs, 'all');

  assert.equal(result.totals.ordersCount, 0);
  assert.equal(result.totals.grossRevenueBdt, 0);
  assert.equal(result.totals.commissionBdt, 0);
  assert.equal(result.totals.netPayoutBdt, 0);
  assert.equal(result.totals.avgOrderValueBdt, 0);
  assert.equal(result.totals.itemsSold, 0);
  assert.equal(result.totals.fulfillmentRatePct, 0);
  assert.equal(result.salesActivity.length, 0);
  assert.equal(result.topProducts.length, 0);
  assert.equal(result.ledgerRows.length, 0);
  assert.equal(result.divisionRevenue.length, 8);
  assert.ok(result.divisionRevenue.every((d) => d.orders === 0 && d.earningsBdt === 0 && d.intensity === 0));
  assert.ok(result.dailySeries.every((b) => b.orders === 0 && b.revenueBdt === 0));
});

test('computeAdminAnalytics computes exact live GMV, commission, 3-system mix, divisions, ledger, and period deltas', () => {
  const overview = makeBaseOverview();
  const nowMs = Date.parse('2026-12-06T12:00:00.000Z');

  // Order 1 (in current 7d window): Sylhet Book order ৳1,380 (3x420 + 120 delivery)
  overview.orders.push({
    id: 'ord-1',
    orderNumber: 'BM-2026-1001',
    customerName: 'Tanvir Ahmed',
    phone: '01711000001',
    division: 'Sylhet',
    address: 'Zindabazar, Sylhet',
    paymentMethod: 'BKASH',
    paymentStatus: 'PAID_SANDBOX',
    gatewayRef: 'BK-01',
    cartComposition: 'PHYSICAL_ONLY',
    subtotalBdt: 1260,
    promoDiscountBdt: 0,
    promoCodeApplied: null,
    deliveryFeeBdt: 120,
    totalPayableBdt: 1380,
    estimatedDays: '2-3 days',
    timeline: [],
    createdAt: '2026-12-06T08:00:00.000Z',
  });
  overview.subOrders.push({
    id: 'sub-1',
    subOrderNumber: 'SUB-1',
    orderId: 'ord-1',
    orderNumber: 'BM-2026-1001',
    sellerId: 'seller-1',
    sellerName: 'Bangla Sahitya Press',
    status: 'DELIVERED',
    fulfillmentType: 'PHYSICAL',
    subtotalBdt: 1260,
    promoShareBdt: 0,
    commissionRatePct: 10,
    commissionAmountBdt: 126,
    netSellerPayoutBdt: 1134,
    courierName: 'Steadfast',
    trackingCode: 'SF-1',
    items: [
      {
        productId: 'prod-book-1',
        variantId: 'v-1',
        sku: 'BK-01',
        titleEn: 'Shesher Kobita Hardcover',
        titleBn: 'শেষের কবিতা',
        variantLabelEn: 'Hardcover',
        variantLabelBn: 'হার্ডকভার',
        unitPriceBdt: 420,
        quantity: 3,
        lineTotalBdt: 1260,
        productType: 'book',
      },
    ],
    createdAt: '2026-12-06T08:00:00.000Z',
    updatedAt: '2026-12-06T08:00:00.000Z',
  });

  // Order 2 (in prior 7d window, 10 days ago): Dhaka Digital order ৳500
  overview.orders.push({
    id: 'ord-2',
    orderNumber: 'BM-2026-1002',
    customerName: 'Nadia Rahman',
    phone: '01711000002',
    division: 'Dhaka Metro',
    address: 'Dhanmondi, Dhaka',
    paymentMethod: 'NAGAD',
    paymentStatus: 'PAID_SANDBOX',
    gatewayRef: 'NG-02',
    cartComposition: 'DIGITAL_ONLY',
    subtotalBdt: 500,
    promoDiscountBdt: 0,
    promoCodeApplied: null,
    deliveryFeeBdt: 0,
    totalPayableBdt: 500,
    estimatedDays: 'Instant',
    timeline: [],
    createdAt: '2026-11-26T08:00:00.000Z',
  });
  overview.subOrders.push({
    id: 'sub-2',
    subOrderNumber: 'SUB-2',
    orderId: 'ord-2',
    orderNumber: 'BM-2026-1002',
    sellerId: 'seller-2',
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
        productId: 'prod-dig-1',
        variantId: 'v-2',
        sku: 'MPO-01',
        titleEn: 'School MPO Document Kit',
        titleBn: 'স্কুল এমপিও ফরম',
        variantLabelEn: 'DOCX + PDF',
        variantLabelBn: 'ডক',
        unitPriceBdt: 250,
        quantity: 2,
        lineTotalBdt: 500,
        productType: 'digital',
      },
    ],
    createdAt: '2026-11-26T08:00:00.000Z',
    updatedAt: '2026-11-26T08:00:00.000Z',
  });

  // All-time check
  const allTime = computeAdminAnalytics(overview, nowMs, 'all');
  assert.equal(allTime.totals.ordersCount, 2);
  assert.equal(allTime.totals.grossRevenueBdt, 1880);
  assert.equal(allTime.totals.commissionBdt, 176);
  assert.equal(allTime.totals.netPayoutBdt, 1584);
  assert.equal(allTime.totals.itemsSold, 5);
  assert.equal(allTime.totals.avgOrderValueBdt, 940);
  assert.equal(allTime.totals.fulfillmentRatePct, 100);
  assert.equal(allTime.ledgerRows.length, 2);

  // Division check (strictly real counts)
  const sylhet = allTime.divisionRevenue.find((d) => d.division === 'Sylhet')!;
  const dhaka = allTime.divisionRevenue.find((d) => d.division === 'Dhaka')!;
  const khulna = allTime.divisionRevenue.find((d) => d.division === 'Khulna')!;
  assert.equal(sylhet.orders, 1);
  assert.equal(sylhet.earningsBdt, 1380);
  assert.equal(dhaka.orders, 1);
  assert.equal(dhaka.earningsBdt, 500);
  assert.equal(khulna.orders, 0);
  assert.equal(khulna.earningsBdt, 0);

  // 3-system mix check
  const bookMix = allTime.systemBreakdown.find((s) => s.productType === 'book')!;
  const digitalMix = allTime.systemBreakdown.find((s) => s.productType === 'digital')!;
  assert.equal(bookMix.revenueBdt, 1260);
  assert.equal(bookMix.unitsSold, 3);
  assert.equal(digitalMix.revenueBdt, 500);
  assert.equal(digitalMix.unitsSold, 2);

  // 7d window vs prior 7d window delta check: curr ৳1,380 vs prev ৳500 => +176%
  const last7d = computeAdminAnalytics(overview, nowMs, '7d');
  assert.equal(last7d.totals.ordersCount, 1);
  assert.equal(last7d.totals.grossRevenueBdt, 1380);
  const revKpi = last7d.kpis.find((k) => k.id === 'revenue')!;
  assert.equal(revKpi.deltaPct, 176);
  assert.equal(revKpi.isPositive, true);

  // CSV export check
  const csv = buildDashboardReportCsv(allTime);
  assert.ok(csv.includes('2026-12-06,1,3,1380,0,120,126,1134'));
  assert.ok(csv.includes('TOTAL,2,5,1880,0,120,176,1584'));
});

test('formatRelativeTime handles minutes, hours, and days cleanly', () => {
  const base = Date.parse('2026-12-06T12:00:00.000Z');
  assert.equal(formatRelativeTime('2026-12-06T11:45:00.000Z', base), '15 min ago');
  assert.equal(formatRelativeTime('2026-12-06T09:00:00.000Z', base), '3 hours ago');
  assert.equal(formatRelativeTime('2026-12-04T12:00:00.000Z', base), '2 days ago');
});
