import type { AdminOverviewPayload, OrderRecord, SubOrderRecord } from '../types/commerce';
import { getProductType, type PaymentMethod, type ProductType } from './commerce';

export type DashboardTimeframe = '7d' | '30d' | '90d' | 'all';
export type ChartGranularity = 'daily' | 'weekly' | 'monthly';

export type BangladeshMapDivision =
  | 'Dhaka'
  | 'Chattogram'
  | 'Sylhet'
  | 'Rajshahi'
  | 'Khulna'
  | 'Barishal'
  | 'Rangpur'
  | 'Mymensingh';

export interface KpiCardMetric {
  id: 'revenue' | 'orders' | 'aov' | 'fulfillment';
  label: string;
  rawValue: number;
  formattedValue: string;
  deltaPct: number | null;
  isPositive: boolean;
  subtext: string;
  series: number[];
}

export interface TimeSeriesBucket {
  key: string;
  label: string;
  fullLabel: string;
  orders: number;
  revenueBdt: number;
  commissionBdt: number;
  netPayoutBdt: number;
  itemsQty: number;
}

export interface SalesActivityItem {
  id: string;
  title: string;
  customerName: string;
  relativeTime: string;
  amountBdt: number;
  isRefund: boolean;
  isCancelled: boolean;
  statusLabel: string;
  orderNumber: string;
}

export interface TopEarningProduct {
  productId: string;
  title: string;
  productType: ProductType;
  image: string;
  unitPriceBdt: number;
  unitsSold: number;
  totalEarnedBdt: number;
  sharePct: number;
}

export interface DivisionRevenueRow {
  division: BangladeshMapDivision;
  orders: number;
  earningsBdt: number;
  sharePct: number;
  intensity: number;
}

export interface SystemRevenueBreakdown {
  productType: ProductType;
  label: string;
  revenueBdt: number;
  unitsSold: number;
  orderCount: number;
  sharePct: number;
}

export interface PaymentMethodBreakdown {
  method: PaymentMethod;
  label: string;
  orderCount: number;
  revenueBdt: number;
  sharePct: number;
}

export interface DailyLedgerRow {
  dateKey: string;
  dateLabel: string;
  ordersCount: number;
  itemsCount: number;
  grossBdt: number;
  promoDiscountBdt: number;
  deliveryFeeBdt: number;
  commissionBdt: number;
  netPayoutBdt: number;
}

export interface AdminDashboardAnalytics {
  timeframe: DashboardTimeframe;
  totals: {
    ordersCount: number;
    activeOrdersCount: number;
    cancelledOrdersCount: number;
    refundedOrdersCount: number;
    itemsSold: number;
    grossRevenueBdt: number;
    promoDiscountBdt: number;
    deliveryFeeBdt: number;
    commissionBdt: number;
    netPayoutBdt: number;
    avgOrderValueBdt: number;
    fulfillmentRatePct: number;
    fulfilledSubOrders: number;
    totalSubOrders: number;
    pendingReturnsCount: number;
  };
  kpis: KpiCardMetric[];
  dailySeries: TimeSeriesBucket[];
  weeklySeries: TimeSeriesBucket[];
  monthlySeries: TimeSeriesBucket[];
  salesActivity: SalesActivityItem[];
  topProducts: TopEarningProduct[];
  divisionRevenue: DivisionRevenueRow[];
  systemBreakdown: SystemRevenueBreakdown[];
  paymentBreakdown: PaymentMethodBreakdown[];
  ledgerRows: DailyLedgerRow[];
  catalogPulse: {
    activeProducts: number;
    totalProducts: number;
    customersCount: number;
    activeVendors: number;
    activeOffers: number;
    totalOfferRedemptions: number;
    publishedPosts: number;
    publishedPages: number;
    activeEvents: number;
  };
}

