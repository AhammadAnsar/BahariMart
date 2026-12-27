import type { CourierDispatchRecord, CourierPublicView } from './courierIntegrations';

export type CourierParcelFilterTab =
  | 'all'
  | 'pending'
  | 'approval_pending'
  | 'delivered'
  | 'partly_delivered'
  | 'cancelled'
  | 'in_review'
  | 'exceptional'
  | 'pick_n_drop';

export type CourierSearchField = 'consignment_id' | 'invoice' | 'tracking_code' | 'phone';

export interface CourierReturnRequestRecord {
  id: string;
  courierId: string;
  courierName: string;
  consignmentId: string;
  invoice: string;
  trackingCode: string;
  reason: string;
  status: 'pending' | 'approved' | 'processing' | 'completed' | 'cancelled';
  mode: 'live' | 'sandbox';
  remoteId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CourierPickupRequestRecord {
  id: string;
  courierId: string;
  courierName: string;
  pickupAddress: string;
  contactName: string;
  contactPhone: string;
  estimatedParcels: number;
  preferredSlot: string;
  note: string;
  status: 'scheduled' | 'picked_up' | 'cancelled';
  createdAt: string;
  updatedAt: string;
}

export interface CourierPaymentRecord {
  id: string;
  courierId: string;
  courierName: string;
  paymentRef: string;
  amountBdt: number;
  codCollectedTotalBdt: number;
  deliveryChargeTotalBdt: number;
  parcelCount: number;
  method: string;
  status: 'paid' | 'processing' | 'pending';
  paidAt: string | null;
  createdAt: string;
}

export interface CourierPoliceStationRecord {
  id: string;
  district: string;
  division: string;
  thana: string;
  hubCode: string;
  homeDelivery: boolean;
  codAvailable: boolean;
}

export interface SteadfastCreateParcelInput {
  orderId?: string;
  invoice: string;
  recipientName: string;
  recipientPhone: string;
  alternativePhone?: string;
  recipientEmail?: string;
  recipientAddress: string;
  codAmountBdt: number;
  note?: string;
  itemDescription?: string;
  totalLot?: number;
  deliveryType?: 0 | 1;
}

export const PARCEL_STATUS_TABS: ReadonlyArray<{
  id: CourierParcelFilterTab;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'approval_pending', label: 'Approval pending' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'partly_delivered', label: 'Partly delivered' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'in_review', label: 'In review' },
  { id: 'exceptional', label: 'Exceptional' },
  { id: 'pick_n_drop', label: 'Pick-n-Drop' },
];

const BD_PHONE_REGEX = /^01[3-9]\d{8}$/;
const STEADFAST_INVOICE_REGEX = /^[A-Za-z0-9_-]{2,80}$/;

export function normalizeSteadfastPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    return digits.slice(2);
  }
  return digits;
}

export function estimateBdCourierDeliveryChargeBdt(
  address: string,
  codAmountBdt: number,
  deliveryType: 0 | 1 = 0
): number {
  const lower = address.toLowerCase();
  const isDhakaMetro =
    /\b(dhaka|dhanmondi|mirpur|uttara|gulshan|banani|mohammadpur|motijheel|badda|rampura|farmgate)\b/i.test(
      lower
    ) || /ঢাকা|মিরপুর|ধানমন্ডি|উত্তরা|গুলশান/.test(address);
  const isSubDhaka =
    /\b(savar|gazipur|narayanganj|keraniganj|tongi|ashulia)\b/i.test(lower) ||
    /সাভার|গাজীপুর|নারায়ণগঞ্জ/.test(address);

  let base = isDhakaMetro ? 70 : isSubDhaka ? 100 : 120;
  if (deliveryType === 1) {
    base = Math.max(50, base - 20);
  }
  const codFee = codAmountBdt > 0 ? Math.round(codAmountBdt * 0.01) : 0;
  return base + codFee;
}

