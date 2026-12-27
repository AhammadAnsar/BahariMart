import { normalizeBdPhone } from './checkoutFlow';
import type { OrderRecord, SubOrderRecord } from '../types/commerce';
import type { CourierDispatchRecord } from './courierIntegrations';

export type RiskDecision =
  | 'allow'
  | 'confirm_call'
  | 'otp'
  | 'advance_delivery'
  | 'manual_review';

export interface FraudRuleConfig {
  enabled: boolean;
  newCustomerScore: number;
  ownPoorScore: number;
  ownWeakScore: number;
  ownGoodBonus: number;
  courierPoorScore: number;
  courierWeakScore: number;
  courierGoodBonus: number;
  velocityPhoneOrders24h: number;
  velocityScore: number;
  highValueAmountBdt: number;
  highValueScore: number;
  noCodBelowPct: number;
  noCodAction: 'advance_delivery' | 'partial_payment' | 'full_payment';
  partialPaymentPercent: number;
}

export const DEFAULT_FRAUD_RULES: FraudRuleConfig = {
  enabled: true,
  newCustomerScore: 10,
  ownPoorScore: 40,
  ownWeakScore: 25,
  ownGoodBonus: 20,
  courierPoorScore: 35,
  courierWeakScore: 20,
  courierGoodBonus: 15,
  velocityPhoneOrders24h: 3,
  velocityScore: 25,
  highValueAmountBdt: 5000,
  highValueScore: 10,
  noCodBelowPct: 0,
  noCodAction: 'advance_delivery',
  partialPaymentPercent: 20,
};

