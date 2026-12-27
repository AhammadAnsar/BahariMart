import type { BangladeshDivision, Language, PaymentMethod } from './commerce';
import type { OrderRecord, SubOrderRecord } from '../types/commerce';
import {
  formatBdFullAddress,
  mapBdGeoToDeliveryZone,
  validateBdAddress,
  type BdAddressErrorMap,
  type BdAddressSelection,
} from './bdAddress';
import { formatCurrencyBdt, localizeDigits, localizePaymentLabel } from './localeFormat';

export type CheckoutStep = 'shipping' | 'payment' | 'review';

export interface CheckoutFormInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  bdAddress: BdAddressSelection;
  division: BangladeshDivision;
}

export interface CheckoutValidationResult {
  valid: boolean;
  errors: Partial<Record<'firstName' | 'lastName' | 'email' | 'phone', string>> & {
    bdAddress?: BdAddressErrorMap;
  };
}

export function normalizeBdPhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    return `0${digits.slice(3)}`;
  }
  return digits;
}

export function isValidBdPhone(raw: string): boolean {
  const normalized = normalizeBdPhone(raw);
  return /^01[3-9]\d{8}$/.test(normalized);
}

export function isValidOptionalEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function composeCustomerName(firstName: string, lastName: string): string {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
}

export function composeFullDeliveryAddress(
  bdAddress: BdAddressSelection,
  lang: Language = 'bn'
): string {
  return formatBdFullAddress(bdAddress, lang);
}

export function resolveDeliveryZoneFromAddress(
  bdAddress: BdAddressSelection
): BangladeshDivision {
  return mapBdGeoToDeliveryZone(
    bdAddress.divisionName,
    bdAddress.districtName,
    bdAddress.upazilaKind
  );
}

export function validateShippingStep(
  input: CheckoutFormInput,
  options: { requiresShippingAddress: boolean; lang: Language }
): CheckoutValidationResult {
  const { requiresShippingAddress, lang } = options;
  const errors: CheckoutValidationResult['errors'] = {};

  if (input.firstName.trim().length < 2) {
    errors.firstName = lang === 'bn' ? 'প্রথম নাম লিখুন' : 'First name is required';
  }

  if (!isValidBdPhone(input.phone)) {
    errors.phone =
      lang === 'bn'
        ? 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (01XXXXXXXXX)'
        : 'Enter a valid 11-digit BD phone number (01XXXXXXXXX)';
  }

  if (!requiresShippingAddress) {
    if (!input.email.trim() || !isValidOptionalEmail(input.email)) {
      errors.email =
        lang === 'bn'
          ? 'ডিজিটাল ডেলিভারির জন্য সঠিক ইমেইল দিন'
          : 'A valid email is required for digital delivery';
    }
  } else {
    if (!isValidOptionalEmail(input.email)) {
      errors.email = lang === 'bn' ? 'সঠিক ইমেইল ঠিকানা দিন' : 'Enter a valid email address';
    }
    const addrCheck = validateBdAddress(input.bdAddress, lang);
    if (!addrCheck.valid) {
      errors.bdAddress = addrCheck.errors;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function resolveEffectivePaymentMethod(
  selected: PaymentMethod,
  codAllowed: boolean
): PaymentMethod {
  if (!codAllowed && selected === 'COD') {
    return 'BKASH';
  }
  return selected;
}

export function formatPaymentMethodLabel(method: PaymentMethod, lang: Language): string {
  switch (method) {
    case 'COD':
      return localizePaymentLabel('COD', lang);
    case 'BKASH':
      return localizePaymentLabel('BKASH', lang);
    case 'NAGAD':
      return localizePaymentLabel('NAGAD', lang);
    case 'SSLCOMMERZ':
      return lang === 'bn' ? 'কার্ড / এসএসএলকমার্জ' : 'Card / SSLCommerz';
  }
}

export interface OrderConfirmationSummary {
  orderId: string;
  paymentMethodLabel: string;
  dateTimeLabel: string;
  totalFormatted: string;
  totalBdt: number;
  hasDigitalDeliverables: boolean;
  isDigitalOnly: boolean;
}

export interface ConfirmationLineItem {
  key: string;
  title: string;
  variantLabel: string;
  quantity: number;
  lineTotalBdt: number;
}

export function extractConfirmationItems(
  subOrders: SubOrderRecord[] | undefined,
  lang: Language
): ConfirmationLineItem[] {
  if (!subOrders || subOrders.length === 0) return [];
  const items: ConfirmationLineItem[] = [];
  for (const sub of subOrders) {
    for (const item of sub.items || []) {
      const title =
        lang === 'bn'
          ? item.titleBn || item.titleEn
          : item.titleEn || item.titleBn;
      const variantLabel =
        lang === 'bn'
          ? item.variantLabelBn || item.variantLabelEn || ''
          : item.variantLabelEn || item.variantLabelBn || '';
      items.push({
        key: `${sub.id}-${item.productId}-${item.variantId}`,
        title,
        variantLabel,
        quantity: item.quantity,
        lineTotalBdt: item.lineTotalBdt,
      });
    }
  }
  return items;
}

export function buildConfirmationWhatsappHref(
  orderNumber: string,
  totalFormatted: string,
  storeName: string,
  rawPhone: string | undefined,
  lang: Language
): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/[^\d]/g, '');
  if (digits.length < 10) return null;
  const waDigits = digits.startsWith('880')
    ? digits
    : digits.startsWith('0')
      ? `88${digits}`
      : digits;
  const message =
    lang === 'bn'
      ? `আসসালামু আলাইকুম ${storeName}, আমার অর্ডার নম্বর ${orderNumber} (মোট ${totalFormatted}) সম্পর্কে কথা বলতে চাই।`
      : `Hello ${storeName}, I have a question regarding my order ${orderNumber} (Total ${totalFormatted}).`;
  return `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`;
}

export function buildOrderConfirmationSummary(
  order: OrderRecord,
  lang: Language
): OrderConfirmationSummary {
  const ts = Date.parse(order.createdAt);
  const dateObj = Number.isFinite(ts) ? new Date(ts) : new Date();
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const yy = String(dateObj.getFullYear()).slice(-2);
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const min = String(dateObj.getMinutes()).padStart(2, '0');

  return {
    orderId: order.orderNumber,
    paymentMethodLabel: formatPaymentMethodLabel(order.paymentMethod, lang),
    dateTimeLabel: localizeDigits(`${dd}/${mm}/${yy} ${hh}:${min}`, lang),
    totalFormatted: formatCurrencyBdt(order.totalPayableBdt, lang),
    totalBdt: order.totalPayableBdt,
    hasDigitalDeliverables: Boolean(order.digitalDeliverables && order.digitalDeliverables.length > 0),
    isDigitalOnly: order.cartComposition === 'DIGITAL_ONLY',
  };
}
