import type {
  AdminOverviewPayload,
  CourierDispatchRecord,
  OrderRecord,
  SubOrderRecord,
} from '../types/commerce';
import type { OrderStatus, PaymentMethod, ProductType } from './commerce';
import { formatOrderDisplayDate, type OrderDateRangeFilter } from './orderManagement';
import { resolveOrderPaidAmountBdt } from './orderIdFormat';

export type InvoiceStatusFilter = 'all' | 'paid' | 'due_cod' | 'cancelled_refunded';

export interface InvoiceLineItem {
  productId: string;
  sku: string;
  titleEn: string;
  titleBn: string;
  variantLabelEn: string;
  sellerName: string;
  productType: ProductType;
  unitPriceBdt: number;
  quantity: number;
  lineTotalBdt: number;
}

export interface InvoiceRecordView {
  id: string;
  invoiceNumber: string;
  orderId: string;
  orderNumber: string;
  issuedAt: string;
  formattedDate: string;
  dueDateLabel: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  shippingAddress: string;
  division: string;
  paymentMethod: PaymentMethod;
  paymentStatus: OrderRecord['paymentStatus'];
  orderStatus: OrderStatus;
  invoiceStatus: 'Paid' | 'COD Due' | 'Refunded' | 'Void';
  isPhysical: boolean;
  items: InvoiceLineItem[];
  totalItemsQty: number;
  subtotalBdt: number;
  promoDiscountBdt: number;
  promoCodeApplied: string | null;
  deliveryFeeBdt: number;
  totalBdt: number;
  paidAmountBdt: number;
  dueAmountBdt: number;
  dispatch: CourierDispatchRecord | null;
}

export interface InvoiceKpiSummary {
  totalInvoices: number;
  paidCount: number;
  dueCount: number;
  grossBilledBdt: number;
  collectedBdt: number;
  dueReceivableBdt: number;
}

export interface InvoiceFilterOptions {
  query: string;
  status: InvoiceStatusFilter;
  dateRange: OrderDateRangeFilter;
  paymentMethod: 'all' | PaymentMethod;
  nowMs?: number;
}

export function deriveInvoiceNumber(orderNumber: string): string {
  const clean = orderNumber.trim();
  if (!clean) return 'INV-0000';
  if (/^INV-/i.test(clean)) return clean;
  return clean.startsWith('BM-') ? `INV-${clean.slice(3)}` : `INV-${clean}`;
}

export function findActiveDispatchForOrder(
  dispatches: CourierDispatchRecord[],
  order: Pick<OrderRecord, 'id' | 'orderNumber'>
): CourierDispatchRecord | null {
  const matches = dispatches.filter(
    (d) =>
      (d.orderId && d.orderId === order.id) ||
      (d.orderNumber && d.orderNumber === order.orderNumber)
  );
  if (matches.length === 0) return null;
  const nonCancelled = matches.find((d) => d.status.trim().toLowerCase() !== 'cancelled');
  return nonCancelled ?? matches[0];
}