export interface FraudBlocklistEntry {
  id: string;
  phone: string;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface FraudTrustedPhone {
  id: string;
  phone: string;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface IncompleteCheckoutItem {
  productId: string;
  variantId: string;
  titleEn: string;
  titleBn: string;
  variantLabel: string;
  quantity: number;
  unitPriceBdt: number;
  imageUrl?: string;
}

export interface IncompleteCheckoutRecord {
  id: string;
  phone: string;
  customerName: string;
  email?: string;
  division?: string;
  district?: string;
  thana?: string;
  address?: string;
  items: IncompleteCheckoutItem[];
  subtotalBdt: number;
  status: 'STARTED' | 'CONTACTED' | 'CONVERTED' | 'DISMISSED';
  note?: string;
  convertedOrderNumber?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BundleOfferRecord {
  id: string;
  titleEn: string;
  titleBn: string;
  badgeText: string;
  productIds: string[];
  minQty: number;
  discountType: 'PERCENT' | 'FLAT';
  discountValue: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CourierHistoryStat {
  courier: string;
  total: number;
  delivered: number;
  cancelled: number;
  successRatePct: number | null;
}

export interface PhoneRiskReport {
  phone: string;
  score: number;
  decision: RiskDecision;
  codAllowed: boolean;
  isBlocked: boolean;
  blockReason: string | null;
  isTrusted: boolean;
  trustNote: string | null;
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrReturnedOrders: number;
  inTransitOrders: number;
  recentOrders24h: number;
  deliverySuccessRatePct: number | null;
  courierBreakdown: CourierHistoryStat[];
  reasons: string[];
  checkedAt: string;
}

export function normalizeFraudRules(input?: Partial<FraudRuleConfig> | null): FraudRuleConfig {
  const base = { ...DEFAULT_FRAUD_RULES };
  if (!input || typeof input !== 'object') return base;
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : base.enabled,
    newCustomerScore: clampInt(input.newCustomerScore, 0, 50, base.newCustomerScore),
    ownPoorScore: clampInt(input.ownPoorScore, 0, 80, base.ownPoorScore),
    ownWeakScore: clampInt(input.ownWeakScore, 0, 60, base.ownWeakScore),
    ownGoodBonus: clampInt(input.ownGoodBonus, 0, 50, base.ownGoodBonus),
    courierPoorScore: clampInt(input.courierPoorScore, 0, 80, base.courierPoorScore),
    courierWeakScore: clampInt(input.courierWeakScore, 0, 60, base.courierWeakScore),
    courierGoodBonus: clampInt(input.courierGoodBonus, 0, 50, base.courierGoodBonus),
    velocityPhoneOrders24h: clampInt(
      input.velocityPhoneOrders24h,
      1,
      20,
      base.velocityPhoneOrders24h
    ),
    velocityScore: clampInt(input.velocityScore, 0, 60, base.velocityScore),
    highValueAmountBdt: clampInt(input.highValueAmountBdt, 500, 500000, base.highValueAmountBdt),
    highValueScore: clampInt(input.highValueScore, 0, 40, base.highValueScore),
    noCodBelowPct: clampInt(input.noCodBelowPct, 0, 95, base.noCodBelowPct),
    noCodAction:
      input.noCodAction === 'partial_payment' || input.noCodAction === 'full_payment'
        ? input.noCodAction
        : 'advance_delivery',
    partialPaymentPercent: clampInt(input.partialPaymentPercent, 5, 100, base.partialPaymentPercent),
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function parsePhoneBatchInput(raw: string): string[] {
  const tokens = raw
    .split(/[\n,;\s]+/)
    .map((part) => normalizeBdPhone(part))
    .filter((p) => /^01[3-9]\d{8}$/.test(p));
  return Array.from(new Set(tokens)).slice(0, 25);
}

export function evaluatePhoneRisk(params: {
  phone: string;
  subtotalBdt?: number;
  orders: OrderRecord[];
  subOrders: SubOrderRecord[];
  courierDispatches: CourierDispatchRecord[];
  blocklist: FraudBlocklistEntry[];
  trustedPhones: FraudTrustedPhone[];
  rules?: Partial<FraudRuleConfig>;
  nowMs?: number;
}): PhoneRiskReport {
  const normalizedPhone = normalizeBdPhone(params.phone);
  const rules = normalizeFraudRules(params.rules);
  const nowMs = params.nowMs ?? Date.now();
  const checkedAt = new Date(nowMs).toISOString();

  const blockEntry =
    params.blocklist.find((b) => normalizeBdPhone(b.phone) === normalizedPhone) ?? null;
  const trustEntry =
    params.trustedPhones.find((t) => normalizeBdPhone(t.phone) === normalizedPhone) ?? null;

  const phoneOrders = params.orders.filter((o) => normalizeBdPhone(o.phone) === normalizedPhone);
  const orderIds = new Set(phoneOrders.map((o) => o.id));
  const phoneSubOrders = params.subOrders.filter((s) => orderIds.has(s.orderId));

  let deliveredOrders = 0;
  let cancelledOrReturnedOrders = 0;
  let inTransitOrders = 0;
  let recentOrders24h = 0;

  for (const ord of phoneOrders) {
    const createdMs = Date.parse(ord.createdAt);
    if (Number.isFinite(createdMs) && nowMs - createdMs <= 24 * 60 * 60 * 1000) {
      recentOrders24h += 1;
    }
    const subs = phoneSubOrders.filter((s) => s.orderId === ord.id);
    const statuses = subs.map((s) => s.status);
    if (statuses.some((st) => st === 'DELIVERED')) {
      deliveredOrders += 1;
    } else if (statuses.some((st) => st === 'CANCELLED' || st === 'REFUNDED')) {
      cancelledOrReturnedOrders += 1;
    } else if (statuses.length > 0) {
      inTransitOrders += 1;
    }
  }

  const completedCount = deliveredOrders + cancelledOrReturnedOrders;
  const ownSuccessRatePct =
    completedCount > 0 ? Math.round((deliveredOrders / completedCount) * 100) : null;

  // Courier dispatch breakdown across Steadfast / Pathao / RedX / Carrybee
  const courierMap = new Map<string, { total: number; delivered: number; cancelled: number }>();
  const phoneDispatches = params.courierDispatches.filter(
    (d) =>
      normalizeBdPhone(d.recipientPhone) === normalizedPhone ||
      (d.orderId && orderIds.has(d.orderId))
  );
  for (const dispatch of phoneDispatches) {
    const label = dispatch.courierName || dispatch.courierSlug.toUpperCase();
    const cur = courierMap.get(label) ?? { total: 0, delivered: 0, cancelled: 0 };
    cur.total += 1;
    const st = String(dispatch.status || '').toUpperCase();
    if (st === 'DELIVERED' || st === 'PARTIAL_DELIVERED') {
      cur.delivered += 1;
    } else if (st === 'CANCELLED' || st === 'RETURNED' || st === 'FAILED') {
      cur.cancelled += 1;
    }
    courierMap.set(label, cur);
  }

  const courierBreakdown: CourierHistoryStat[] = Array.from(courierMap.entries()).map(
    ([courier, stats]) => {
      const finished = stats.delivered + stats.cancelled;
      return {
        courier,
        total: stats.total,
        delivered: stats.delivered,
        cancelled: stats.cancelled,
        successRatePct: finished > 0 ? Math.round((stats.delivered / finished) * 100) : null,
      };
    }
  );

  const courierDeliveredTotal = courierBreakdown.reduce((s, c) => s + c.delivered, 0);
  const courierCancelledTotal = courierBreakdown.reduce((s, c) => s + c.cancelled, 0);
  const courierFinishedTotal = courierDeliveredTotal + courierCancelledTotal;
  const courierSuccessRatePct =
    courierFinishedTotal > 0
      ? Math.round((courierDeliveredTotal / courierFinishedTotal) * 100)
      : null;

  // Combined delivery success percentage (prefers real completed count across own + courier)
  const combinedDelivered = Math.max(deliveredOrders, courierDeliveredTotal);
  const combinedCancelled = Math.max(cancelledOrReturnedOrders, courierCancelledTotal);
  const combinedFinished = combinedDelivered + combinedCancelled;
  const deliverySuccessRatePct =
    combinedFinished > 0 ? Math.round((combinedDelivered / combinedFinished) * 100) : null;

  if (!rules.enabled) {
    return {
      phone: normalizedPhone,
      score: 0,
      decision: 'allow',
      codAllowed: true,
      isBlocked: Boolean(blockEntry),
      blockReason: blockEntry?.reason ?? null,
      isTrusted: Boolean(trustEntry),
      trustNote: trustEntry?.note ?? null,
      totalOrders: phoneOrders.length,
      deliveredOrders,
      cancelledOrReturnedOrders,
      inTransitOrders,
      recentOrders24h,
      deliverySuccessRatePct,
      courierBreakdown,
      reasons: ['Fraud risk engine is disabled in settings.'],
      checkedAt,
    };
  }

  // Trusted phone always overrides risk score (HelloSquare pattern)
  if (trustEntry && !blockEntry) {
    return {
      phone: normalizedPhone,
      score: 0,
      decision: 'allow',
      codAllowed: true,
      isBlocked: false,
      blockReason: null,
      isTrusted: true,
      trustNote: trustEntry.note || 'Marked trusted by staff',
      totalOrders: phoneOrders.length,
      deliveredOrders,
      cancelledOrReturnedOrders,
      inTransitOrders,
      recentOrders24h,
      deliverySuccessRatePct,
      courierBreakdown,
      reasons: [`Trusted phone: ${trustEntry.note || 'Approved by staff'}`],
      checkedAt,
    };
  }

  // Blocklist entry forces manual review & disables COD
  if (blockEntry) {
    return {
      phone: normalizedPhone,
      score: 95,
      decision: 'manual_review',
      codAllowed: false,
      isBlocked: true,
      blockReason: blockEntry.reason || 'Phone is on fraud blocklist',
      isTrusted: false,
      trustNote: null,
      totalOrders: phoneOrders.length,
      deliveredOrders,
      cancelledOrReturnedOrders,
      inTransitOrders,
      recentOrders24h,
      deliverySuccessRatePct,
      courierBreakdown,
      reasons: [`+95: Blocklisted (${blockEntry.reason || 'Staff fraud flag'})`],
      checkedAt,
    };
  }

  let score = 0;
  const reasons: string[] = [];
  const addSignal = (pts: number, label: string) => {
    score += pts;
    reasons.push(`${pts >= 0 ? '+' : ''}${pts}: ${label}`);
  };

  if (phoneOrders.length === 0) {
    addSignal(rules.newCustomerScore, 'First-time phone number (no previous orders)');
  } else if (ownSuccessRatePct !== null) {
    if (ownSuccessRatePct < 50) {
      addSignal(rules.ownPoorScore, `Poor store delivery rate (${ownSuccessRatePct}%)`);
    } else if (ownSuccessRatePct < 70) {
      addSignal(rules.ownWeakScore, `Weak store delivery rate (${ownSuccessRatePct}%)`);
    } else if (ownSuccessRatePct >= 90 && deliveredOrders >= 2) {
      addSignal(-rules.ownGoodBonus, `Reliable repeat customer (${ownSuccessRatePct}% delivered)`);
    }
  }

  if (courierSuccessRatePct !== null) {
    if (courierSuccessRatePct < 50) {
      addSignal(rules.courierPoorScore, `Poor courier delivery rate (${courierSuccessRatePct}%)`);
    } else if (courierSuccessRatePct < 70) {
      addSignal(rules.courierWeakScore, `Weak courier delivery rate (${courierSuccessRatePct}%)`);
    } else if (courierSuccessRatePct >= 90 && courierDeliveredTotal >= 2) {
      addSignal(-rules.courierGoodBonus, `Strong courier history (${courierSuccessRatePct}%)`);
    }
  }

  if (recentOrders24h >= rules.velocityPhoneOrders24h) {
    addSignal(
      rules.velocityScore,
      `High order velocity (${recentOrders24h} orders from this phone in 24h)`
    );
  }

  const subtotal = Math.max(0, Math.round(params.subtotalBdt ?? 0));
  if (subtotal >= rules.highValueAmountBdt) {
    addSignal(rules.highValueScore, `High-value order (৳${subtotal.toLocaleString('en-US')})`);
  }

  const clampedScore = Math.max(0, Math.min(100, score));

  let decision: RiskDecision = 'allow';
  if (clampedScore >= 80) decision = 'manual_review';
  else if (clampedScore >= 60) decision = 'advance_delivery';
  else if (clampedScore >= 45) decision = 'otp';
  else if (clampedScore >= 30) decision = 'confirm_call';

  let codAllowed = decision !== 'advance_delivery' && decision !== 'manual_review';

  if (
    rules.noCodBelowPct > 0 &&
    deliverySuccessRatePct !== null &&
    deliverySuccessRatePct < rules.noCodBelowPct
  ) {
    codAllowed = false;
    if (decision === 'allow' || decision === 'confirm_call' || decision === 'otp') {
      decision = 'advance_delivery';
    }
    reasons.push(
      `No-COD policy triggered (${deliverySuccessRatePct}% < ${rules.noCodBelowPct}% minimum)`
    );
  }

  if (reasons.length === 0) {
    reasons.push('Clean order history with no risk flags.');
  }

  return {
    phone: normalizedPhone,
    score: clampedScore,
    decision,
    codAllowed,
    isBlocked: false,
    blockReason: null,
    isTrusted: false,
    trustNote: null,
    totalOrders: phoneOrders.length,
    deliveredOrders,
    cancelledOrReturnedOrders,
    inTransitOrders,
    recentOrders24h,
    deliverySuccessRatePct,
    courierBreakdown,
    reasons,
    checkedAt,
  };
}

export function upsertIncompleteCheckout(
  list: IncompleteCheckoutRecord[],
  payload: {
    phone: string;
    customerName?: string;
    email?: string;
    division?: string;
    district?: string;
    thana?: string;
    address?: string;
    items: IncompleteCheckoutItem[];
    subtotalBdt: number;
  },
  nowIso: string = new Date().toISOString()
): { list: IncompleteCheckoutRecord[]; record: IncompleteCheckoutRecord | null } {
  const normalizedPhone = normalizeBdPhone(payload.phone);
  if (!/^01[3-9]\d{8}$/.test(normalizedPhone) || payload.items.length === 0) {
    return { list, record: null };
  }

  const nowMs = Date.parse(nowIso);
  const existingIdx = list.findIndex((entry) => {
    if (entry.status !== 'STARTED') return false;
    if (normalizeBdPhone(entry.phone) !== normalizedPhone) return false;
    const updatedMs = Date.parse(entry.updatedAt);
    return Number.isFinite(updatedMs) && nowMs - updatedMs <= 24 * 60 * 60 * 1000;
  });

  if (existingIdx >= 0) {
    const prev = list[existingIdx];
    const updated: IncompleteCheckoutRecord = {
      ...prev,
      customerName: payload.customerName?.trim() || prev.customerName,
      email: payload.email?.trim() || prev.email,
      division: payload.division?.trim() || prev.division,
      district: payload.district?.trim() || prev.district,
      thana: payload.thana?.trim() || prev.thana,
      address: payload.address?.trim() || prev.address,
      items: payload.items,
      subtotalBdt: Math.max(0, Math.round(payload.subtotalBdt)),
      updatedAt: nowIso,
    };
    const next = [...list];
    next[existingIdx] = updated;
    return { list: next, record: updated };
  }

  const created: IncompleteCheckoutRecord = {
    id: `inc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    phone: normalizedPhone,
    customerName: payload.customerName?.trim() || '',
    email: payload.email?.trim() || undefined,
    division: payload.division?.trim() || undefined,
    district: payload.district?.trim() || undefined,
    thana: payload.thana?.trim() || undefined,
    address: payload.address?.trim() || undefined,
    items: payload.items,
    subtotalBdt: Math.max(0, Math.round(payload.subtotalBdt)),
    status: 'STARTED',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    list: [created, ...list].slice(0, 250),
    record: created,
  };
}

export function markIncompleteCheckoutsConverted(
  list: IncompleteCheckoutRecord[],
  phone: string,
  orderNumber: string,
  nowIso: string = new Date().toISOString()
): IncompleteCheckoutRecord[] {
  const normalizedPhone = normalizeBdPhone(phone);
  if (!normalizedPhone) return list;
  let changed = false;
  const next = list.map((item) => {
    if (
      (item.status === 'STARTED' || item.status === 'CONTACTED') &&
      normalizeBdPhone(item.phone) === normalizedPhone
    ) {
      changed = true;
      return {
        ...item,
        status: 'CONVERTED' as const,
        convertedOrderNumber: orderNumber,
        updatedAt: nowIso,
      };
    }
    return item;
  });
  return changed ? next : list;
}
