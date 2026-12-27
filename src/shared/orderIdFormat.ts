/**
 * Pure vendor-scoped Order ID & Customer ID helpers for BahariMart.
 *
 * Format: BM<VC>-YYMM001
 * - BM   : Site short code (BahariMart)
 * - <VC> : 2-letter Vendor short code (e.g. "Dhaka Naturals" -> "DN", "Nangalkot Electronics" -> "NE")
 * - YY   : 2-digit year
 * - MM   : 2-digit month (01-12)
 * - 001  : Vendor's sequential order counter within that year-month (zero-padded to at least 3 digits; grows naturally to 0001/1000+)
 */

export function deriveVendorShortCode(vendorName: string | null | undefined): string {
  const cleaned = (vendorName ?? '')
    .replace(/[^A-Za-z0-9\s]+/g, ' ')
    .trim();

  if (!cleaned) return 'BM';

  const words = cleaned
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, ''))
    .filter((w) => w.length > 0);

  if (words.length >= 2) {
    const first = words[0].charAt(0).toUpperCase();
    const second = words[1].charAt(0).toUpperCase();
    return `${first}${second}`;
  }

  const single = words[0] ?? '';
  if (single.length >= 2) {
    return single.slice(0, 2).toUpperCase();
  }
  if (single.length === 1) {
    return `${single.toUpperCase()}X`;
  }
  return 'BM';
}

export interface GenerateOrderNumberInput {
  siteCode?: string;
  vendorName: string;
  date?: Date;
  existingOrderNumbers: string[];
  padDigits?: number;
}

export function generateVendorOrderNumber({
  siteCode = 'BM',
  vendorName,
  date = new Date(),
  existingOrderNumbers,
  padDigits = 3,
}: GenerateOrderNumberInput): string {
  const cleanSite = (siteCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'BM').slice(0, 3);
  const vendorCode = deriveVendorShortCode(vendorName);
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const prefix = `${cleanSite}${vendorCode}-${yy}${mm}`;

  let maxSeq = 0;
  for (const existing of existingOrderNumbers) {
    const upper = (existing || '').trim().toUpperCase();
    if (!upper.startsWith(prefix)) continue;
    const tail = upper.slice(prefix.length);
    if (/^\d+$/.test(tail)) {
      const parsed = Number.parseInt(tail, 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  const nextSeq = maxSeq + 1;
  const seqStr = String(nextSeq).padStart(Math.max(3, padDigits), '0');
  return `${prefix}${seqStr}`;
}

export type OrderPaymentCategory = 'COD' | 'Digital Pay' | 'Partial Pay';

export function deriveOrderPaymentCategory(order: {
  paymentMethod: string;
  paymentStatus: string;
  paidAmountBdt?: number;
  totalPayableBdt: number;
}): OrderPaymentCategory {
  const paid = typeof order.paidAmountBdt === 'number' ? order.paidAmountBdt : undefined;
  if (
    order.paymentStatus === 'PARTIAL_PAID' ||
    (paid !== undefined && paid > 0 && paid < order.totalPayableBdt && order.paymentStatus !== 'REFUNDED')
  ) {
    return 'Partial Pay';
  }
  if (order.paymentMethod === 'COD') {
    return 'COD';
  }
  return 'Digital Pay';
}

export function resolveOrderPaidAmountBdt(order: {
  paymentStatus: string;
  paidAmountBdt?: number;
  totalPayableBdt: number;
}): number {
  if (typeof order.paidAmountBdt === 'number' && Number.isFinite(order.paidAmountBdt)) {
    return Math.max(0, Math.min(order.totalPayableBdt, Math.round(order.paidAmountBdt)));
  }
  if (order.paymentStatus === 'PAID' || order.paymentStatus === 'PAID_SANDBOX') {
    return Math.max(0, Math.round(order.totalPayableBdt));
  }
  return 0;
}