export const BANGLADESH_DIVISIONS_ORDER: BangladeshMapDivision[] = [
  'Dhaka',
  'Chattogram',
  'Sylhet',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
];

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeBangladeshDivision(raw: string): BangladeshMapDivision {
  const cleaned = (raw || '').trim().toLowerCase();
  if (cleaned.includes('chatto') || cleaned.includes('chitta')) return 'Chattogram';
  if (cleaned.includes('sylhet')) return 'Sylhet';
  if (cleaned.includes('rajshahi')) return 'Rajshahi';
  if (cleaned.includes('khulna')) return 'Khulna';
  if (cleaned.includes('barish') || cleaned.includes('baris')) return 'Barishal';
  if (cleaned.includes('rangpur')) return 'Rangpur';
  if (cleaned.includes('mymen')) return 'Mymensingh';
  return 'Dhaka';
}

export function formatRelativeTime(isoDate: string, nowMs = Date.now()): string {
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return 'Recently';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hour${diffHr === 1 ? '' : 's'} ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} day${diffDay === 1 ? '' : 's'} ago`;
}

function toUtcDateKey(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDayShort(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS_SHORT[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, '0')}`;
}

function formatLedgerDate(dateKey: string): string {
  const [yyyy, mm, dd] = dateKey.split('-');
  const monIdx = Math.max(0, Math.min(11, Number(mm) - 1));
  return `${dd} ${MONTHS_SHORT[monIdx]}, ${yyyy}`;
}

function getWindowDays(timeframe: DashboardTimeframe): number | null {
  if (timeframe === '7d') return 7;
  if (timeframe === '30d') return 30;
  if (timeframe === '90d') return 90;
  return null;
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current > 0 ? 100 : null;
  }
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function isOrderExcludedFromRevenue(order: OrderRecord, subs: SubOrderRecord[]): boolean {
  if (order.paymentStatus === 'REFUNDED') return true;
  if (subs.length > 0 && subs.every((s) => s.status === 'CANCELLED' || s.status === 'REFUNDED')) {
    return true;
  }
  return false;
}

function deriveOrderStatusBadge(order: OrderRecord, subs: SubOrderRecord[]): {
  label: string;
  isRefund: boolean;
  isCancelled: boolean;
} {
  if (order.paymentStatus === 'REFUNDED' || subs.some((s) => s.status === 'REFUNDED')) {
    return { label: 'Refunded', isRefund: true, isCancelled: false };
  }
  if (subs.length > 0 && subs.every((s) => s.status === 'CANCELLED')) {
    return { label: 'Cancelled', isRefund: false, isCancelled: true };
  }
  if (subs.length > 0 && subs.every((s) => s.status === 'DELIVERED')) {
    return { label: 'Delivered', isRefund: false, isCancelled: false };
  }
  if (subs.some((s) => s.status === 'SHIPPED')) {
    return { label: 'Shipped', isRefund: false, isCancelled: false };
  }
  if (subs.some((s) => s.status === 'PACKED' || s.status === 'CONFIRMED')) {
    return { label: 'Processing', isRefund: false, isCancelled: false };
  }
  return { label: 'Pending', isRefund: false, isCancelled: false };
}

/**
 * Pure, 100% live calculation engine for the BahariMart Admin Dashboard.
 * Zero hardcoded baselines, zero dummy fallback rows, zero fabricated deltas.
 */
