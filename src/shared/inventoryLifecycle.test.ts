import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductRecord } from './commerce';
import { applySubOrderInventoryTransition } from './inventoryLifecycle';

function makePhysicalProduct(stock = 10, reservedStock = 2): ProductRecord {
  return {
    id: 'prod-phys-1',
    slug: 'phys-1',
    productType: 'physical',
    sellerId: 'seller-1',
    sellerName: 'Test Seller',
    categorySlug: 'general',
    categoryEn: 'General',
    categoryBn: 'সাধারণ',
    titleEn: 'Clay Pot',
    titleBn: 'মাটির হাঁড়ি',
    subtitleEn: '',
    subtitleBn: '',
    descriptionEn: '',
    descriptionBn: '',
    originEn: 'Dhaka',
    originBn: 'ঢাকা',
    imageUrl: null,
    plateKind: 'default',
    keywords: [],
    featuredRank: 1,
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    variants: [
      {
        id: 'var-phys-1',
        sku: 'SKU-1',
        labelEn: 'Standard',
        labelBn: 'স্ট্যান্ডার্ড',
        priceBdt: 500,
        stock,
        reservedStock,
        weightGrams: 400,
        fulfillmentMode: 'physical',
      },
    ],
  };
}

function makeDigitalProduct(): ProductRecord {
  return {
    ...makePhysicalProduct(9999, 0),
    id: 'prod-dig-1',
    slug: 'dig-1',
    productType: 'digital',
    variants: [
      {
        id: 'var-dig-1',
        sku: 'DIG-1',
        labelEn: 'PDF Download',
        labelBn: 'পিডিএফ',
        priceBdt: 150,
        stock: 9999,
        reservedStock: 0,
        weightGrams: 0,
        fulfillmentMode: 'digital',
        unlimitedStock: true,
      },
    ],
  };
}

test('RESERVED -> DELIVERED deducts stock and reservedStock idempotently', () => {
  const products = [makePhysicalProduct(10, 3)];
  const items = [{ productId: 'prod-phys-1', variantId: 'var-phys-1', quantity: 3 }];

  const first = applySubOrderInventoryTransition(products, items, 'SHIPPED', 'DELIVERED');
  assert.equal(first, true);
  assert.equal(products[0].variants[0].stock, 7);
  assert.equal(products[0].variants[0].reservedStock, 0);

  // Calling DELIVERED -> DELIVERED must be a no-op (no double deduction)
  const second = applySubOrderInventoryTransition(products, items, 'DELIVERED', 'DELIVERED');
  assert.equal(second, false);
  assert.equal(products[0].variants[0].stock, 7);
  assert.equal(products[0].variants[0].reservedStock, 0);
});

test('RESERVED -> CANCELLED releases reservedStock without altering total stock', () => {
  const products = [makePhysicalProduct(10, 4)];
  const items = [{ productId: 'prod-phys-1', variantId: 'var-phys-1', quantity: 4 }];

  const changed = applySubOrderInventoryTransition(products, items, 'PENDING', 'CANCELLED');
  assert.equal(changed, true);
  assert.equal(products[0].variants[0].stock, 10);
  assert.equal(products[0].variants[0].reservedStock, 0);
});

test('DELIVERED -> REFUNDED restores physical units to stock', () => {
  const products = [makePhysicalProduct(7, 0)];
  const items = [{ productId: 'prod-phys-1', variantId: 'var-phys-1', quantity: 2 }];

  const changed = applySubOrderInventoryTransition(products, items, 'DELIVERED', 'REFUNDED');
  assert.equal(changed, true);
  assert.equal(products[0].variants[0].stock, 9);
  assert.equal(products[0].variants[0].reservedStock, 0);
});

test('Unlimited digital items are never mutated by stock lifecycle transitions', () => {
  const products = [makeDigitalProduct()];
  const items = [{ productId: 'prod-dig-1', variantId: 'var-dig-1', quantity: 1 }];

  const changed = applySubOrderInventoryTransition(products, items, 'PENDING', 'DELIVERED');
  assert.equal(changed, false);
  assert.equal(products[0].variants[0].stock, 9999);
});
