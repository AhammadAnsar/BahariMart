import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductRecord } from './commerce';
import {
  deriveProductCardPresentation,
  formatBdtPrice,
  getInitialVariantId,
  getProductCardLabels,
  isVariableProduct,
} from './productCardModel';

const hybridBook: ProductRecord = {
  id: 'prod-book-1',
  slug: 'pather-panchali',
  sellerId: 'sel-1',
  sellerName: 'Bangla Boi Ghar',
  productType: 'book',
  categorySlug: 'books',
  categoryEn: 'Books',
  categoryBn: 'বই',
  titleEn: 'Pather Panchali',
  titleBn: 'পথের পাঁচালী',
  subtitleEn: 'Classic novel',
  subtitleBn: 'চিরায়ত উপন্যাস',
  descriptionEn: 'Classic',
  descriptionBn: 'চিরায়ত',
  originEn: 'Dhaka',
  originBn: 'ঢাকা',
  imageUrl: null,
  keywords: ['book'],
  featuredRank: 2,
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  variants: [
    {
      id: 'v-print',
      sku: 'BK-01-P',
      labelEn: 'Hardcover',
      labelBn: 'হার্ডকভার',
      priceBdt: 480,
      compareAtBdt: 600,
      stock: 3,
      reservedStock: 0,
      weightGrams: 420,
      fulfillmentMode: 'physical',
      formatKind: 'printed',
    },
    {
      id: 'v-ebook',
      sku: 'BK-01-E',
      labelEn: 'E-Book (PDF)',
      labelBn: 'ই-বুক (PDF)',
      priceBdt: 220,
      stock: 0,
      reservedStock: 0,
      weightGrams: 0,
      fulfillmentMode: 'digital',
      formatKind: 'ebook',
      unlimitedStock: true,
    },
  ],
};

test('deriveProductCardPresentation maps hybrid book printed vs ebook variants, stock, pricing, and shipping', () => {
  const printed = deriveProductCardPresentation(hybridBook, 'v-print', 'en', false);
  assert.equal(printed.variantGroupName, 'Format');
  assert.equal(printed.variantGroups.length, 1);
  assert.equal(printed.variantGroups[0].options.length, 2);
  assert.equal(printed.price, 600);
  assert.equal(printed.salePrice, 480);
  assert.equal(printed.stock, 'low-stock');
  assert.equal(printed.stockCount, 3);
  assert.equal(printed.badge, 'Print + E-Book');
  assert.equal(printed.shipping, '24–48h Dhaka delivery');

  const ebook = deriveProductCardPresentation(hybridBook, 'v-ebook', 'bn', false);
  assert.equal(ebook.variantGroupName, 'ফরম্যাট');
  assert.equal(ebook.price, 220);
  assert.equal(ebook.salePrice, undefined);
  assert.equal(ebook.stock, 'in-stock');
  assert.equal(ebook.stockCount, undefined);
  assert.equal(ebook.shipping, 'তাৎক্ষণিক ডাউনলোড · ৳০ শিপিং');
});

test('getInitialVariantId skips sold-out variants when an available option exists', () => {
  const soldOutFirst: ProductRecord = {
    ...hybridBook,
    variants: [
      { ...hybridBook.variants[0], stock: 0, reservedStock: 0 },
      hybridBook.variants[1],
    ],
  };
  assert.equal(getInitialVariantId(soldOutFirst), 'v-ebook');
});

test('formatBdtPrice and bilingual labels produce clean formatting', () => {
  assert.equal(formatBdtPrice(1320, 'en'), '৳1,320');
  assert.equal(formatBdtPrice(1320, 'bn'), '৳১,৩২০');
  const bn = getProductCardLabels('bn');
  assert.equal(bn.onlyLeft(3), 'মাত্র ৩টি বাকি');
  assert.equal(bn.percentOff(20), '২০% ছাড়');
  assert.equal(bn.addToCart, 'ব্যাগে যোগ');
  assert.equal(bn.buyNow, 'এখনই কিনুন');
  const en = getProductCardLabels('en');
  assert.equal(en.onlyLeft(3), 'Only 3 left');
  assert.equal(en.percentOff(20), '20% off');
  assert.equal(en.addToCart, 'Add to cart');
  assert.equal(en.buyNow, 'Buy now');
});

test('isVariableProduct distinguishes variable products (>1 variants) from simple products (<=1 variant)', () => {
  assert.equal(isVariableProduct(hybridBook), true);
  assert.equal(isVariableProduct({ variants: [hybridBook.variants[0]] }), false);
  assert.equal(isVariableProduct({ variants: [] }), false);
});
