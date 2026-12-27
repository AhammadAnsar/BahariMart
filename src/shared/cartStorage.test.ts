import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductRecord } from './commerce';
import {
  parseStoredCartEntries,
  reconcileStoredCartWithCatalog,
  serializeCartEntries,
} from './cartStorage';

function makeProduct(overrides: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id: 'p1',
    slug: 'p1',
    productType: 'physical',
    sellerId: 's1',
    sellerName: 'Seller 1',
    categorySlug: 'general',
    categoryEn: 'General',
    categoryBn: 'সাধারণ',
    titleEn: 'Handloom Gamcha',
    titleBn: 'তাঁতের গামছা',
    subtitleEn: '',
    subtitleBn: '',
    descriptionEn: '',
    descriptionBn: '',
    originEn: 'Sirajganj',
    originBn: 'সিরাজগঞ্জ',
    imageUrl: null,
    plateKind: 'default',
    keywords: [],
    featuredRank: 1,
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    variants: [
      {
        id: 'v1',
        sku: 'GM-01',
        labelEn: 'Standard',
        labelBn: 'স্ট্যান্ডার্ড',
        priceBdt: 250,
        stock: 5,
        reservedStock: 2,
        weightGrams: 150,
        fulfillmentMode: 'physical',
      },
    ],
    ...overrides,
  };
}

test('serializeCartEntries deduplicates identical product+variant lines and filters invalid quantities', () => {
  const p = makeProduct();
  const entries = serializeCartEntries([
    { product: p, variantId: 'v1', quantity: 2 },
    { product: p, variantId: 'v1', quantity: 3 },
    { product: p, variantId: 'v1', quantity: 0 },
  ]);
  assert.deepEqual(entries, [{ productId: 'p1', variantId: 'v1', quantity: 5 }]);
});

test('parseStoredCartEntries gracefully ignores malformed JSON and corrupt entries', () => {
  assert.deepEqual(parseStoredCartEntries('not-json'), []);
  assert.deepEqual(parseStoredCartEntries('{"foo":1}'), []);
  const parsed = parseStoredCartEntries(
    JSON.stringify([
      { productId: 'p1', variantId: 'v1', quantity: 2 },
      { productId: '', variantId: 'v2', quantity: 1 },
      { productId: 'p2', variantId: 'v3', quantity: -4 },
    ])
  );
  assert.deepEqual(parsed, [{ productId: 'p1', variantId: 'v1', quantity: 2 }]);
});

test('reconcileStoredCartWithCatalog drops inactive/out-of-stock products and clamps physical qty to available stock', () => {
  const activePhys = makeProduct({ id: 'p1', active: true }); // available = 5 - 2 = 3
  const inactivePhys = makeProduct({ id: 'p2', active: false });
  const digitalProd = makeProduct({
    id: 'p3',
    productType: 'digital',
    variants: [
      {
        id: 'v-dig',
        sku: 'DIG-1',
        labelEn: 'PDF',
        labelBn: 'পিডিএফ',
        priceBdt: 99,
        stock: 0,
        reservedStock: 0,
        weightGrams: 0,
        fulfillmentMode: 'digital',
        unlimitedStock: true,
      },
    ],
  });

  const hydrated = reconcileStoredCartWithCatalog(
    [
      { productId: 'p1', variantId: 'v1', quantity: 10 },
      { productId: 'p2', variantId: 'v1', quantity: 1 },
      { productId: 'p3', variantId: 'v-dig', quantity: 2 },
      { productId: 'missing', variantId: 'v1', quantity: 1 },
    ],
    [activePhys, inactivePhys, digitalProd]
  );

  assert.equal(hydrated.length, 2);
  assert.equal(hydrated[0].product.id, 'p1');
  assert.equal(hydrated[0].quantity, 3); // clamped to available stock (5 - 2)
  assert.equal(hydrated[1].product.id, 'p3');
  assert.equal(hydrated[1].quantity, 2); // digital unlimited passes through
});
