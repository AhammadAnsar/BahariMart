import type { AdminOverviewPayload, OrderRecord, SubOrderRecord } from '../types/commerce';
import { getProductType, type OrderStatus, type PaymentMethod, type ProductType } from './commerce';
import {
  deriveOrderPaymentCategory,
  resolveOrderPaidAmountBdt,
  type OrderPaymentCategory,
} from './orderIdFormat';

export type OrderKpiBucket =
  | 'all'
  | 'pending_payment'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded'
  | 'pending_review';

export type OrderDateRangeFilter = 'all' | 'today' | '7d' | '30d';
export type OrderSortField = 'orderNumber' | 'qty' | 'price' | 'date';
export type SortDirection = 'asc' | 'desc';

export interface OrderManagementRow {
  id: string;
  orderNumber: string;
  primaryProductId: string;
  primaryProductTitle: string;
  primaryProductImage: string | null;
  primaryVariantLabel: string;
  primarySku: string;
  primaryUnitPriceBdt: number;
  categoryLabel: string;
  productType: ProductType;
  totalQty: number;
  itemCount: number;
  totalPayableBdt: number;
  deliveryFeeBdt: number;
  createdAt: string;
  formattedDate: string;
  customerName: string;
  customerIdCode: string;
  phone: string;
  division: string;
  shippingAddress: string;
  paymentMethod: PaymentMethod;
  paymentCategory: OrderPaymentCategory;
  paymentStatus: OrderRecord['paymentStatus'];
  paidAmountBdt: number;
  dueAmountBdt: number;
  cartComposition: OrderRecord['cartComposition'];
  productTypeLabel: string;
  shippedViaCourier: string | null;
  shippedViaConsignmentId: string | null;
  rawStatus: OrderStatus;
  bucket: Exclude<OrderKpiBucket, 'all'>;
  statusDisplay: 'Delivered' | 'Pending' | 'Processing' | 'Shipped' | 'Cancelled' | 'Refunded' | 'Review';
  subOrders: SubOrderRecord[];
  hasPendingReturn: boolean;
}

export interface OrderKpiSummary {
  id: OrderKpiBucket;
  label: string;
  count: number;
  deltaPct: number;
  isPositive: boolean;
}

export interface OrderFilterOptions {
  query: string;
  bucket: OrderKpiBucket;
  dateRange: OrderDateRangeFilter;
  productType: 'all' | ProductType;
  paymentMethod: 'all' | PaymentMethod;
  sortField: OrderSortField;
  sortDir: SortDirection;
  nowMs?: number;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatOrderDisplayDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Recent';
  const d = new Date(ts);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTH_SHORT[d.getMonth()] ?? 'Jan';
  return `${day} ${mon}, ${d.getFullYear()}`;
}

function deriveOrderRawStatus(order: OrderRecord, subs: SubOrderRecord[]): OrderStatus {
  if (order.paymentStatus === 'REFUNDED' || subs.some((s) => s.status === 'REFUNDED')) {
    return 'REFUNDED';
  }
  if (subs.length > 0 && subs.every((s) => s.status === 'CANCELLED')) {
    return 'CANCELLED';
  }
  if (subs.some((s) => s.status === 'RETURN_REQUESTED')) {
    return 'RETURN_REQUESTED';
  }
  if (subs.length > 0 && subs.every((s) => s.status === 'DELIVERED')) {
    return 'DELIVERED';
  }
  if (subs.some((s) => s.status === 'SHIPPED')) {
    return 'SHIPPED';
  }
  if (subs.some((s) => s.status === 'PACKED' || s.status === 'CONFIRMED')) {
    return 'CONFIRMED';
  }
  return 'PENDING';
}

function deriveBucket(
  order: OrderRecord,
  rawStatus: OrderStatus,
  hasPendingReturn: boolean
): {
  bucket: Exclude<OrderKpiBucket, 'all'>;
  statusDisplay: OrderManagementRow['statusDisplay'];
} {
  if (rawStatus === 'REFUNDED') return { bucket: 'refunded', statusDisplay: 'Refunded' };
  if (rawStatus === 'CANCELLED') return { bucket: 'cancelled', statusDisplay: 'Cancelled' };
  if (hasPendingReturn || rawStatus === 'RETURN_REQUESTED') {
    return { bucket: 'pending_review', statusDisplay: 'Review' };
  }
  if (rawStatus === 'DELIVERED') return { bucket: 'delivered', statusDisplay: 'Delivered' };
  if (rawStatus === 'SHIPPED') return { bucket: 'shipped', statusDisplay: 'Shipped' };
  if (rawStatus === 'CONFIRMED' || rawStatus === 'PACKED') {
    return { bucket: 'processing', statusDisplay: 'Processing' };
  }
  if (order.paymentStatus === 'PENDING_COD') {
    return { bucket: 'pending_payment', statusDisplay: 'Pending' };
  }
  return { bucket: 'processing', statusDisplay: 'Processing' };
}