export function buildInvoiceForOrder(
  order: OrderRecord,
  subs: SubOrderRecord[],
  dispatches: CourierDispatchRecord[] = []
): InvoiceRecordView {
  const items: InvoiceLineItem[] = [];
  for (const sub of subs) {
    for (const it of sub.items) {
      items.push({
        productId: it.productId,
        sku: it.sku,
        titleEn: it.titleEn,
        titleBn: it.titleBn,
        variantLabelEn: it.variantLabelEn,
        sellerName: sub.sellerName,
        productType: it.productType ?? 'physical',
        unitPriceBdt: it.unitPriceBdt,
        quantity: it.quantity,
        lineTotalBdt: it.lineTotalBdt,
      });
    }
  }

  const totalItemsQty = items.reduce((sum, it) => sum + it.quantity, 0) || 1;
  const isPhysical =
    order.cartComposition !== 'DIGITAL_ONLY' &&
    (subs.some((s) => s.fulfillmentType !== 'DIGITAL') || items.some((i) => i.productType !== 'digital'));

  const orderStatus: OrderStatus =
    order.paymentStatus === 'REFUNDED' || subs.some((s) => s.status === 'REFUNDED')
      ? 'REFUNDED'
      : subs.length > 0 && subs.every((s) => s.status === 'CANCELLED')
        ? 'CANCELLED'
        : subs.some((s) => s.status === 'RETURN_REQUESTED')
          ? 'RETURN_REQUESTED'
          : subs.length > 0 && subs.every((s) => s.status === 'DELIVERED')
            ? 'DELIVERED'
            : subs.some((s) => s.status === 'SHIPPED')
              ? 'SHIPPED'
              : subs.some((s) => s.status === 'PACKED' || s.status === 'CONFIRMED')
                ? 'CONFIRMED'
                : 'PENDING';

  let invoiceStatus: InvoiceRecordView['invoiceStatus'] = 'COD Due';
  let paidAmountBdt = resolveOrderPaidAmountBdt(order);
  let dueAmountBdt = Math.max(0, order.totalPayableBdt - paidAmountBdt);

  if (order.paymentStatus === 'REFUNDED' || orderStatus === 'REFUNDED') {
    invoiceStatus = 'Refunded';
    paidAmountBdt = 0;
    dueAmountBdt = 0;
  } else if (orderStatus === 'CANCELLED') {
    invoiceStatus = 'Void';
    paidAmountBdt = 0;
    dueAmountBdt = 0;
  } else if (
    order.paymentStatus === 'PAID' ||
    order.paymentStatus === 'PAID_SANDBOX' ||
    orderStatus === 'DELIVERED' ||
    dueAmountBdt === 0
  ) {
    invoiceStatus = 'Paid';
    paidAmountBdt = order.totalPayableBdt;
    dueAmountBdt = 0;
  }

  const issuedMs = Date.parse(order.createdAt);
  const dueDateIso = Number.isFinite(issuedMs)
    ? new Date(issuedMs + (invoiceStatus === 'Paid' ? 0 : 3 * 24 * 60 * 60 * 1000)).toISOString()
    : order.createdAt;

  const dispatch = findActiveDispatchForOrder(dispatches, order);

  return {
    id: `inv-${order.id}`,
    invoiceNumber: deriveInvoiceNumber(order.orderNumber),
    orderId: order.id,
    orderNumber: order.orderNumber,
    issuedAt: order.createdAt,
    formattedDate: formatOrderDisplayDate(order.createdAt),
    dueDateLabel:
      invoiceStatus === 'Paid'
        ? 'Paid on issue'
        : invoiceStatus === 'Void'
          ? 'Voided'
          : invoiceStatus === 'Refunded'
            ? 'Refunded'
            : formatOrderDisplayDate(dueDateIso),
    customerName: order.customerName,
    customerPhone: order.phone,
    customerEmail: order.email || '',
    shippingAddress: order.address,
    division: order.cartComposition === 'DIGITAL_ONLY' ? 'Instant Digital' : String(order.division),
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    orderStatus,
    invoiceStatus,
    isPhysical,
    items,
    totalItemsQty,
    subtotalBdt: order.subtotalBdt,
    promoDiscountBdt: order.promoDiscountBdt,
    promoCodeApplied: order.promoCodeApplied,
    deliveryFeeBdt: order.deliveryFeeBdt,
    totalBdt: order.totalPayableBdt,
    paidAmountBdt,
    dueAmountBdt,
    dispatch,
  };
}

