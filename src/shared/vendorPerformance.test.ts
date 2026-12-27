import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractVendorMonogram,
  rankPublicSellers,
  resolveVendorBrandTheme,
} from './vendorPerformance';
import type { ProductRecord, SellerRecord } from './commerce';
import type { ProductReviewRecord, SubOrderRecord } from '../types/commerce';

const makeSeller = (overrides: Partial<SellerRecord>): SellerRecord => ({
  id: 'sel-1',
  slug: 'vendor-one',
  storeName: 'Vendor One',
  storeNameBn: 'ভেন্ডর এক',
  ownerName: 'Owner',
  email: 'owner@example.com',
  phone: '01711000000',
  city: 'Dhaka',
  commissionRatePct: 10,
  status: 'ACTIVE',
  verified: true,
  joinedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const makeProduct = (overrides: Partial<ProductRecord>): ProductRecord => ({
  id: 'prod-1',
  slug: 'prod-1',
  sellerId: 'sel-1',
  sellerName: 'Vendor One',
  categorySlug: 'organic-pantry',
  categoryEn: 'Organic Pantry',
  categoryBn: 'অর্গানিক খাদ্য',
  titleEn: 'Raw Honey',
  titleBn: 'খাঁটি মধু',
  subtitleEn: 'Pure',
  subtitleBn: 'খাঁটি',
  descriptionEn: 'Desc',
  descriptionBn: 'বিবরণ',
  originEn: 'Dhaka',
  originBn: 'ঢাকা',
  imageUrl: null,
  keywords: [],
  featuredRank: 1,
  active: true,
  variants: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const makeSubOrder = (overrides: Partial<SubOrderRecord>): SubOrderRecord => ({
  id: 'sub-1',
  subOrderNumber: 'BMVO-2612001-1',
  orderId: 'ord-1',
  orderNumber: 'BMVO-2612001',
  sellerId: 'sel-1',
  sellerName: 'Vendor One',
  status: 'DELIVERED',
  subtotalBdt: 1000,
  promoShareBdt: 0,
  commissionRatePct: 10,
  commissionAmountBdt: 100,
  netSellerPayoutBdt: 900,
  courierName: 'Steadfast',
  trackingCode: 'TRK-1',
  items: [
    {
      productId: 'prod-1',
      variantId: 'v-1',
      sku: 'SKU-1',
      titleEn: 'Raw Honey',
      titleBn: 'খাঁটি মধু',
      variantLabelEn: '500g',
      variantLabelBn: '৫০০ গ্রাম',
      unitPriceBdt: 500,
      quantity: 2,
      lineTotalBdt: 1000,
    },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

test('ranks active vendors by real completed orders, units sold, catalog, and approved reviews while excluding suspended and cancelled orders', () => {
  const sellers: SellerRecord[] = [
    makeSeller({ id: 'sel-a', slug: 'dhaka-naturals', storeName: 'Dhaka Naturals', verified: true }),
    makeSeller({ id: 'sel-b', slug: 'bangla-press', storeName: 'Bangla Press', verified: true }),
    makeSeller({ id: 'sel-c', slug: 'suspended-shop', storeName: 'Suspended Shop', status: 'SUSPENDED' }),
  ];

  const products: ProductRecord[] = [
    makeProduct({ id: 'p-1', sellerId: 'sel-a', categorySlug: 'organic-pantry', categoryEn: 'Organic Pantry', categoryBn: 'অর্গানিক খাদ্য' }),
    makeProduct({ id: 'p-2', sellerId: 'sel-b', categorySlug: 'books', categoryEn: 'Books', categoryBn: 'বই' }),
    makeProduct({ id: 'p-3', sellerId: 'sel-b', categorySlug: 'books', categoryEn: 'Books', categoryBn: 'বই' }),
  ];

  const subOrders: SubOrderRecord[] = [
    makeSubOrder({ id: 's1', sellerId: 'sel-b', status: 'DELIVERED' }),
    makeSubOrder({ id: 's2', sellerId: 'sel-b', status: 'CONFIRMED' }),
    // Cancelled order for sel-a must NOT count
    makeSubOrder({ id: 's3', sellerId: 'sel-a', status: 'CANCELLED' }),
  ];

  const reviews: ProductReviewRecord[] = [
    {
      id: 'r1',
      productId: 'p-2',
      authorName: 'Rahim',
      authorEmail: 'rahim@example.com',
      rating: 5,
      comment: 'Great',
      verifiedPurchase: true,
      status: 'APPROVED',
      adminReply: '',
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    },
    {
      id: 'r2',
      productId: 'p-1',
      authorName: 'Hidden',
      authorEmail: 'hidden@example.com',
      rating: 1,
      comment: 'Pending',
      verifiedPurchase: false,
      status: 'PENDING',
      adminReply: '',
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    },
  ];

  const ranked = rankPublicSellers(sellers, products, subOrders, reviews);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'sel-b');
  assert.equal(ranked[0].completedOrders, 2);
  assert.equal(ranked[0].totalUnitsSold, 4);
  assert.equal(ranked[0].avgRating, 5);
  assert.equal(ranked[0].reviewCount, 1);
  assert.equal(ranked[0].primaryCategoryBn, 'বই');

  assert.equal(ranked[1].id, 'sel-a');
  assert.equal(ranked[1].completedOrders, 0);
  assert.equal(ranked[1].avgRating, null);
  assert.equal(ranked[1].reviewCount, 0);
});

test('derives clean vendor monograms and distinct editorial brand themes', () => {
  assert.equal(extractVendorMonogram('Dhaka Naturals'), 'DN');
  assert.equal(extractVendorMonogram('BahariMart Official'), 'BO');
  assert.equal(extractVendorMonogram('Aarong'), 'AA');

  assert.equal(resolveVendorBrandTheme('bangla-sahitya-press', 'Bangla Sahitya Press').style, 'press');
  assert.equal(resolveVendorBrandTheme('sylhet-estate-botanicals', 'Sylhet Estate Botanicals').style, 'tea');
  assert.equal(resolveVendorBrandTheme('dhaka-naturals', 'Dhaka Naturals').style, 'botanical');
  assert.equal(resolveVendorBrandTheme('dhaka-smart-home-fku', 'Dhaka Smart Home').style, 'smart');
  assert.equal(resolveVendorBrandTheme('baharimart-official', 'BahariMart Official').style, 'official');
});