export function buildOrderManagementRows(overview: AdminOverviewPayload): OrderManagementRow[] {
  const productById = new Map(overview.products.map((p) => [p.id, p]));
  const subsByOrderId = new Map<string, SubOrderRecord[]>();
  for (const sub of overview.subOrders) {
    const arr = subsByOrderId.get(sub.orderId) ?? [];
    arr.push(sub);
    subsByOrderId.set(sub.orderId, arr);
  }
  const pendingReturnsByOrderNo = new Set(
    overview.returns.filter((r) => r.status === 'PENDING').map((r) => r.orderNumber)
  );

  return overview.orders.map((order) => {
    const subs = subsByOrderId.get(order.id) ?? [];
    const allItems = subs.flatMap((s) => s.items);
    const firstItem = allItems[0];
    const prod = firstItem ? productById.get(firstItem.productId) : undefined;
    const totalQty = allItems.reduce((sum, it) => sum + it.quantity, 0) || 1;
    const rawStatus = deriveOrderRawStatus(order, subs);
    const hasPendingReturn = pendingReturnsByOrderNo.has(order.orderNumber);
    const { bucket, statusDisplay } = deriveBucket(order, rawStatus, hasPendingReturn);
    const paidAmountBdt = resolveOrderPaidAmountBdt(order);
    const dueAmountBdt = Math.max(0, order.totalPayableBdt - paidAmountBdt);
    const paymentCategory = deriveOrderPaymentCategory(order);
    const productType = firstItem?.productType ?? (prod ? getProductType(prod) : 'physical');
    const productTypeLabel =
      order.cartComposition === 'HYBRID'
        ? 'Hybrid'
        : productType === 'book'
          ? 'Book'
          : productType === 'digital'
            ? 'Digital'
            : 'Physical';

    const matchedDispatches = (overview.courierDispatches || []).filter(
      (d) =>
        (d.orderId && d.orderId === order.id) ||
        (d.orderNumber && d.orderNumber === order.orderNumber)
    );
    const activeDispatch =
      matchedDispatches.find((d) => d.status.trim().toLowerCase() !== 'cancelled') ??
      matchedDispatches[0] ??
      null;
    const shippedViaCourier = activeDispatch?.courierName || subs[0]?.courierName || null;
    const shippedViaConsignmentId = activeDispatch?.consignmentId || subs[0]?.trackingCode || null;

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      primaryProductId: prod?.id ?? firstItem?.productId ?? '',
      primaryProductTitle: firstItem?.titleEn ?? prod?.titleEn ?? `Order ${order.orderNumber}`,
      primaryProductImage: prod?.imageUrl ?? null,
      primaryVariantLabel: firstItem?.variantLabelEn ?? 'Standard',
      primarySku: firstItem?.sku ?? 'N/A',
      primaryUnitPriceBdt: firstItem?.unitPriceBdt ?? order.totalPayableBdt,
      categoryLabel:
        prod?.categoryEn ??
        (order.cartComposition === 'DIGITAL_ONLY' ? 'Digital Products' : 'Superstore'),
      productType,
      productTypeLabel,
      totalQty,
      itemCount: allItems.length || 1,
      totalPayableBdt: order.totalPayableBdt,
      deliveryFeeBdt: order.deliveryFeeBdt,
      createdAt: order.createdAt,
      formattedDate: formatOrderDisplayDate(order.createdAt),
      customerName: order.customerName,
      customerIdCode: order.phone,
      phone: order.phone,
      division: order.cartComposition === 'DIGITAL_ONLY' ? 'Instant Digital' : String(order.division),
      shippingAddress:
        order.cartComposition === 'DIGITAL_ONLY'
          ? 'Instant Digital Delivery'
          : [order.address, order.division].filter(Boolean).join(', '),
      paymentMethod: order.paymentMethod,
      paymentCategory,
      paymentStatus: order.paymentStatus,
      paidAmountBdt,
      dueAmountBdt,
      cartComposition: order.cartComposition,
      shippedViaCourier:
        order.cartComposition === 'DIGITAL_ONLY' ? 'Instant Digital' : shippedViaCourier,
      shippedViaConsignmentId:
        order.cartComposition === 'DIGITAL_ONLY' ? null : shippedViaConsignmentId,
      rawStatus,
      bucket,
      statusDisplay,
      subOrders: subs,
      hasPendingReturn,
    };
  });
}

