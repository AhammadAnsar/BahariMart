import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductRecord, SellerRecord } from './commerce';
import type { CategoryRecord } from './productCatalogMeta';
import {
  autocompleteCatalog,
  computeDeliveryEstimateForDivision,
  expandCategoryDescendants,
  queryCatalogProducts,
  type CatalogDiscoverySource,
} from './catalogDiscovery';
import {
  buildStructuredSpecs,
  computeUnitPriceHint,
  deriveProductCardHint,
  inferMarketplaceVertical,
} from './categorySchemas';

function makeSeller(id: string, storeName: string): SellerRecord {
  return {
    id,
    slug: id,
    storeName,
    storeNameBn: storeName,
    ownerName: 'Seller Owner',
    email: `${id}@example.com`,
    phone: '01700000000',
    city: 'Dhaka',
    commissionRatePct: 10,
    verified: true,
    status: 'ACTIVE',
    joinedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeProduct(index: number, overrides: Partial<ProductRecord> = {}): ProductRecord {
  const id = overrides.id ?? `prod-${index}`;
  const slug = overrides.slug ?? `item-${index}`;
  return {
    id,
    slug,
    sellerId: overrides.sellerId ?? 'seller-1',
    sellerName: overrides.sellerName ?? 'Bahari Farms',
    productType: overrides.productType ?? 'physical',
    active: overrides.active ?? true,
    featuredRank: overrides.featuredRank ?? index,
    categorySlug: overrides.categorySlug ?? 'organic-food',
    categoryEn: overrides.categoryEn ?? 'Organic Food',
    categoryBn: overrides.categoryBn ?? 'অর্গানিক খাবার',
    titleEn: overrides.titleEn ?? `Artisan Pantry Item ${index}`,
    titleBn: overrides.titleBn ?? `খাঁটি পণ্য ${index}`,
    subtitleEn: overrides.subtitleEn ?? 'Fresh harvest from Bangladesh',
    subtitleBn: overrides.subtitleBn ?? 'বাংলাদেশের খাঁটি সংগ্রহ',
    descriptionEn: overrides.descriptionEn ?? 'Lab-verified natural pantry item.',
    descriptionBn: overrides.descriptionBn ?? 'মান যাচাইকৃত প্রাকৃতিক খাদ্যপণ্য।',
    originEn: overrides.originEn ?? 'Dhaka',
    originBn: overrides.originBn ?? 'ঢাকা',
    imageUrl: overrides.imageUrl ?? null,
    keywords: overrides.keywords ?? ['pantry', 'natural'],
    createdAt: overrides.createdAt ?? `2026-01-${String((index % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
    variants: overrides.variants ?? [
      {
        id: `${id}-v1`,
        labelEn: '500g Jar',
        labelBn: '৫০০ গ্রাম জার',
        sku: `SKU-${String(index).padStart(4, '0')}`,
        priceBdt: 400 + (index % 15) * 50,
        compareAtBdt: index % 3 === 0 ? 550 + (index % 15) * 50 : undefined,
        stock: 25,
        reservedStock: 0,
        weightGrams: 500,
        fulfillmentMode: 'physical',
      },
    ],
    bookMeta: overrides.bookMeta,
    digitalMeta: overrides.digitalMeta,
    physicalMeta: overrides.physicalMeta,
    landingConfig: overrides.landingConfig,
  };
}

const sampleCategories: CategoryRecord[] = [
  {
    id: 'cat-food',
    slug: 'organic-food',
    nameEn: 'Organic Food',
    nameBn: 'অর্গানিক খাবার',
    descriptionEn: 'Natural foods',
    descriptionBn: 'প্রাকৃতিক খাবার',
    parentId: null,
    imageUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'cat-honey',
    slug: 'raw-honey',
    nameEn: 'Raw Honey',
    nameBn: 'খাঁটি মধু',
    descriptionEn: 'Forest honey',
    descriptionBn: 'বনের মধু',
    parentId: 'cat-food',
    imageUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'cat-oil',
    slug: 'mustard-oil',
    nameEn: 'Mustard Oil',
    nameBn: 'সরিষার তেল',
    descriptionEn: 'Cold pressed oil',
    descriptionBn: 'ঘানি ভাঙা তেল',
    parentId: 'cat-food',
    imageUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'cat-books',
    slug: 'books',
    nameEn: 'Books',
    nameBn: 'বই',
    descriptionEn: 'Bangla and English books',
    descriptionBn: 'বাংলা ও ইংরেজি বই',
    parentId: null,
    imageUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function makeSource(products: ProductRecord[], sellers?: SellerRecord[]): CatalogDiscoverySource {
  return {
    products,
    sellers: sellers ?? [makeSeller('seller-1', 'Bahari Farms')],
    categories: sampleCategories,
    brands: [],
    attributes: [],
    reviews: [],
  };
}

test('full-catalog search and autocomplete locate SKU #250 beyond 120-item client cap', () => {
  const catalog: ProductRecord[] = [];
  for (let i = 1; i <= 300; i += 1) {
    if (i === 250) {
      catalog.push(
        makeProduct(250, {
          slug: 'sundarbans-kholisha-honey',
          categorySlug: 'raw-honey',
          categoryEn: 'Raw Honey',
          categoryBn: 'খাঁটি মধু',
          titleEn: 'Sundarbans Kholisha Raw Honey',
          titleBn: 'সুন্দরবনের খলিশা খাঁটি মধু',
          keywords: ['modhu', 'honey', 'sundarbans', 'kholisha'],
          variants: [
            {
              id: 'prod-250-v1',
              labelEn: '500g Glass Jar',
              labelBn: '৫০০ গ্রাম কাঁচের জার',
              sku: 'BM-HON-0250',
              priceBdt: 680,
              compareAtBdt: 800,
              stock: 18,
              reservedStock: 2,
              weightGrams: 500,
              fulfillmentMode: 'physical',
            },
          ],
        })
      );
    } else {
      catalog.push(makeProduct(i));
    }
  }

  const source = makeSource(catalog);

  // Banglish search ("modhu") finds item #250 across all 300 products
  const banglishRes = queryCatalogProducts(source, { q: 'modhu', limit: 24 });
  assert.equal(banglishRes.total, 1);
  assert.equal(banglishRes.items[0].id, 'prod-250');

  // Typo tolerance ("honney") still locates item #250
  const typoRes = queryCatalogProducts(source, { q: 'honney', limit: 24 });
  assert.ok(typoRes.items.some((p) => p.id === 'prod-250'));

  // Exact SKU lookup boosts item #250 to position 0
  const skuRes = queryCatalogProducts(source, { q: 'BM-HON-0250', limit: 24 });
  assert.equal(skuRes.items[0]?.id, 'prod-250');

  // Autocomplete also finds item #250 and matching category
  const auto = autocompleteCatalog(source, 'modhu', 6);
  assert.equal(auto.products[0]?.id, 'prod-250');

  const autoCat = autocompleteCatalog(source, 'honey', 6);
  assert.ok(autoCat.categories.some((c) => c.slug === 'raw-honey'));
});

test('descendant category expansion, dynamic facets, and server pagination work accurately', () => {
  const sellers = [
    makeSeller('s1', 'Sundarban Apiary'),
    makeSeller('s2', 'Pabna Ghani'),
    makeSeller('s3', 'Dhaka Press'),
  ];
  const products = [
    makeProduct(1, { categorySlug: 'raw-honey', categoryEn: 'Raw Honey', sellerId: 's1', sellerName: 'Sundarban Apiary' }),
    makeProduct(2, { categorySlug: 'mustard-oil', categoryEn: 'Mustard Oil', sellerId: 's2', sellerName: 'Pabna Ghani' }),
    makeProduct(3, { categorySlug: 'books', categoryEn: 'Books', productType: 'book', sellerId: 's3', sellerName: 'Dhaka Press' }),
  ];

  const expanded = expandCategoryDescendants('organic-food', sampleCategories);
  assert.equal(expanded.has('organic-food'), true);
  assert.equal(expanded.has('raw-honey'), true);
  assert.equal(expanded.has('mustard-oil'), true);
  assert.equal(expanded.has('books'), false);

  const foodQuery = queryCatalogProducts(makeSource(products, sellers), {
    category: 'organic-food',
    page: 1,
    limit: 1,
    includeFacets: true,
  });
  assert.equal(foodQuery.total, 2);
  assert.equal(foodQuery.totalPages, 2);
  assert.equal(foodQuery.items.length, 1);
  assert.ok(foodQuery.facets && foodQuery.facets.sellers.length >= 2);
});

test('book ISBN, author, and publisher queries match accurately', () => {
  const book = makeProduct(99, {
    productType: 'book',
    categorySlug: 'books',
    categoryEn: 'Books',
    categoryBn: 'বই',
    titleEn: 'River Tales of Bengal',
    titleBn: 'বাংলার নদীর গল্প',
    bookMeta: {
      authorName: 'Humayun Ahmed',
      authorNameBn: 'হুমায়ূন আহমেদ',
      authorSlug: 'humayun-ahmed',
      publisherName: 'Anya Prokash',
      publisherNameBn: 'অন্যপ্রকাশ',
      publisherSlug: 'anya-prokash',
      isbn: '978-984-502-123-4',
      pages: 240,
      edition: '3rd Edition',
      language: 'Bangla',
      binding: 'hardcover',
      previewPages: [
        {
          title: 'Chapter 1',
          content: 'Opening paragraph.',
        },
      ],
    },
  });

  const source = makeSource([book]);

  const byIsbn = queryCatalogProducts(source, { q: '978-984-502-123-4' });
  assert.equal(byIsbn.items.length, 1);

  const byAuthor = queryCatalogProducts(source, { authorSlug: 'humayun-ahmed' });
  assert.equal(byAuthor.items.length, 1);

  const byPublisher = queryCatalogProducts(source, { publisherSlug: 'anya-prokash' });
  assert.equal(byPublisher.items.length, 1);
});

test('computeDeliveryEstimateForDivision computes shipping fee, ETA, and digital-only ৳0 override', () => {
  const dhaka = computeDeliveryEstimateForDivision('Dhaka Metro', [], 500, false);
  assert.equal(dhaka.feeBdt, 60);
  assert.equal(dhaka.freeDeliveryApplied, false);
  assert.equal(dhaka.codAvailable, true);

  const freeShipping = computeDeliveryEstimateForDivision('Chattogram', [], 2000, false);
  assert.equal(freeShipping.feeBdt, 0);
  assert.equal(freeShipping.freeDeliveryApplied, true);

  const digitalOnly = computeDeliveryEstimateForDivision('Sylhet', [], 300, true);
  assert.equal(digitalOnly.feeBdt, 0);
  assert.equal(digitalOnly.codAvailable, false);
});

test('adaptive category schema helpers infer vertical, unit price, card hints, and structured specs', () => {
  const honey = makeProduct(10, {
    categorySlug: 'raw-honey',
    categoryEn: 'Raw Honey',
    titleEn: 'Sundarbans Mustard Honey',
    originEn: 'Satkhira',
    originBn: 'সাতক্ষীরা',
    variants: [
      {
        id: 'h-500',
        labelEn: '500g Jar',
        labelBn: '৫০০ গ্রাম জার',
        sku: 'HON-500',
        priceBdt: 500,
        stock: 10,
        reservedStock: 0,
        weightGrams: 500,
        fulfillmentMode: 'physical',
      },
    ],
  });

  assert.equal(inferMarketplaceVertical(honey), 'food');
  assert.equal(computeUnitPriceHint(honey.variants[0], 'en'), '৳1,000/kg');
  assert.equal(deriveProductCardHint(honey, honey.variants[0], 'en'), 'Satkhira · ৳1,000/kg');

  const specs = buildStructuredSpecs(honey, honey.variants[0], 'en');
  assert.ok(specs.some((r) => r.label === 'Unit Price' && r.value === '৳1,000/kg'));
  assert.ok(specs.some((r) => r.label === 'Harvest / Origin' && r.value === 'Satkhira'));
});
