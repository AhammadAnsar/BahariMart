import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMainCategorySections,
  selectFeaturedProducts,
  selectNewArrivalProducts,
  type HomeCategoryInput,
} from './homeSections';
import type { ProductRecord } from './commerce';

const makeProduct = (overrides: Partial<ProductRecord>): ProductRecord => ({
  id: 'p-1',
  slug: 'p-1',
  sellerId: 'sel-1',
  sellerName: 'BahariMart Official',
  categorySlug: 'organic-pantry',
  categoryEn: 'Organic Pantry',
  categoryBn: 'অর্গানিক খাদ্য',
  titleEn: 'Sample Item',
  titleBn: 'নমুনা পণ্য',
  subtitleEn: 'Subtitle',
  subtitleBn: 'সাবটাইটেল',
  descriptionEn: 'Description',
  descriptionBn: 'বিবরণ',
  originEn: 'Dhaka',
  originBn: 'ঢাকা',
  imageUrl: '/img.jpg',
  keywords: [],
  featuredRank: 10,
  active: true,
  variants: [],
  createdAt: '2026-12-01T09:00:00.000Z',
  ...overrides,
});

test('selectFeaturedProducts prioritizes photographed active items by lowest featuredRank', () => {
  const list = [
    makeProduct({ id: 'p-inactive', active: false, featuredRank: 1 }),
    makeProduct({ id: 'p-noimg', imageUrl: null, featuredRank: 1 }),
    makeProduct({ id: 'p-rank3', featuredRank: 3 }),
    makeProduct({ id: 'p-rank1', featuredRank: 1 }),
    makeProduct({ id: 'p-rank2', featuredRank: 2 }),
  ];
  const featured = selectFeaturedProducts(list, 3);
  assert.deepEqual(
    featured.map((p) => p.id),
    ['p-rank1', 'p-rank2', 'p-rank3']
  );
});

test('selectNewArrivalProducts orders active products strictly by newest createdAt descending', () => {
  const list = [
    makeProduct({ id: 'old', createdAt: '2026-11-01T00:00:00.000Z' }),
    makeProduct({ id: 'newest', createdAt: '2026-12-19T12:00:00.000Z' }),
    makeProduct({ id: 'mid', createdAt: '2026-12-08T12:00:00.000Z' }),
    makeProduct({ id: 'hidden', active: false, createdAt: '2026-12-20T00:00:00.000Z' }),
  ];
  const arrivals = selectNewArrivalProducts(list, 3);
  assert.deepEqual(
    arrivals.map((p) => p.id),
    ['newest', 'mid', 'old']
  );
});

test('buildMainCategorySections excludes subcategories and common bucket, and guarantees no adjacent duplicate layouts', () => {
  const categories: HomeCategoryInput[] = [
    { slug: 'organic-pantry', nameEn: 'Organic Pantry', nameBn: 'অর্গানিক খাদ্য', count: 3, parentId: null },
    { slug: 'books', nameEn: 'Books', nameBn: 'বই ও প্রকাশনা', count: 2, parentId: null },
    { slug: 'documents-forms', nameEn: 'Documents', nameBn: 'ডকুমেন্ট ও ফরম', count: 4, parentId: null },
    { slug: 'electronics-care', nameEn: 'Electronics', nameBn: 'ইলেকট্রনিক্স', count: 3, parentId: null },
    { slug: 'dates-dryfruits', nameEn: 'Dates', nameBn: 'খেজুর', count: 1, parentId: null },
    { slug: 'tea-botanicals', nameEn: 'Tea', nameBn: 'চা ও ভেষজ', count: 1, parentId: null },
    { slug: 'sub-honey', nameEn: 'Raw Honey', nameBn: 'মধু', count: 1, parentId: 'cat-organic-pantry' },
    { slug: 'common', nameEn: 'Common', nameBn: 'Common', count: 1, parentId: null },
  ];

  const products: ProductRecord[] = [
    makeProduct({ id: 'o1', categorySlug: 'organic-pantry', productType: 'physical' }),
    makeProduct({ id: 'o2', categorySlug: 'organic-pantry', productType: 'physical' }),
    makeProduct({ id: 'o3', categorySlug: 'organic-pantry', productType: 'physical' }),
    makeProduct({ id: 'b1', categorySlug: 'books', productType: 'book' }),
    makeProduct({ id: 'b2', categorySlug: 'books', productType: 'book' }),
    makeProduct({ id: 'd1', categorySlug: 'documents-forms', productType: 'digital', imageUrl: null }),
    makeProduct({ id: 'd2', categorySlug: 'documents-forms', productType: 'digital', imageUrl: null }),
    makeProduct({ id: 'd3', categorySlug: 'documents-forms', productType: 'digital', imageUrl: null }),
    makeProduct({ id: 'd4', categorySlug: 'documents-forms', productType: 'digital', imageUrl: null }),
    makeProduct({ id: 'e1', categorySlug: 'electronics-care', productType: 'physical', imageUrl: null }),
    makeProduct({ id: 'e2', categorySlug: 'electronics-care', productType: 'physical', imageUrl: null }),
    makeProduct({ id: 'e3', categorySlug: 'electronics-care', productType: 'physical', imageUrl: null }),
    makeProduct({ id: 'dt1', categorySlug: 'dates-dryfruits', productType: 'physical' }),
    makeProduct({ id: 't1', categorySlug: 'tea-botanicals', productType: 'physical' }),
    makeProduct({ id: 'sub1', categorySlug: 'sub-honey', productType: 'physical' }),
    makeProduct({ id: 'cm1', categorySlug: 'common', productType: 'physical' }),
  ];

  const sections = buildMainCategorySections(categories, products);
  assert.equal(sections.length, 6);
  assert.ok(!sections.some((s) => s.slug === 'sub-honey'));
  assert.ok(!sections.some((s) => s.slug === 'common'));

  // Verify adjacent sections never share the exact same layout variant
  for (let i = 1; i < sections.length; i += 1) {
    assert.notEqual(
      sections[i].layoutVariant,
      sections[i - 1].layoutVariant,
      `Adjacent categories ${sections[i - 1].slug} and ${sections[i].slug} must use distinct layouts`
    );
  }

  // Verify digital documents use digital-matrix and books use literary-shelf
  const docsSection = sections.find((s) => s.slug === 'documents-forms');
  const booksSection = sections.find((s) => s.slug === 'books');
  assert.equal(docsSection?.layoutVariant, 'digital-matrix');
  assert.equal(booksSection?.layoutVariant, 'literary-shelf');
});
