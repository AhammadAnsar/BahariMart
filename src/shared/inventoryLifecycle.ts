import { isVariantUnlimitedStock, type OrderStatus, type ProductRecord } from './commerce';

export interface SubOrderStockItem {
  productId: string;
  variantId: string;
  quantity: number;
}

type InventoryBucket = 'RESERVED' | 'FULFILLED' | 'RELEASED';

function getBucket(status: OrderStatus): InventoryBucket {
  if (status === 'DELIVERED') return 'FULFILLED';
  if (status === 'CANCELLED' || status === 'REFUNDED') return 'RELEASED';
  return 'RESERVED';
}

/**
 * Idempotently reconciles physical variant `stock` and `reservedStock`
 * when a sub-order transitions from `previousStatus` to `nextStatus`.
 * Digital / unlimited-stock SKUs are skipped automatically.
 */
export function applySubOrderInventoryTransition(
  products: ProductRecord[],
  items: SubOrderStockItem[],
  previousStatus: OrderStatus,
  nextStatus: OrderStatus
): boolean {
  const prevBucket = getBucket(previousStatus);
  const nextBucket = getBucket(nextStatus);
  if (prevBucket === nextBucket) {
    return false;
  }

  let mutated = false;
  for (const line of items) {
    const qty = Math.max(0, Math.floor(Number(line.quantity) || 0));
    if (qty <= 0) continue;
    const product = products.find((p) => p.id === line.productId);
    const variant = product?.variants.find((v) => v.id === line.variantId);
    if (!product || !variant || isVariantUnlimitedStock(product, variant)) {
      continue;
    }

    if (prevBucket === 'RESERVED' && nextBucket === 'FULFILLED') {
      variant.stock = Math.max(0, variant.stock - qty);
      variant.reservedStock = Math.max(0, variant.reservedStock - qty);
      mutated = true;
    } else if (prevBucket === 'RESERVED' && nextBucket === 'RELEASED') {
      variant.reservedStock = Math.max(0, variant.reservedStock - qty);
      mutated = true;
    } else if (prevBucket === 'FULFILLED' && nextBucket === 'RELEASED') {
      variant.stock += qty;
      mutated = true;
    } else if (prevBucket === 'RELEASED' && nextBucket === 'RESERVED') {
      variant.reservedStock = Math.min(variant.stock, variant.reservedStock + qty);
      mutated = true;
    } else if (prevBucket === 'RELEASED' && nextBucket === 'FULFILLED') {
      variant.stock = Math.max(0, variant.stock - qty);
      mutated = true;
    } else if (prevBucket === 'FULFILLED' && nextBucket === 'RESERVED') {
      variant.stock += qty;
      variant.reservedStock = Math.min(variant.stock, variant.reservedStock + qty);
      mutated = true;
    }
  }

  return mutated;
}