export function computeOrderKpis(rows: OrderManagementRow[]): OrderKpiSummary[] {
  const counts: Record<Exclude<OrderKpiBucket, 'all'>, number> = {
    pending_payment: 0,
    processing: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
    refunded: 0,
    pending_review: 0,
  };
  for (const row of rows) {
    counts[row.bucket] += 1;
  }

  const total = rows.length;
  const shareOfTotal = (n: number) =>
    total > 0 ? Number(((n / total) * 100).toFixed(1)) : 0;

  return [
    {
      id: 'all',
      label: 'Total Orders',
      count: total,
      deltaPct: total > 0 ? 100 : 0,
      isPositive: true,
    },
    {
      id: 'pending_payment',
      label: 'Pending Payment',
      count: counts.pending_payment,
      deltaPct: shareOfTotal(counts.pending_payment),
      isPositive: counts.pending_payment === 0,
    },
    {
      id: 'processing',
      label: 'Processing',
      count: counts.processing,
      deltaPct: shareOfTotal(counts.processing),
      isPositive: true,
    },
    {
      id: 'shipped',
      label: 'Shipped',
      count: counts.shipped,
      deltaPct: shareOfTotal(counts.shipped),
      isPositive: true,
    },
    {
      id: 'delivered',
      label: 'Delivered',
      count: counts.delivered,
      deltaPct: shareOfTotal(counts.delivered),
      isPositive: true,
    },
    {
      id: 'cancelled',
      label: 'Order Cancel',
      count: counts.cancelled,
      deltaPct: shareOfTotal(counts.cancelled),
      isPositive: counts.cancelled === 0,
    },
    {
      id: 'refunded',
      label: 'Refunds',
      count: counts.refunded,
      deltaPct: shareOfTotal(counts.refunded),
      isPositive: counts.refunded === 0,
    },
    {
      id: 'pending_review',
      label: 'Pending Review',
      count: counts.pending_review,
      deltaPct: shareOfTotal(counts.pending_review),
      isPositive: counts.pending_review === 0,
    },
  ];
}

export function filterAndSortOrders(
  rows: OrderManagementRow[],
  options: OrderFilterOptions
): OrderManagementRow[] {
  const q = options.query.trim().toLowerCase();
  const nowMs = options.nowMs ?? Date.now();
  const cutoffMs =
    options.dateRange === 'today'
      ? nowMs - 24 * 60 * 60 * 1000
      : options.dateRange === '7d'
        ? nowMs - 7 * 24 * 60 * 60 * 1000
        : options.dateRange === '30d'
          ? nowMs - 30 * 24 * 60 * 60 * 1000
          : 0;

  const filtered = rows.filter((row) => {
    if (options.bucket !== 'all' && row.bucket !== options.bucket) return false;
    if (options.productType !== 'all' && row.productType !== options.productType) return false;
    if (options.paymentMethod !== 'all' && row.paymentMethod !== options.paymentMethod) return false;
    if (cutoffMs > 0) {
      const ts = Date.parse(row.createdAt);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    if (!q) return true;
    return (
      row.primaryProductTitle.toLowerCase().includes(q) ||
      row.orderNumber.toLowerCase().includes(q) ||
      row.customerName.toLowerCase().includes(q) ||
      row.phone.toLowerCase().includes(q) ||
      row.shippingAddress.toLowerCase().includes(q) ||
      (row.shippedViaConsignmentId || '').toLowerCase().includes(q) ||
      row.paymentCategory.toLowerCase().includes(q) ||
      row.categoryLabel.toLowerCase().includes(q) ||
      row.primarySku.toLowerCase().includes(q)
    );
  });

  const dir = options.sortDir === 'asc' ? 1 : -1;
  return [...filtered].sort((a, b) => {
    switch (options.sortField) {
      case 'orderNumber':
        return a.orderNumber.localeCompare(b.orderNumber) * dir;
      case 'qty':
        return (a.totalQty - b.totalQty) * dir;
      case 'price':
        return (a.totalPayableBdt - b.totalPayableBdt) * dir;
      case 'date':
      default: {
        const ta = Date.parse(a.createdAt) || 0;
        const tb = Date.parse(b.createdAt) || 0;
        return (ta - tb) * dir;
      }
    }
  });
}

function escapeCsvCell(val: string | number): string {
  const str = String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildOrdersCsv(rows: OrderManagementRow[]): string {
  const header = [
    'Order ID',
    'Customer Name',
    'Customer ID (Phone)',
    'Order Date',
    'Total Bill (BDT)',
    'Paid (BDT)',
    'Product Type',
    'Payment Method',
    'Shipping Address',
    'Shipped Via',
    'Consignment ID',
    'Status',
  ];
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.orderNumber,
        r.customerName,
        r.phone,
        r.formattedDate,
        r.totalPayableBdt,
        r.paidAmountBdt,
        r.productTypeLabel,
        `${r.paymentCategory} (${r.paymentMethod})`,
        r.shippingAddress,
        r.shippedViaCourier || 'Not Dispatched',
        r.shippedViaConsignmentId || '',
        r.statusDisplay,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return lines.join('\n');
}