export function validateSteadfastParcelInput(
  input: SteadfastCreateParcelInput
): { valid: true } | { valid: false; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};

  const invoice = input.invoice.trim();
  if (!STEADFAST_INVOICE_REGEX.test(invoice)) {
    fieldErrors.invoice =
      'Invoice must be 2–80 characters (letters, numbers, hyphens, or underscores).';
  }

  const name = input.recipientName.trim();
  if (name.length < 2 || name.length > 100) {
    fieldErrors.recipientName = 'Recipient name must be between 2 and 100 characters.';
  }

  const phone = normalizeSteadfastPhone(input.recipientPhone);
  if (!BD_PHONE_REGEX.test(phone)) {
    fieldErrors.recipientPhone = 'Recipient phone must be a valid 11-digit BD number (01XXXXXXXXX).';
  }

  if (input.alternativePhone && input.alternativePhone.trim()) {
    const alt = normalizeSteadfastPhone(input.alternativePhone);
    if (!BD_PHONE_REGEX.test(alt)) {
      fieldErrors.alternativePhone = 'Alternative phone must be a valid 11-digit BD number.';
    }
  }

  if (input.recipientEmail && input.recipientEmail.trim()) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.recipientEmail.trim())) {
      fieldErrors.recipientEmail = 'Recipient email is not valid.';
    }
  }

  const address = input.recipientAddress.trim();
  if (address.length < 5 || address.length > 250) {
    fieldErrors.recipientAddress = 'Recipient address must be between 5 and 250 characters.';
  }

  if (!Number.isFinite(input.codAmountBdt) || input.codAmountBdt < 0) {
    fieldErrors.codAmountBdt = 'COD amount must be 0 or greater.';
  }

  if (
    input.deliveryType !== undefined &&
    input.deliveryType !== 0 &&
    input.deliveryType !== 1
  ) {
    fieldErrors.deliveryType = 'Delivery type must be 0 (Home Delivery) or 1 (Point Delivery).';
  }

  if (input.totalLot !== undefined && (!Number.isInteger(input.totalLot) || input.totalLot < 1)) {
    fieldErrors.totalLot = 'Total lot must be a whole number >= 1.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, fieldErrors };
  }
  return { valid: true };
}

export function buildSteadfastCreateOrderPayload(
  input: SteadfastCreateParcelInput,
  sendCustomerNotes: boolean
): Record<string, string | number> {
  const payload: Record<string, string | number> = {
    invoice: input.invoice.trim(),
    recipient_name: input.recipientName.trim().slice(0, 100),
    recipient_phone: normalizeSteadfastPhone(input.recipientPhone),
    recipient_address: input.recipientAddress.trim().slice(0, 250),
    cod_amount: Math.max(0, Math.round(input.codAmountBdt)),
    delivery_type: input.deliveryType === 1 ? 1 : 0,
  };

  if (input.alternativePhone?.trim()) {
    payload.alternative_phone = normalizeSteadfastPhone(input.alternativePhone);
  }
  if (input.recipientEmail?.trim()) {
    payload.recipient_email = input.recipientEmail.trim().slice(0, 120);
  }
  if (sendCustomerNotes && input.note?.trim()) {
    payload.note = input.note.trim().slice(0, 240);
  }
  if (input.itemDescription?.trim()) {
    payload.item_description = input.itemDescription.trim().slice(0, 240);
  }
  if (input.totalLot && input.totalLot >= 1) {
    payload.total_lot = Math.floor(input.totalLot);
  }

  return payload;
}

export function matchesParcelFilterTab(
  dispatch: CourierDispatchRecord,
  tab: CourierParcelFilterTab
): boolean {
  if (tab === 'all') return true;
  const st = dispatch.status.trim().toLowerCase();

  switch (tab) {
    case 'pending':
      return st === 'pending';
    case 'approval_pending':
      return (
        st === 'delivered_approval_pending' ||
        st === 'partial_delivered_approval_pending' ||
        st === 'cancelled_approval_pending' ||
        st === 'unknown_approval_pending'
      );
    case 'delivered':
      return st === 'delivered';
    case 'partly_delivered':
      return st === 'partial_delivered' || st === 'partial_delivered_approval_pending';
    case 'cancelled':
      return st === 'cancelled' || st === 'cancelled_approval_pending';
    case 'in_review':
      return st === 'in_review' || st === 'in_transit' || st === 'out_for_delivery';
    case 'exceptional':
      return (
        st === 'hold' ||
        st === 'unknown' ||
        st === 'unknown_approval_pending' ||
        st === 'return_requested'
      );
    case 'pick_n_drop':
      return dispatch.deliveryType === 1;
    default:
      return true;
  }
}