export function computeAdminAnalytics(
  overview: AdminOverviewPayload,
  nowMs = Date.now(),
  timeframe: DashboardTimeframe = 'all'
): AdminDashboardAnalytics {
  const allOrders = overview.orders || [];
  const allSubOrders = overview.subOrders || [];
  const allProducts = overview.products || [];
  const allReturns = overview.returns || [];
  const allCustomers = overview.customers || [];
  const allOffers = overview.offers || [];
  const allPosts = overview.posts || [];
  const allPages = overview.pages || [];
  const allEvents = overview.events || [];
  const allSellers = overview.sellers || [];

  const productById = new Map(allProducts.map((p) => [p.id, p]));
  const subsByOrderId = new Map<string, SubOrderRecord[]>();
  for (const sub of allSubOrders) {
    const list = subsByOrderId.get(sub.orderId) ?? [];
    list.push(sub);
    subsByOrderId.set(sub.orderId, list);
  }

  // Filter orders into current window and immediately preceding comparison window
  const windowDays = getWindowDays(timeframe);
  const windowStartMs = windowDays !== null ? nowMs - windowDays * DAY_MS : -Infinity;
  const prevStartMs = windowDays !== null ? nowMs - windowDays * 2 * DAY_MS : -Infinity;

  const orders = allOrders.filter((o) => {
    if (windowDays === null) return true;
    const ts = Date.parse(o.createdAt);
    return Number.isFinite(ts) && ts >= windowStartMs && ts <= nowMs + DAY_MS;
  });

  const prevOrders =
    windowDays !== null
      ? allOrders.filter((o) => {
          const ts = Date.parse(o.createdAt);
          return Number.isFinite(ts) && ts >= prevStartMs && ts < windowStartMs;
        })
      : [];

  const activeOrderIds = new Set(orders.map((o) => o.id));
  const subOrders = allSubOrders.filter((s) => activeOrderIds.has(s.orderId));
  const prevOrderIds = new Set(prevOrders.map((o) => o.id));
  const prevSubOrders = allSubOrders.filter((s) => prevOrderIds.has(s.orderId));

  // Core financial & operational sums (100% live)
  let grossRevenueBdt = 0;
  let promoDiscountBdt = 0;
  let deliveryFeeBdt = 0;
  let activeOrdersCount = 0;
  let cancelledOrdersCount = 0;
  let refundedOrdersCount = 0;

  for (const ord of orders) {
    const subs = subsByOrderId.get(ord.id) ?? [];
    const statusInfo = deriveOrderStatusBadge(ord, subs);
    if (statusInfo.isRefund) {
      refundedOrdersCount += 1;
      continue;
    }
    if (statusInfo.isCancelled) {
      cancelledOrdersCount += 1;
      continue;
    }
    activeOrdersCount += 1;
    grossRevenueBdt += ord.totalPayableBdt;
    promoDiscountBdt += ord.promoDiscountBdt || 0;
    deliveryFeeBdt += ord.deliveryFeeBdt || 0;
  }

  const validSubOrders = subOrders.filter(
    (s) => s.status !== 'CANCELLED' && s.status !== 'REFUNDED'
  );
  const fulfilledSubOrders = validSubOrders.filter(
    (s) => s.status === 'DELIVERED' || s.status === 'SHIPPED' || s.fulfillmentType === 'DIGITAL'
  );

  const commissionBdt = validSubOrders.reduce((sum, s) => sum + s.commissionAmountBdt, 0);
  const netPayoutBdt = validSubOrders.reduce((sum, s) => sum + s.netSellerPayoutBdt, 0);
  const itemsSold = validSubOrders.reduce(
    (sum, s) => sum + s.items.reduce((acc, it) => acc + it.quantity, 0),
    0
  );

  const avgOrderValueBdt = activeOrdersCount > 0 ? Math.round(grossRevenueBdt / activeOrdersCount) : 0;
  const fulfillmentRatePct =
    validSubOrders.length > 0
      ? Number(((fulfilledSubOrders.length / validSubOrders.length) * 100).toFixed(1))
      : 0;

  // Previous period sums (for genuine period-over-period delta when windowDays !== null)
  let prevRevenueBdt = 0;
  let prevActiveOrders = 0;
  for (const ord of prevOrders) {
    const subs = subsByOrderId.get(ord.id) ?? [];
    if (!isOrderExcludedFromRevenue(ord, subs)) {
      prevActiveOrders += 1;
      prevRevenueBdt += ord.totalPayableBdt;
    }
  }
  const prevValidSubs = prevSubOrders.filter(
    (s) => s.status !== 'CANCELLED' && s.status !== 'REFUNDED'
  );
  const prevFulfilledSubs = prevValidSubs.filter(
    (s) => s.status === 'DELIVERED' || s.status === 'SHIPPED' || s.fulfillmentType === 'DIGITAL'
  );
  const prevAovBdt = prevActiveOrders > 0 ? Math.round(prevRevenueBdt / prevActiveOrders) : 0;
  const prevFulfillmentPct =
    prevValidSubs.length > 0
      ? Number(((prevFulfilledSubs.length / prevValidSubs.length) * 100).toFixed(1))
      : 0;

  // ---------------------------------------------------------------------------
  // Time-Series Builders (Daily, Weekly, Monthly — 100% real calendar buckets)
  // ---------------------------------------------------------------------------
  const dailyWindowCount = windowDays === 7 ? 7 : windowDays === 90 ? 30 : 14;
  const todayUtcMidnight = Date.UTC(
    new Date(nowMs).getUTCFullYear(),
    new Date(nowMs).getUTCMonth(),
    new Date(nowMs).getUTCDate()
  );

  const dailyBucketsMap = new Map<string, TimeSeriesBucket>();
  const dailySeries: TimeSeriesBucket[] = [];
  for (let i = dailyWindowCount - 1; i >= 0; i--) {
    const dayMs = todayUtcMidnight - i * DAY_MS;
    const key = toUtcDateKey(dayMs);
    const bucket: TimeSeriesBucket = {
      key,
      label: formatDayShort(dayMs),
      fullLabel: formatLedgerDate(key),
      orders: 0,
      revenueBdt: 0,
      commissionBdt: 0,
      netPayoutBdt: 0,
      itemsQty: 0,
    };
    dailyBucketsMap.set(key, bucket);
    dailySeries.push(bucket);
  }

  // Weekly series: last 8 rolling 7-day windows ending today
  const weeklySeries: TimeSeriesBucket[] = [];
  for (let w = 7; w >= 0; w--) {
    const endMs = todayUtcMidnight - w * 7 * DAY_MS + DAY_MS - 1;
    const startMs = endMs - 7 * DAY_MS + 1;
    weeklySeries.push({
      key: `w-${8 - w}`,
      label: formatDayShort(startMs),
      fullLabel: `${formatDayShort(startMs)} – ${formatDayShort(endMs)}`,
      orders: 0,
      revenueBdt: 0,
      commissionBdt: 0,
      netPayoutBdt: 0,
      itemsQty: 0,
    });
  }

  // Monthly series: last 6 calendar months ending current month
  const nowDate = new Date(nowMs);
  const monthlyBucketsMap = new Map<string, TimeSeriesBucket>();
  const monthlySeries: TimeSeriesBucket[] = [];
  for (let m = 5; m >= 0; m--) {
    const d = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - m, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = MONTHS_SHORT[d.getUTCMonth()];
    const bucket: TimeSeriesBucket = {
      key,
      label,
      fullLabel: `${label} ${d.getUTCFullYear()}`,
      orders: 0,
      revenueBdt: 0,
      commissionBdt: 0,
      netPayoutBdt: 0,
      itemsQty: 0,
    };
    monthlyBucketsMap.set(key, bucket);
    monthlySeries.push(bucket);
  }

  // Daily financial ledger map (only dates with real orders)
  const ledgerMap = new Map<string, DailyLedgerRow>();

  for (const ord of orders) {
    const ts = Date.parse(ord.createdAt);
    if (!Number.isFinite(ts)) continue;
    const subs = subsByOrderId.get(ord.id) ?? [];
    const excluded = isOrderExcludedFromRevenue(ord, subs);
    const validOrderSubs = subs.filter((s) => s.status !== 'CANCELLED' && s.status !== 'REFUNDED');
    const orderCommission = validOrderSubs.reduce((s, sub) => s + sub.commissionAmountBdt, 0);
    const orderNet = validOrderSubs.reduce((s, sub) => s + sub.netSellerPayoutBdt, 0);
    const orderItems = validOrderSubs.reduce(
      (s, sub) => s + sub.items.reduce((a, it) => a + it.quantity, 0),
      0
    );
    const orderRev = excluded ? 0 : ord.totalPayableBdt;
    const orderPromo = excluded ? 0 : ord.promoDiscountBdt || 0;
    const orderDelivery = excluded ? 0 : ord.deliveryFeeBdt || 0;

    // 1. Daily bucket
    const dayKey = toUtcDateKey(ts);
    const dayBucket = dailyBucketsMap.get(dayKey);
    if (dayBucket) {
      dayBucket.orders += 1;
      dayBucket.revenueBdt += orderRev;
      dayBucket.commissionBdt += orderCommission;
      dayBucket.netPayoutBdt += orderNet;
      dayBucket.itemsQty += orderItems;
    }

    // 2. Weekly bucket
    const daysAgo = Math.floor((todayUtcMidnight + DAY_MS - 1 - ts) / DAY_MS);
    if (daysAgo >= 0 && daysAgo < 56) {
      const weekIdxFromEnd = Math.floor(daysAgo / 7);
      const weekBucket = weeklySeries[7 - weekIdxFromEnd];
      if (weekBucket) {
        weekBucket.orders += 1;
        weekBucket.revenueBdt += orderRev;
        weekBucket.commissionBdt += orderCommission;
        weekBucket.netPayoutBdt += orderNet;
        weekBucket.itemsQty += orderItems;
      }
    }

    // 3. Monthly bucket
    const od = new Date(ts);
    const monthKey = `${od.getUTCFullYear()}-${String(od.getUTCMonth() + 1).padStart(2, '0')}`;
    const monthBucket = monthlyBucketsMap.get(monthKey);
    if (monthBucket) {
      monthBucket.orders += 1;
      monthBucket.revenueBdt += orderRev;
      monthBucket.commissionBdt += orderCommission;
      monthBucket.netPayoutBdt += orderNet;
      monthBucket.itemsQty += orderItems;
    }

    // 4. Financial ledger row
    const existingLedger = ledgerMap.get(dayKey) ?? {
      dateKey: dayKey,
      dateLabel: formatLedgerDate(dayKey),
      ordersCount: 0,
      itemsCount: 0,
      grossBdt: 0,
      promoDiscountBdt: 0,
      deliveryFeeBdt: 0,
      commissionBdt: 0,
      netPayoutBdt: 0,
    };
    existingLedger.ordersCount += 1;
    existingLedger.itemsCount += orderItems;
    existingLedger.grossBdt += orderRev;
    existingLedger.promoDiscountBdt += orderPromo;
    existingLedger.deliveryFeeBdt += orderDelivery;
    existingLedger.commissionBdt += orderCommission;
    existingLedger.netPayoutBdt += orderNet;
    ledgerMap.set(dayKey, existingLedger);
  }

  const ledgerRows = Array.from(ledgerMap.values()).sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey)
  );

  // Sparklines directly from dailySeries (real daily values)
  const revenueSpark = dailySeries.map((b) => b.revenueBdt);
  const ordersSpark = dailySeries.map((b) => b.orders);
  const aovSpark = dailySeries.map((b) => (b.orders > 0 ? Math.round(b.revenueBdt / b.orders) : 0));
  const itemsSpark = dailySeries.map((b) => b.itemsQty);

  const revenueDelta = windowDays !== null ? computeDeltaPct(grossRevenueBdt, prevRevenueBdt) : null;
  const ordersDelta = windowDays !== null ? computeDeltaPct(orders.length, prevOrders.length) : null;
  const aovDelta = windowDays !== null ? computeDeltaPct(avgOrderValueBdt, prevAovBdt) : null;
  const fulfillmentDelta =
    windowDays !== null && prevValidSubs.length > 0
      ? Number((fulfillmentRatePct - prevFulfillmentPct).toFixed(1))
      : null;

  const kpis: KpiCardMetric[] = [
    {
      id: 'revenue',
      label: 'Total Revenue',
      rawValue: grossRevenueBdt,
      formattedValue: `৳${grossRevenueBdt.toLocaleString('en-US')}`,
      deltaPct: revenueDelta,
      isPositive: (revenueDelta ?? 0) >= 0,
      subtext:
        windowDays !== null
          ? `vs prior ${windowDays}d (৳${prevRevenueBdt.toLocaleString('en-US')})`
          : `Commission ৳${commissionBdt.toLocaleString('en-US')} · Net ৳${netPayoutBdt.toLocaleString('en-US')}`,
      series: revenueSpark,
    },
    {
      id: 'orders',
      label: 'Total Orders',
      rawValue: orders.length,
      formattedValue: orders.length.toLocaleString('en-US'),
      deltaPct: ordersDelta,
      isPositive: (ordersDelta ?? 0) >= 0,
      subtext:
        windowDays !== null
          ? `vs prior ${windowDays}d (${prevOrders.length} orders)`
          : `${activeOrdersCount} active · ${itemsSold} units sold`,
      series: ordersSpark,
    },
    {
      id: 'aov',
      label: 'Average Order Value',
      rawValue: avgOrderValueBdt,
      formattedValue: `৳${avgOrderValueBdt.toLocaleString('en-US')}`,
      deltaPct: aovDelta,
      isPositive: (aovDelta ?? 0) >= 0,
      subtext:
        activeOrdersCount > 0
          ? `Across ${activeOrdersCount} active order${activeOrdersCount === 1 ? '' : 's'}`
          : 'No active orders in range',
      series: aovSpark,
    },
    {
      id: 'fulfillment',
      label: 'Fulfillment Rate',
      rawValue: fulfillmentRatePct,
      formattedValue: `${fulfillmentRatePct}%`,
      deltaPct: fulfillmentDelta,
      isPositive: (fulfillmentDelta ?? 0) >= 0,
      subtext:
        validSubOrders.length > 0
          ? `${fulfilledSubOrders.length} of ${validSubOrders.length} shipments fulfilled`
          : 'Awaiting first shipment',
      series: itemsSpark,
    },
  ];

  // ---------------------------------------------------------------------------
  // Live Sales Activity Feed (100% real orders & returns — zero fake fallbacks)
  // ---------------------------------------------------------------------------
  const salesActivity: SalesActivityItem[] = [...orders]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 6)
    .map((ord) => {
      const subs = subsByOrderId.get(ord.id) ?? [];
      const firstItem = subs[0]?.items[0];
      const badge = deriveOrderStatusBadge(ord, subs);
      return {
        id: ord.id,
        title: firstItem ? firstItem.titleEn : `Order ${ord.orderNumber}`,
        customerName: ord.customerName,
        relativeTime: formatRelativeTime(ord.createdAt, nowMs),
        amountBdt: ord.totalPayableBdt,
        isRefund: badge.isRefund,
        isCancelled: badge.isCancelled,
        statusLabel: badge.label,
        orderNumber: ord.orderNumber,
      };
    });

  // ---------------------------------------------------------------------------
  // Top Earning Products (100% real sub-order line totals — zero fake weights)
  // ---------------------------------------------------------------------------
  const productAgg = new Map<
    string,
    { title: string; productType: ProductType; image: string; unitPriceBdt: number; unitsSold: number; earnedBdt: number }
  >();

  for (const sub of validSubOrders) {
    for (const item of sub.items) {
      const prod = productById.get(item.productId);
      const pType: ProductType = item.productType || (prod ? getProductType(prod) : 'physical');
      const existing = productAgg.get(item.productId);
      if (existing) {
        existing.unitsSold += item.quantity;
        existing.earnedBdt += item.lineTotalBdt;
      } else {
        productAgg.set(item.productId, {
          title: prod?.titleEn || item.titleEn,
          productType: pType,
          image: prod?.imageUrl || '',
          unitPriceBdt: item.unitPriceBdt,
          unitsSold: item.quantity,
          earnedBdt: item.lineTotalBdt,
        });
      }
    }
  }

  const totalProductEarned = Array.from(productAgg.values()).reduce((s, p) => s + p.earnedBdt, 0);
  const topProducts: TopEarningProduct[] = Array.from(productAgg.entries())
    .sort((a, b) => b[1].earnedBdt - a[1].earnedBdt || b[1].unitsSold - a[1].unitsSold)
    .slice(0, 5)
    .map(([productId, stats]) => ({
      productId,
      title: stats.title,
      productType: stats.productType,
      image: stats.image,
      unitPriceBdt: stats.unitPriceBdt,
      unitsSold: stats.unitsSold,
      totalEarnedBdt: stats.earnedBdt,
      sharePct:
        totalProductEarned > 0
          ? Number(((stats.earnedBdt / totalProductEarned) * 100).toFixed(1))
          : 0,
    }));

  // ---------------------------------------------------------------------------
  // 3-System Commerce Breakdown (Books vs Digital vs Physical)
  // ---------------------------------------------------------------------------
  const systemAgg: Record<
    ProductType,
    { revenueBdt: number; unitsSold: number; orderIds: Set<string> }
  > = {
    book: { revenueBdt: 0, unitsSold: 0, orderIds: new Set() },
    digital: { revenueBdt: 0, unitsSold: 0, orderIds: new Set() },
    physical: { revenueBdt: 0, unitsSold: 0, orderIds: new Set() },
  };

  for (const sub of validSubOrders) {
    for (const item of sub.items) {
      const prod = productById.get(item.productId);
      const pType: ProductType = item.productType || (prod ? getProductType(prod) : 'physical');
      systemAgg[pType].revenueBdt += item.lineTotalBdt;
      systemAgg[pType].unitsSold += item.quantity;
      systemAgg[pType].orderIds.add(sub.orderId);
    }
  }

  const totalSystemRev =
    systemAgg.book.revenueBdt + systemAgg.digital.revenueBdt + systemAgg.physical.revenueBdt;

  const systemMeta: Array<{ type: ProductType; label: string }> = [
    { type: 'physical', label: 'Physical Goods' },
    { type: 'book', label: 'Books & E-Books' },
    { type: 'digital', label: 'Digital Products' },
  ];

  const systemBreakdown: SystemRevenueBreakdown[] = systemMeta.map(({ type, label }) => ({
    productType: type,
    label,
    revenueBdt: systemAgg[type].revenueBdt,
    unitsSold: systemAgg[type].unitsSold,
    orderCount: systemAgg[type].orderIds.size,
    sharePct:
      totalSystemRev > 0
        ? Number(((systemAgg[type].revenueBdt / totalSystemRev) * 100).toFixed(1))
        : 0,
  }));

  // ---------------------------------------------------------------------------
  // Payment Method Breakdown (100% live from orders)
  // ---------------------------------------------------------------------------
  const paymentAgg: Record<PaymentMethod, { orderCount: number; revenueBdt: number }> = {
    COD: { orderCount: 0, revenueBdt: 0 },
    BKASH: { orderCount: 0, revenueBdt: 0 },
    NAGAD: { orderCount: 0, revenueBdt: 0 },
    SSLCOMMERZ: { orderCount: 0, revenueBdt: 0 },
  };

  for (const ord of orders) {
    const subs = subsByOrderId.get(ord.id) ?? [];
    if (isOrderExcludedFromRevenue(ord, subs)) continue;
    const method = paymentAgg[ord.paymentMethod] ? ord.paymentMethod : 'COD';
    paymentAgg[method].orderCount += 1;
    paymentAgg[method].revenueBdt += ord.totalPayableBdt;
  }

  const paymentLabels: Record<PaymentMethod, string> = {
    COD: 'Cash on Delivery',
    BKASH: 'bKash',
    NAGAD: 'Nagad',
    SSLCOMMERZ: 'Card / SSLCommerz',
  };

  const paymentBreakdown: PaymentMethodBreakdown[] = (
    ['COD', 'BKASH', 'NAGAD', 'SSLCOMMERZ'] as PaymentMethod[]
  ).map((method) => ({
    method,
    label: paymentLabels[method],
    orderCount: paymentAgg[method].orderCount,
    revenueBdt: paymentAgg[method].revenueBdt,
    sharePct:
      grossRevenueBdt > 0
        ? Number(((paymentAgg[method].revenueBdt / grossRevenueBdt) * 100).toFixed(1))
        : 0,
  }));

  // ---------------------------------------------------------------------------
  // Bangladesh 8-Division Sales Revenue Map & Table (100% live — starts at 0)
  // ---------------------------------------------------------------------------
  const divisionMap = new Map<BangladeshMapDivision, { orders: number; earningsBdt: number }>();
  for (const div of BANGLADESH_DIVISIONS_ORDER) {
    divisionMap.set(div, { orders: 0, earningsBdt: 0 });
  }
  for (const ord of orders) {
    const subs = subsByOrderId.get(ord.id) ?? [];
    if (isOrderExcludedFromRevenue(ord, subs)) continue;
    const div = normalizeBangladeshDivision(String(ord.division || 'Dhaka'));
    const cur = divisionMap.get(div)!;
    cur.orders += 1;
    cur.earningsBdt += ord.totalPayableBdt;
  }

  const maxDivEarnings = Math.max(0, ...Array.from(divisionMap.values()).map((d) => d.earningsBdt));
  const divisionRevenue: DivisionRevenueRow[] = BANGLADESH_DIVISIONS_ORDER.map((division) => {
    const stats = divisionMap.get(division)!;
    return {
      division,
      orders: stats.orders,
      earningsBdt: stats.earningsBdt,
      sharePct:
        grossRevenueBdt > 0
          ? Number(((stats.earningsBdt / grossRevenueBdt) * 100).toFixed(1))
          : 0,
      intensity:
        maxDivEarnings > 0 && stats.earningsBdt > 0
          ? Number(Math.max(0.25, stats.earningsBdt / maxDivEarnings).toFixed(2))
          : 0,
    };
  }).sort((a, b) => b.earningsBdt - a.earningsBdt || b.orders - a.orders);

  return {
    timeframe,
    totals: {
      ordersCount: orders.length,
      activeOrdersCount,
      cancelledOrdersCount,
      refundedOrdersCount,
      itemsSold,
      grossRevenueBdt,
      promoDiscountBdt,
      deliveryFeeBdt,
      commissionBdt,
      netPayoutBdt,
      avgOrderValueBdt,
      fulfillmentRatePct,
      fulfilledSubOrders: fulfilledSubOrders.length,
      totalSubOrders: validSubOrders.length,
      pendingReturnsCount: allReturns.filter((r) => r.status === 'PENDING').length,
    },
    kpis,
    dailySeries,
    weeklySeries,
    monthlySeries,
    salesActivity,
    topProducts,
    divisionRevenue,
    systemBreakdown,
    paymentBreakdown,
    ledgerRows,
    catalogPulse: {
      activeProducts: allProducts.filter((p) => p.active).length,
      totalProducts: allProducts.length,
      customersCount: allCustomers.length,
      activeVendors: allSellers.filter((s) => s.status === 'ACTIVE').length,
      activeOffers: allOffers.filter((o) => o.active).length,
      totalOfferRedemptions: allOffers.reduce((s, o) => s + (o.usageCount || 0), 0),
      publishedPosts: allPosts.filter((p) => p.status === 'PUBLISHED').length,
      publishedPages: allPages.filter((p) => p.status === 'PUBLISHED').length,
      activeEvents: allEvents.filter((e) => e.status === 'ACTIVE').length,
    },
  };
}

/** Build a clean CSV financial & KPI summary report strictly from live ledger rows. */
export function buildDashboardReportCsv(analytics: AdminDashboardAnalytics): string {
  const header = [
    'Date',
    'Orders',
    'Items Sold',
    'Gross Revenue (BDT)',
    'Promo Discount (BDT)',
    'Delivery Fee (BDT)',
    'Platform Commission (BDT)',
    'Net Seller Payout (BDT)',
  ];
  const rows = analytics.ledgerRows.map((row) => [
    row.dateKey,
    row.ordersCount,
    row.itemsCount,
    row.grossBdt,
    row.promoDiscountBdt,
    row.deliveryFeeBdt,
    row.commissionBdt,
    row.netPayoutBdt,
  ]);
  const totalsRow = [
    'TOTAL',
    analytics.totals.ordersCount,
    analytics.totals.itemsSold,
    analytics.totals.grossRevenueBdt,
    analytics.totals.promoDiscountBdt,
    analytics.totals.deliveryFeeBdt,
    analytics.totals.commissionBdt,
    analytics.totals.netPayoutBdt,
  ];
  return [header, ...rows, totalsRow].map((cols) => cols.join(',')).join('\n');
}