export function buildInvoiceRecords(overview: AdminOverviewPayload): InvoiceRecordView[] {
  const subsByOrderId = new Map<string, AdminOverviewPayload['subOrders']>();
  for (const sub of overview.subOrders) {
    const arr = subsByOrderId.get(sub.orderId) ?? [];
    arr.push(sub);
    subsByOrderId.set(sub.orderId, arr);
  }
  const dispatches = overview.courierDispatches || [];

  return overview.orders
    .map((order) => buildInvoiceForOrder(order, subsByOrderId.get(order.id) ?? [], dispatches))
    .sort((a, b) => (Date.parse(b.issuedAt) || 0) - (Date.parse(a.issuedAt) || 0));
}

export function computeInvoiceKpis(invoices: InvoiceRecordView[]): InvoiceKpiSummary {
  let paidCount = 0;
  let dueCount = 0;
  let grossBilledBdt = 0;
  let collectedBdt = 0;
  let dueReceivableBdt = 0;

  for (const inv of invoices) {
    if (inv.invoiceStatus !== 'Void' && inv.invoiceStatus !== 'Refunded') {
      grossBilledBdt += inv.totalBdt;
    }
    if (inv.invoiceStatus === 'Paid') {
      paidCount += 1;
      collectedBdt += inv.paidAmountBdt;
    } else if (inv.invoiceStatus === 'COD Due') {
      dueCount += 1;
      dueReceivableBdt += inv.dueAmountBdt;
    }
  }

  return {
    totalInvoices: invoices.length,
    paidCount,
    dueCount,
    grossBilledBdt,
    collectedBdt,
    dueReceivableBdt,
  };
}

export function filterInvoices(
  invoices: InvoiceRecordView[],
  options: InvoiceFilterOptions
): InvoiceRecordView[] {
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

  return invoices.filter((inv) => {
    if (options.status === 'paid' && inv.invoiceStatus !== 'Paid') return false;
    if (options.status === 'due_cod' && inv.invoiceStatus !== 'COD Due') return false;
    if (
      options.status === 'cancelled_refunded' &&
      inv.invoiceStatus !== 'Void' &&
      inv.invoiceStatus !== 'Refunded'
    ) {
      return false;
    }
    if (options.paymentMethod !== 'all' && inv.paymentMethod !== options.paymentMethod) {
      return false;
    }
    if (cutoffMs > 0) {
      const ts = Date.parse(inv.issuedAt);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    if (!q) return true;
    return (
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.orderNumber.toLowerCase().includes(q) ||
      inv.customerName.toLowerCase().includes(q) ||
      inv.customerPhone.toLowerCase().includes(q) ||
      (inv.dispatch?.consignmentId.toLowerCase().includes(q) ?? false) ||
      (inv.dispatch?.trackingCode.toLowerCase().includes(q) ?? false) ||
      inv.items.some((it) => it.titleEn.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q))
    );
  });
}

function escapeCsvCell(val: string | number): string {
  const str = String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildInvoicesCsv(invoices: InvoiceRecordView[]): string {
  const header = [
    'Invoice #',
    'Order ID',
    'Customer',
    'Phone',
    'Division',
    'Items Qty',
    'Subtotal (BDT)',
    'Discount (BDT)',
    'Delivery Fee (BDT)',
    'Total (BDT)',
    'Paid (BDT)',
    'Due (BDT)',
    'Payment Method',
    'Invoice Status',
    'Courier Consignment',
    'Issued Date',
  ];
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...invoices.map((inv) =>
      [
        inv.invoiceNumber,
        inv.orderNumber,
        inv.customerName,
        inv.customerPhone,
        inv.division,
        inv.totalItemsQty,
        inv.subtotalBdt,
        inv.promoDiscountBdt,
        inv.deliveryFeeBdt,
        inv.totalBdt,
        inv.paidAmountBdt,
        inv.dueAmountBdt,
        inv.paymentMethod,
        inv.invoiceStatus,
        inv.dispatch ? `${inv.dispatch.courierName} #${inv.dispatch.consignmentId}` : 'Not Dispatched',
        inv.formattedDate,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return lines.join('\n');
}