export function getParcelStatusPresentation(rawStatus: string): {
  label: string;
  tone: 'emerald' | 'blue' | 'red' | 'amber' | 'slate';
} {
  const st = rawStatus.trim().toLowerCase();
  if (st === 'delivered') {
    return { label: 'Delivered', tone: 'emerald' };
  }
  if (st === 'partial_delivered' || st === 'partial_delivered_approval_pending') {
    return { label: 'Partial delivery', tone: 'blue' };
  }
  if (st === 'cancelled' || st === 'cancelled_approval_pending') {
    return { label: 'Cancelled', tone: 'red' };
  }
  if (st === 'delivered_approval_pending' || st === 'unknown_approval_pending') {
    return { label: 'Approval pending', tone: 'amber' };
  }
  if (st === 'in_review' || st === 'in_transit' || st === 'out_for_delivery') {
    return { label: 'In review', tone: 'blue' };
  }
  if (st === 'hold' || st === 'return_requested') {
    return { label: st === 'hold' ? 'On hold' : 'Return requested', tone: 'amber' };
  }
  if (st === 'pending') {
    return { label: 'Pending', tone: 'amber' };
  }
  return { label: rawStatus.replace(/_/g, ' ') || 'Unknown', tone: 'slate' };
}

export function filterCourierDispatches(
  dispatches: CourierDispatchRecord[],
  opts: {
    tab: CourierParcelFilterTab;
    searchField: CourierSearchField;
    query: string;
    dateFrom?: string;
    dateTo?: string;
    courierId?: string;
  }
): CourierDispatchRecord[] {
  const q = opts.query.trim().toLowerCase();
  const fromMs = opts.dateFrom ? Date.parse(`${opts.dateFrom}T00:00:00.000Z`) : null;
  const toMs = opts.dateTo ? Date.parse(`${opts.dateTo}T23:59:59.999Z`) : null;

  return dispatches.filter((d) => {
    if (opts.courierId && opts.courierId !== 'all' && d.courierId !== opts.courierId) {
      return false;
    }
    if (!matchesParcelFilterTab(d, opts.tab)) {
      return false;
    }
    if (fromMs !== null && !Number.isNaN(fromMs)) {
      const created = Date.parse(d.createdAt);
      if (!Number.isNaN(created) && created < fromMs) return false;
    }
    if (toMs !== null && !Number.isNaN(toMs)) {
      const created = Date.parse(d.createdAt);
      if (!Number.isNaN(created) && created > toMs) return false;
    }
    if (!q) return true;

    if (opts.searchField === 'consignment_id') {
      return (
        d.consignmentId.toLowerCase().includes(q) ||
        d.trackingCode.toLowerCase().includes(q)
      );
    }
    if (opts.searchField === 'invoice') {
      return (
        d.orderNumber.toLowerCase().includes(q) ||
        d.subOrderNumber.toLowerCase().includes(q)
      );
    }
    if (opts.searchField === 'tracking_code') {
      return d.trackingCode.toLowerCase().includes(q);
    }
    if (opts.searchField === 'phone') {
      return (
        d.recipientPhone.toLowerCase().includes(q) ||
        (d.alternativePhone ?? '').toLowerCase().includes(q) ||
        d.recipientName.toLowerCase().includes(q)
      );
    }
    return true;
  });
}

export interface CourierDashboardMetrics {
  totalParcels: number;
  deliveredCount: number;
  partlyDeliveredCount: number;
  pendingCount: number;
  inReviewCount: number;
  approvalPendingCount: number;
  cancelledCount: number;
  exceptionalCount: number;
  pickNDropCount: number;
  totalCodBdt: number;
  totalDeliveryChargeBdt: number;
  clearedCodBdt: number;
  unsettledCodBdt: number;
  deliverySuccessRatePct: number;
  openReturnRequestsCount: number;
  activeCouriersCount: number;
}

