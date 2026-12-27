import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ProductRecord } from './commerce';
import {
  aggregateWishlistAnalytics,
  buildCategoryTreeList,
  cascadeDeleteAttribute,
  cascadeDeleteBrand,
  cascadeDeleteCategory,
  cascadeDeleteSizeGuide,
  cleanupProductCatalogRelations,
  computeAttributeProductCounts,
  computeBrandProductCounts,
  computeCategoryProductCounts,
  computeReviewStats,
  computeSizeGuideProductCounts,
  resolveSizeGuideForProduct,
  validateSizeGuideTable,
  type AttributeRecord,
  type BrandRecord,
  type CategoryRecord,
  type ProductCatalogMetaGraph,
  type ProductReviewRecord,
  type SizeGuideRecord,
  type WishlistEntryRecord,
} from './productCatalogMeta';

const now = '2026-12-10T09:00:00.000Z';

function makeProduct(overrides: Partial<ProductRecord>): ProductRecord {
  return {
    id: 'prod-1',
    slug: 'honey-jar',
    sellerId: 'seller-1',
    sellerName: 'Dhaka Naturals',
    productType: 'physical',
    categorySlug: 'organic-pantry',
    categoryEn: 'Organic Pantry',
    categoryBn: 'অর্গানিক খাদ্য',
    titleEn: 'Raw Honey',
    titleBn: 'খাঁটি মধু',
    subtitleEn: 'Raw',
    subtitleBn: 'খাঁটি',
    descriptionEn: 'Pure honey',
    descriptionBn: 'খাঁটি মধু',
    originEn: 'Satkhira',
    originBn: 'সাতক্ষীরা',
    imageUrl: null,
    keywords: ['honey'],
    featuredRank: 1,
    active: true,
    variants: [
      {
        id: 'var-1',
        sku: 'SKU-1',
        labelEn: '500g',
        labelBn: '৫০০ গ্রাম',
        priceBdt: 780,
        stock: 20,
        reservedStock: 0,
        weightGrams: 500,
      },
    ],
    createdAt: now,
    ...overrides,
  };
}

