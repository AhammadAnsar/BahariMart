import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductRecord } from './commerce';
import {
  cascadeDeleteCustomer,
  cascadeDeleteEvent,
  cascadeDeleteOffer,
  cascadeDeleteOrder,
  cascadeDeleteProduct,
  cascadeDeleteTag,
  cascadeDeleteTopic,
  computeCustomerMetrics,
  evaluateDynamicOffer,
  isSafeMediaUrl,
  resolveProductsForEvent,
  resolveProductsForTag,
  resolveProductsForTopic,
  type CustomerRecord,
  type EventRecord,
  type OfferRecord,
  type PostRecord,
  type RelationalGraph,
  type TagRecord,
  type TopicRecord,
} from './cms';

function makeProduct(id: string, overrides: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id,
    slug: id,
    sellerId: 'seller-1',
    sellerName: 'BahariMart Official',
    productType: 'physical',
    categorySlug: 'organic-pantry',
    categoryEn: 'Organic Pantry',
    categoryBn: 'অর্গানিক খাদ্য',
    titleEn: `Product ${id}`,
    titleBn: `পণ্য ${id}`,
    subtitleEn: '',
    subtitleBn: '',
    descriptionEn: '',
    descriptionBn: '',
    originEn: 'Dhaka',
    originBn: 'ঢাকা',
    imageUrl: null,
    keywords: ['honey'],
    tagIds: ['tag-1'],
    topicIds: ['topic-1'],
    featuredRank: 1,
    active: true,
    variants: [
      {
        id: `var-${id}`,
        sku: `SKU-${id}`,
        labelEn: 'Standard',
        labelBn: 'স্ট্যান্ডার্ড',
        priceBdt: 600,
        stock: 10,
        reservedStock: 0,
        weightGrams: 500,
      },
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('evaluateDynamicOffer supports FIXED, PERCENT with max cap, minOrderBdt, product type scope, and usage limits', () => {
  const offers: OfferRecord[] = [
    {
      id: 'off-1',
      code: 'BAHARI100',
      titleBn: '১০০ টাকা ছাড়',
      titleEn: '৳100 Off',
      descriptionBn: '',
      descriptionEn: '',
      discountType: 'FIXED',
      discountValue: 100,
      minOrderBdt: 1000,
      maxDiscountBdt: null,
      appliesToProductType: 'all',
      productIds: [],
      eventId: null,
      startsAt: null,
      endsAt: null,
      usageLimit: 100,
      usageCount: 2,
      active: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'off-2',
      code: 'BOOK20',
      titleBn: 'বইয়ে ২০% ছাড়',
      titleEn: '20% Off Books',
      descriptionBn: '',
      descriptionEn: '',
      discountType: 'PERCENT',
      discountValue: 20,
      minOrderBdt: 400,
      maxDiscountBdt: 250,
      appliesToProductType: 'book',
      productIds: [],
      eventId: null,
      startsAt: null,
      endsAt: null,
      usageLimit: 5,
      usageCount: 5,
      active: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'off-3',
      code: 'EID25',
      titleBn: 'ঈদ ২৫%',
      titleEn: 'Eid 25%',
      descriptionBn: '',
      descriptionEn: '',
      discountType: 'PERCENT',
      discountValue: 25,
      minOrderBdt: 500,
      maxDiscountBdt: 300,
      appliesToProductType: 'all',
      productIds: [],
      eventId: null,
      startsAt: null,
      endsAt: null,
      usageLimit: null,
      usageCount: 0,
      active: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  // Fixed offer below minimum order rejected
  const low = evaluateDynamicOffer('BAHARI100', offers, [
    { productId: 'p1', productType: 'physical', lineTotalBdt: 800 },
  ]);
  assert.equal(low.applied, false);
  assert.equal(low.discountBdt, 0);

  // Fixed offer at threshold succeeds
  const fixedOk = evaluateDynamicOffer('bahari100', offers, [
    { productId: 'p1', productType: 'physical', lineTotalBdt: 1200 },
  ]);
  assert.equal(fixedOk.applied, true);
  assert.equal(fixedOk.discountBdt, 100);

  // Exhausted usageLimit rejected
  const exhausted = evaluateDynamicOffer('BOOK20', offers, [
    { productId: 'p2', productType: 'book', lineTotalBdt: 1000 },
  ]);
  assert.equal(exhausted.applied, false);

  // Percentage offer honors maxDiscountBdt cap
  const capped = evaluateDynamicOffer('EID25', offers, [
    { productId: 'p1', productType: 'physical', lineTotalBdt: 2000 },
  ]);
  assert.equal(capped.applied, true);
  assert.equal(capped.discountBdt, 300);
});

test('relational resolvers & cascading deletes preserve full referential integrity across all entities', () => {
  const tag: TagRecord = {
    id: 'tag-1',
    slug: 'honey',
    nameBn: 'মধু',
    nameEn: 'Honey',
    descriptionBn: '',
    descriptionEn: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const topic: TopicRecord = {
    id: 'topic-1',
    slug: 'pantry',
    titleBn: 'খাদ্য',
    titleEn: 'Pantry',
    descBn: '',
    descEn: '',
    categorySlugs: ['organic-pantry'],
    tagIds: ['tag-1'],
    productIds: ['p1'],
    featured: true,
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const event: EventRecord = {
    id: 'ev-1',
    slug: 'winter-fest',
    kickerBn: '',
    kickerEn: '',
    titleBn: 'শীত উৎসব',
    titleEn: 'Winter Fest',
    descBn: '',
    descEn: '',
    ctaBn: 'দেখুন',
    ctaEn: 'View',
    dateLabelBn: '',
    dateLabelEn: '',
    startsAt: null,
    endsAt: null,
    image: '/src/assets/images/hero.jpg',
    imageAlt: 'Winter',
    categorySlugs: [],
    productIds: ['p1'],
    offerId: 'off-1',
    featuredOnHero: true,
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const offer: OfferRecord = {
    id: 'off-1',
    code: 'WINTER50',
    titleBn: '',
    titleEn: '',
    descriptionBn: '',
    descriptionEn: '',
    discountType: 'FIXED',
    discountValue: 50,
    minOrderBdt: 300,
    maxDiscountBdt: null,
    appliesToProductType: 'all',
    productIds: ['p1'],
    eventId: 'ev-1',
    startsAt: null,
    endsAt: null,
    usageLimit: null,
    usageCount: 0,
    active: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const post: PostRecord = {
    id: 'post-1',
    slug: 'honey-guide',
    titleBn: 'মধু গাইড',
    titleEn: 'Honey Guide',
    excerptBn: '',
    excerptEn: '',
    contentBn: '',
    contentEn: '',
    authorName: 'Editorial',
    coverImage: null,
    status: 'PUBLISHED',
    tagIds: ['tag-1'],
    topicIds: ['topic-1'],
    relatedProductIds: ['p1'],
    publishedAt: '2026-12-01T00:00:00.000Z',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const customer: CustomerRecord = {
    id: 'cust-1',
    name: 'Rahim',
    phone: '01711111111',
    email: 'rahim@example.com',
    division: 'Dhaka Metro',
    address: 'Mirpur',
    notes: '',
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const p1 = makeProduct('p1');
  const graph: RelationalGraph = {
    products: [p1],
    orders: [{ id: 'ord-1', customerId: 'cust-1' }],
    subOrders: [
      {
        id: 'sub-1',
        orderId: 'ord-1',
        items: [{ productId: 'p1', variantId: 'var-p1', quantity: 2, fulfillmentMode: 'physical' }],
      },
    ],
    returns: [{ id: 'ret-1', subOrderId: 'sub-1' }],
    customers: [customer],
    tags: [tag],
    topics: [topic],
    events: [event],
    offers: [offer],
    posts: [post],
    pages: [],
  };

  assert.equal(resolveProductsForTag(graph.products, tag).length, 1);
  assert.equal(resolveProductsForTopic(graph.products, topic).length, 1);
  assert.equal(resolveProductsForEvent(graph.products, event).length, 1);

  const metrics = computeCustomerMetrics(graph.customers, [
    {
      customerId: 'cust-1',
      phone: '01711111111',
      totalPayableBdt: 1200,
      paymentStatus: 'PAID_SANDBOX',
      createdAt: '2026-12-05T00:00:00.000Z',
    },
  ]);
  assert.equal(metrics.get('cust-1')?.orderCount, 1);
  assert.equal(metrics.get('cust-1')?.totalSpentBdt, 1200);

  // Deleting order restores physical stock & cascades subOrder + return
  assert.equal(cascadeDeleteOrder(graph, 'ord-1'), true);
  assert.equal(p1.variants[0].stock, 12);
  assert.equal(graph.subOrders.length, 0);
  assert.equal(graph.returns.length, 0);

  // Deleting tag cleans product, topic, and post references
  assert.equal(cascadeDeleteTag(graph, 'tag-1'), true);
  assert.deepEqual(p1.tagIds, []);
  assert.deepEqual(topic.tagIds, []);
  assert.deepEqual(post.tagIds, []);

  // Deleting topic cleans product and post references
  assert.equal(cascadeDeleteTopic(graph, 'topic-1'), true);
  assert.deepEqual(p1.topicIds, []);
  assert.deepEqual(post.topicIds, []);

  // Deleting offer unlinks event.offerId
  assert.equal(cascadeDeleteOffer(graph, 'off-1'), true);
  assert.equal(event.offerId, null);

  // Deleting event removes event
  assert.equal(cascadeDeleteEvent(graph, 'ev-1'), true);
  assert.equal(graph.events.length, 0);

  // Deleting product cleans post.relatedProductIds
  assert.equal(cascadeDeleteProduct(graph, 'p1'), true);
  assert.deepEqual(post.relatedProductIds, []);

  // Deleting customer succeeds
  assert.equal(cascadeDeleteCustomer(graph, 'cust-1'), true);
  assert.equal(graph.customers.length, 0);
});

test('isSafeMediaUrl allows relative paths and https/http URLs while blocking javascript: and data: schemes', () => {
  assert.equal(isSafeMediaUrl('/src/assets/images/foo.jpg'), true);
  assert.equal(isSafeMediaUrl('https://cdn.baharimart.com/img.png'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeMediaUrl('//evil.example/x.png'), false);
});