export function computeCourierDashboardMetrics(
  dispatches: CourierDispatchRecord[],
  returnRequests: CourierReturnRequestRecord[],
  couriers: CourierPublicView[]
): CourierDashboardMetrics {
  let deliveredCount = 0;
  let partlyDeliveredCount = 0;
  let pendingCount = 0;
  let inReviewCount = 0;
  let approvalPendingCount = 0;
  let cancelledCount = 0;
  let exceptionalCount = 0;
  let pickNDropCount = 0;
  let totalCodBdt = 0;
  let totalDeliveryChargeBdt = 0;
  let clearedCodBdt = 0;
  let unsettledCodBdt = 0;

  for (const d of dispatches) {
    if (matchesParcelFilterTab(d, 'delivered')) deliveredCount += 1;
    if (matchesParcelFilterTab(d, 'partly_delivered')) partlyDeliveredCount += 1;
    if (matchesParcelFilterTab(d, 'pending')) pendingCount += 1;
    if (matchesParcelFilterTab(d, 'in_review')) inReviewCount += 1;
    if (matchesParcelFilterTab(d, 'approval_pending')) approvalPendingCount += 1;
    if (matchesParcelFilterTab(d, 'cancelled')) cancelledCount += 1;
    if (matchesParcelFilterTab(d, 'exceptional')) exceptionalCount += 1;
    if (matchesParcelFilterTab(d, 'pick_n_drop')) pickNDropCount += 1;

    const cod = Number(d.codAmountBdt || 0);
    const charge =
      typeof d.deliveryChargeBdt === 'number'
        ? d.deliveryChargeBdt
        : estimateBdCourierDeliveryChargeBdt(d.recipientAddress, cod, d.deliveryType ?? 0);

    totalCodBdt += cod;
    totalDeliveryChargeBdt += charge;

    const st = d.status.toLowerCase();
    if (d.settlementStatus === 'cleared' || st === 'delivered') {
      clearedCodBdt += cod;
    } else if (st !== 'cancelled') {
      unsettledCodBdt += cod;
    }
  }

  const finalized = deliveredCount + partlyDeliveredCount + cancelledCount;
  const deliverySuccessRatePct =
    finalized > 0 ? Math.round(((deliveredCount + partlyDeliveredCount) / finalized) * 100) : 0;

  return {
    totalParcels: dispatches.length,
    deliveredCount,
    partlyDeliveredCount,
    pendingCount,
    inReviewCount,
    approvalPendingCount,
    cancelledCount,
    exceptionalCount,
    pickNDropCount,
    totalCodBdt,
    totalDeliveryChargeBdt,
    clearedCodBdt,
    unsettledCodBdt,
    deliverySuccessRatePct,
    openReturnRequestsCount: returnRequests.filter(
      (r) => r.status === 'pending' || r.status === 'processing'
    ).length,
    activeCouriersCount: couriers.filter((c) => c.enabled).length,
  };
}

