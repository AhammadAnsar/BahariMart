import type { OrderStatus } from './commerce';

/**
 * Authoritative order/sub-order state transition graph (B08).
 * Prevents illegal backward jumps (e.g. DELIVERED -> PENDING, REFUNDED -> SHIPPED)
 * across Admin, Seller, and Courier webhook paths.
 */
const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'PACKED', 'CANCELLED'],
  CONFIRMED: ['PACKED', 'SHIPPED', 'CANCELLED'],
  PACKED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'RETURN_REQUESTED', 'CANCELLED'],
  DELIVERED: ['RETURN_REQUESTED', 'REFUNDED'],
  RETURN_REQUESTED: ['REFUNDED', 'DELIVERED'],
  REFUNDED: [],
  CANCELLED: [],
};

export function isTerminalOrderStatus(status: OrderStatus): boolean {
  return status === 'REFUNDED' || status === 'CANCELLED';
}

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  const allowed = ORDER_STATUS_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

export function assertOrderStatusTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionOrderStatus(from, to)) {
    throw new Error(`Illegal order status transition from ${from} to ${to}`);
  }
}

/**
 * Monotonic progression ranking for courier webhook statuses (D06)
 * so stale/out-of-order courier callbacks never regress a delivered/cancelled parcel.
 */
const COURIER_STATUS_RANK: Record<string, number> = {
  pending: 10,
  in_review: 15,
  hold: 20,
  pickup_requested: 25,
  in_transit: 30,
  out_for_delivery: 40,
  partial_delivered: 70,
  delivered: 90,
  cancelled: 95,
  returned: 95,
};

export function normalizeCourierWebhookStatus(raw: string): string {
  return (raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export function canAdvanceCourierStatus(currentStatus: string, incomingStatus: string): boolean {
  const cur = normalizeCourierWebhookStatus(currentStatus);
  const next = normalizeCourierWebhookStatus(incomingStatus);
  if (!next) return false;
  if (cur === next) return true;
  if (cur === 'delivered' && next !== 'returned') return false;
  if (cur === 'cancelled' || cur === 'returned') return false;
  const curRank = COURIER_STATUS_RANK[cur] ?? 0;
  const nextRank = COURIER_STATUS_RANK[next] ?? 25;
  return nextRank >= curRank;
}