describe('productCatalogMeta pure relational algorithms', () => {
  it('computes brand, category, attribute, and size-guide product counts accurately', () => {
    const brands: BrandRecord[] = [
      {
        id: 'brand-dn',
        slug: 'dhaka-naturals',
        nameEn: 'Dhaka Naturals',
        nameBn: 'ঢাকা ন্যাচারালস',
        descriptionEn: '',
        descriptionBn: '',
        logoUrl: null,
        website: '',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'brand-bsp',
        slug: 'bangla-sahitya-press',
        nameEn: 'Bangla Sahitya Press',
        nameBn: 'বাংলা সাহিত্য প্রেস',
        descriptionEn: '',
        descriptionBn: '',
        logoUrl: null,
        website: '',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const categories: CategoryRecord[] = [
      {
        id: 'cat-pantry',
        slug: 'organic-pantry',
        nameEn: 'Organic Pantry',
        nameBn: 'অর্গানিক খাদ্য',
        parentId: null,
        descriptionEn: '',
        descriptionBn: '',
        imageUrl: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cat-honey',
        slug: 'raw-honey',
        nameEn: 'Raw Honey',
        nameBn: 'খাঁটি মধু',
        parentId: 'cat-pantry',
        descriptionEn: '',
        descriptionBn: '',
        imageUrl: null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const attributes: AttributeRecord[] = [
      {
        id: 'attr-weight',
        slug: 'pack-weight',
        nameEn: 'Pack Weight',
        nameBn: 'প্যাক ওজন',
        type: 'size',
        terms: [{ id: 't1', labelEn: '500g', labelBn: '৫০০ গ্রাম', slug: '500g' }],
        createdAt: now,
        updatedAt: now,
      },
    ];

    const sizeGuides: SizeGuideRecord[] = [
      {
        id: 'sg-jar',
        slug: 'jar-guide',
        titleEn: 'Jar Weight & Servings Guide',
        titleBn: 'বয়ামের ওজন গাইড',
        unit: 'g',
        categorySlugs: ['organic-pantry'],
        columns: ['Size', 'Net Weight', 'Servings'],
        rows: [
          ['500g Jar', '500g', '25 tbsp'],
          ['1kg Jar', '1000g', '50 tbsp'],
        ],
        notes: 'Glass jar',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const products = [
      makeProduct({ id: 'p1', brandId: 'brand-dn', attributeIds: ['attr-weight'], sizeGuideId: 'sg-jar' }),
      makeProduct({ id: 'p2', sellerName: 'Dhaka Naturals', categorySlug: 'raw-honey' }),
      makeProduct({ id: 'p3', sellerName: 'Bangla Sahitya Press', categorySlug: 'books', brandId: 'brand-bsp' }),
    ];

    const brandCounts = computeBrandProductCounts(brands, products);
    assert.equal(brandCounts.get('brand-dn'), 2);
    assert.equal(brandCounts.get('brand-bsp'), 1);

    const catCounts = computeCategoryProductCounts(categories, products);
    assert.equal(catCounts.get('cat-pantry'), 1);
    assert.equal(catCounts.get('cat-honey'), 1);

    const tree = buildCategoryTreeList(categories);
    assert.equal(tree[0].category.id, 'cat-pantry');
    assert.equal(tree[0].depth, 0);
    assert.equal(tree[1].category.id, 'cat-honey');
    assert.equal(tree[1].depth, 1);
    assert.equal(tree[1].parentNameEn, 'Organic Pantry');

    const attrCounts = computeAttributeProductCounts(attributes, products);
    assert.equal(attrCounts.get('attr-weight'), 1);

    const sgCounts = computeSizeGuideProductCounts(sizeGuides, products);
    assert.equal(sgCounts.get('sg-jar'), 1);
    assert.equal(resolveSizeGuideForProduct(products[0], sizeGuides)?.id, 'sg-jar');
    assert.equal(resolveSizeGuideForProduct(products[2], sizeGuides), null);
  });

  it('validates size guide tabular dimensions cleanly', () => {
    const bad = validateSizeGuideTable(['Size'], [['M']]);
    assert.equal(bad.valid, false);

    const good = validateSizeGuideTable(
      ['Size', 'Chest', 'Length'],
      [
        ['M', '40"', '28"'],
        ['L', '42"', '29"'],
        ['', '', ''],
      ]
    );
    assert.equal(good.valid, true);
    assert.equal(good.columns.length, 3);
    assert.equal(good.rows.length, 2);
  });

  it('computes review moderation stats and wishlist product ranking', () => {
    const reviews: ProductReviewRecord[] = [
      {
        id: 'rev-1',
        productId: 'p1',
        authorName: 'A',
        authorEmail: 'a@example.com',
        rating: 5,
        comment: 'Great',
        status: 'APPROVED',
        verifiedPurchase: true,
        adminReply: '',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'rev-2',
        productId: 'p1',
        authorName: 'B',
        authorEmail: 'b@example.com',
        rating: 4,
        comment: 'Nice',
        status: 'APPROVED',
        verifiedPurchase: false,
        adminReply: '',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'rev-3',
        productId: 'p2',
        authorName: 'C',
        authorEmail: 'c@example.com',
        rating: 3,
        comment: 'Pending check',
        status: 'PENDING',
        verifiedPurchase: true,
        adminReply: '',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const stats = computeReviewStats(reviews);
    assert.equal(stats.total, 3);
    assert.equal(stats.approved, 2);
    assert.equal(stats.pending, 1);
    assert.equal(stats.averageApprovedRating, 4.5);

    const products = [
      makeProduct({ id: 'p1', titleEn: 'Honey' }),
      makeProduct({ id: 'p2', titleEn: 'Mustard Oil' }),
    ];

    const entries: WishlistEntryRecord[] = [
      { id: 'w1', productId: 'p2', sessionKey: 's1', customerName: 'Rafi', customerPhone: '', customerEmail: '', createdAt: '2026-12-09T09:00:00.000Z' },
      { id: 'w2', productId: 'p2', sessionKey: 's2', customerName: 'Sadia', customerPhone: '', customerEmail: '', createdAt: '2026-12-10T10:00:00.000Z' },
      { id: 'w3', productId: 'p1', sessionKey: 's1', customerName: 'Rafi', customerPhone: '', customerEmail: '', createdAt: '2026-12-10T11:00:00.000Z' },
      { id: 'w4', productId: 'deleted-prod', sessionKey: 's3', customerName: 'Ghost', customerPhone: '', customerEmail: '', createdAt: now },
    ];

    const ranked = aggregateWishlistAnalytics(entries, products);
    assert.equal(ranked.length, 2);
    assert.equal(ranked[0].productId, 'p2');
    assert.equal(ranked[0].saveCount, 2);
    assert.equal(ranked[1].productId, 'p1');
    assert.equal(ranked[1].saveCount, 1);
  });

  it('cascades deletes across brands, categories, attributes, size guides, and products', () => {
    const graph: ProductCatalogMetaGraph = {
      products: [
        makeProduct({
          id: 'p1',
          brandId: 'brand-1',
          attributeIds: ['attr-1', 'attr-2'],
          sizeGuideId: 'sg-1',
        }),
      ],
      brands: [
        {
          id: 'brand-1',
          slug: 'brand-1',
          nameEn: 'Brand 1',
          nameBn: 'ব্র্যান্ড ১',
          descriptionEn: '',
          descriptionBn: '',
          logoUrl: null,
          website: '',
          createdAt: now,
          updatedAt: now,
        },
      ],
      categories: [
        {
          id: 'cat-parent',
          slug: 'organic-pantry',
          nameEn: 'Organic Pantry',
          nameBn: 'অর্গানিক খাদ্য',
          parentId: null,
          descriptionEn: '',
          descriptionBn: '',
          imageUrl: null,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'cat-child',
          slug: 'honey',
          nameEn: 'Honey',
          nameBn: 'মধু',
          parentId: 'cat-parent',
          descriptionEn: '',
          descriptionBn: '',
          imageUrl: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      attributes: [
        {
          id: 'attr-1',
          slug: 'size',
          nameEn: 'Size',
          nameBn: 'সাইজ',
          type: 'size',
          terms: [],
          createdAt: now,
          updatedAt: now,
        },
      ],
      sizeGuides: [
        {
          id: 'sg-1',
          slug: 'sg-1',
          titleEn: 'Guide 1',
          titleBn: 'গাইড ১',
          unit: 'g',
          categorySlugs: ['organic-pantry'],
          columns: ['A', 'B'],
          rows: [['1', '2']],
          notes: '',
          createdAt: now,
          updatedAt: now,
        },
      ],
      reviews: [
        {
          id: 'r1',
          productId: 'p1',
          authorName: 'User',
          authorEmail: '',
          rating: 5,
          comment: 'Good',
          status: 'APPROVED',
          verifiedPurchase: true,
          adminReply: '',
          createdAt: now,
          updatedAt: now,
        },
      ],
      wishlists: [
        {
          id: 'w1',
          productId: 'p1',
          sessionKey: 's1',
          customerName: 'User',
          customerPhone: '',
          customerEmail: '',
          createdAt: now,
        },
      ],
    };

    assert.equal(cascadeDeleteBrand(graph, 'brand-1'), true);
    assert.equal(graph.products[0].brandId, null);

    assert.equal(cascadeDeleteCategory(graph, 'cat-parent'), true);
    assert.equal(graph.categories[0].parentId, null);
    assert.deepEqual(graph.sizeGuides[0].categorySlugs, []);

    assert.equal(cascadeDeleteAttribute(graph, 'attr-1'), true);
    assert.deepEqual(graph.products[0].attributeIds, ['attr-2']);

    assert.equal(cascadeDeleteSizeGuide(graph, 'sg-1'), true);
    assert.equal(graph.products[0].sizeGuideId, null);

    cleanupProductCatalogRelations(graph, 'p1');
    assert.equal(graph.reviews.length, 0);
    assert.equal(graph.wishlists.length, 0);
  });
});