export function computeLocalPaymentReconciliation(
  dispatches: CourierDispatchRecord[]
): CourierPaymentRecord[] {
  const byMonthAndCourier = new Map<string, CourierDispatchRecord[]>();

  for (const d of dispatches) {
    const st = d.status.toLowerCase();
    if (st !== 'delivered' && st !== 'partial_delivered' && d.settlementStatus !== 'cleared') {
      continue;
    }
    const dayKey = d.createdAt.slice(0, 10);
    const groupKey = `${d.courierId}::${dayKey}`;
    const list = byMonthAndCourier.get(groupKey) ?? [];
    list.push(d);
    byMonthAndCourier.set(groupKey, list);
  }

  const rows: CourierPaymentRecord[] = [];
  let idx = 1;
  for (const [key, list] of byMonthAndCourier.entries()) {
    const first = list[0];
    const codCollectedTotalBdt = list.reduce((s, d) => s + d.codAmountBdt, 0);
    const deliveryChargeTotalBdt = list.reduce(
      (s, d) =>
        s +
        (typeof d.deliveryChargeBdt === 'number'
          ? d.deliveryChargeBdt
          : estimateBdCourierDeliveryChargeBdt(d.recipientAddress, d.codAmountBdt, d.deliveryType ?? 0)),
      0
    );
    const allCleared = list.every((d) => d.settlementStatus === 'cleared');
    rows.push({
      id: `pay-local-${idx}`,
      courierId: first.courierId,
      courierName: first.courierName,
      paymentRef: `STL-${key.slice(-10).replace(/-/g, '')}-${String(idx).padStart(2, '0')}`,
      amountBdt: Math.max(0, codCollectedTotalBdt - deliveryChargeTotalBdt),
      codCollectedTotalBdt,
      deliveryChargeTotalBdt,
      parcelCount: list.length,
      method: 'Bank / bKash Merchant Settlement',
      status: allCleared ? 'paid' : 'processing',
      paidAt: allCleared ? first.updatedAt : null,
      createdAt: first.createdAt,
    });
    idx += 1;
  }

  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function buildDefaultBangladeshPoliceStations(): CourierPoliceStationRecord[] {
  return [
    { id: 'ps-dhk-mirpur', district: 'Dhaka', division: 'Dhaka', thana: 'Mirpur Model', hubCode: 'DHK-MIR', homeDelivery: true, codAvailable: true },
    { id: 'ps-dhk-dhanmondi', district: 'Dhaka', division: 'Dhaka', thana: 'Dhanmondi', hubCode: 'DHK-DHN', homeDelivery: true, codAvailable: true },
    { id: 'ps-dhk-uttara', district: 'Dhaka', division: 'Dhaka', thana: 'Uttara West', hubCode: 'DHK-UTT', homeDelivery: true, codAvailable: true },
    { id: 'ps-dhk-gulshan', district: 'Dhaka', division: 'Dhaka', thana: 'Gulshan', hubCode: 'DHK-GUL', homeDelivery: true, codAvailable: true },
    { id: 'ps-dhk-motijheel', district: 'Dhaka', division: 'Dhaka', thana: 'Motijheel', hubCode: 'DHK-MTJ', homeDelivery: true, codAvailable: true },
    { id: 'ps-dhk-savar', district: 'Dhaka', division: 'Dhaka', thana: 'Savar', hubCode: 'DHK-SAV', homeDelivery: true, codAvailable: true },
    { id: 'ps-cum-nangalkot', district: 'Cumilla', division: 'Chattogram', thana: 'Nangalkot', hubCode: 'CUM-NAN', homeDelivery: true, codAvailable: true },
    { id: 'ps-cum-burichang', district: 'Cumilla', division: 'Chattogram', thana: 'Burichang', hubCode: 'CUM-BUR', homeDelivery: true, codAvailable: true },
    { id: 'ps-cum-kotwali', district: 'Cumilla', division: 'Chattogram', thana: 'Cumilla Kotwali', hubCode: 'CUM-KOT', homeDelivery: true, codAvailable: true },
    { id: 'ps-ctg-panchlaish', district: 'Chattogram', division: 'Chattogram', thana: 'Panchlaish', hubCode: 'CTG-PAN', homeDelivery: true, codAvailable: true },
    { id: 'ps-ctg-kotwali', district: 'Chattogram', division: 'Chattogram', thana: 'Chattogram Kotwali', hubCode: 'CTG-KOT', homeDelivery: true, codAvailable: true },
    { id: 'ps-ctg-bandarban', district: 'Bandarban', division: 'Chattogram', thana: 'Bandarban Sadar', hubCode: 'BND-SDR', homeDelivery: true, codAvailable: true },
    { id: 'ps-ctg-lakshmipur', district: 'Lakshmipur', division: 'Chattogram', thana: 'Lakshmipur Sadar', hubCode: 'LKM-SDR', homeDelivery: true, codAvailable: true },
    { id: 'ps-syl-kotwali', district: 'Sylhet', division: 'Sylhet', thana: 'Sylhet Kotwali', hubCode: 'SYL-KOT', homeDelivery: true, codAvailable: true },
    { id: 'ps-syl-sreemangal', district: 'Moulvibazar', division: 'Sylhet', thana: 'Sreemangal', hubCode: 'MLB-SRM', homeDelivery: true, codAvailable: true },
    { id: 'ps-raj-boalia', district: 'Rajshahi', division: 'Rajshahi', thana: 'Boalia', hubCode: 'RAJ-BOA', homeDelivery: true, codAvailable: true },
    { id: 'ps-raj-natore', district: 'Natore', division: 'Rajshahi', thana: 'Natore Sadar', hubCode: 'NAT-SDR', homeDelivery: true, codAvailable: true },
    { id: 'ps-raj-bogura', district: 'Bogura', division: 'Rajshahi', thana: 'Bogura Sadar', hubCode: 'BOG-SDR', homeDelivery: true, codAvailable: true },
    { id: 'ps-khl-sonadanga', district: 'Khulna', division: 'Khulna', thana: 'Sonadanga', hubCode: 'KHL-SON', homeDelivery: true, codAvailable: true },
    { id: 'ps-khl-satkhira', district: 'Satkhira', division: 'Khulna', thana: 'Satkhira Sadar', hubCode: 'SAT-SDR', homeDelivery: true, codAvailable: true },
    { id: 'ps-dhk-faridpur', district: 'Faridpur', division: 'Dhaka', thana: 'Faridpur Kotwali', hubCode: 'FAR-KOT', homeDelivery: true, codAvailable: true },
    { id: 'ps-dhk-madaripur', district: 'Madaripur', division: 'Dhaka', thana: 'Madaripur Sadar', hubCode: 'MAD-SDR', homeDelivery: true, codAvailable: true },
    { id: 'ps-rng-kotwali', district: 'Rangpur', division: 'Rangpur', thana: 'Rangpur Kotwali', hubCode: 'RNG-KOT', homeDelivery: true, codAvailable: true },
    { id: 'ps-bar-kotwali', district: 'Barishal', division: 'Barishal', thana: 'Barishal Kotwali', hubCode: 'BAR-KOT', homeDelivery: true, codAvailable: true },
    { id: 'ps-mym-kotwali', district: 'Mymensingh', division: 'Mymensingh', thana: 'Mymensingh Kotwali', hubCode: 'MYM-KOT', homeDelivery: true, codAvailable: true },
  ];
}
