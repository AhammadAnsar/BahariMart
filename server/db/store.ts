import fs from 'node:fs';
import path from 'node:path';
import {
  getProductType,
  getVariantFormatKind,
  getVariantFulfillmentMode,
  isVariantUnlimitedStock,
  parseWordPressWxrImport,
  sanitizeDownloadFilename,
  type BangladeshDivision,
  type CartComposition,
  type DigitalDeliverableRecord,
  type OrderStatus,
  type PaymentMethod,
  type ProductRecord,
  type SellerRecord,
  type VendorSubOrderQuote,
} from '../../src/shared/commerce';
import {
  normalizeSlug,
  type CustomerRecord,
  type EventRecord,
  type OfferRecord,
  type PageRecord,
  type PostRecord,
  type TagRecord,
  type TopicRecord,
} from '../../src/shared/cms';
import type {
  AttributeRecord,
  BrandRecord,
  CategoryRecord,
  ProductReviewRecord,
  SizeGuideRecord,
  WishlistEntryRecord,
} from '../../src/shared/productCatalogMeta';
import {
  buildDefaultCourierInvoiceSettings,
  buildInitialBangladeshCouriers,
  type CourierDispatchRecord,
  type CourierIntegrationRecord,
  type CourierInvoiceSettings,
} from '../../src/shared/courierIntegrations';
import {
  estimateBdCourierDeliveryChargeBdt,
  type CourierPaymentRecord,
  type CourierPickupRequestRecord,
  type CourierReturnRequestRecord,
} from '../../src/shared/courierDashboard';
import { EVENTS as SEED_EVENTS, TOPICS as SEED_TOPICS } from '../../src/shared/router';
import {
  createDefaultPaymentGateways,
  createDefaultRoles,
  createDefaultShippingZones,
  createDefaultTaxRules,
  generateLicenseKeyCode,
  type ActivityLogRecord,
  type DigitalLicenseKeyRecord,
  type FinancialTransactionRecord,
  type PaymentGatewayConfig,
  type RoleRecord,
  type ShippingZoneRecord,
  type StaffUserRecord,
  type TaxRuleRecord,
} from '../../src/shared/financeAndAccess';
import {
  createDefaultStudioState,
  type StudioState,
} from '../../src/shared/storefrontStudio';
import {
  createDefaultMarketingConfig,
  createDefaultSeoConfig,
  type AdCampaignRecord,
  type MarketingConfig,
  type NewsletterCampaignRecord,
  type NewsletterSubscriberRecord,
  type RedirectionRule,
  type SeoConfig,
  type SocialPublishRecord,
} from '../../src/shared/seoAndMarketing';
import {
  createDefaultCustomCode,
  createDefaultExtensions,
  createDefaultForms,
  createDefaultProjects,
  createDefaultSystemSettings,
  createDefaultTelemetry,
  type CommentRecord,
  type CustomCodeConfig,
  type ExtensionRecord,
  type FormDefinition,
  type FormSubmissionRecord,
  type MediaAssetRecord,
  type ProjectRecord,
  type SystemSettings,
  type TelemetryStats,
  type WebhookEndpointRecord,
} from '../../src/shared/contentAndSystem';
import {
  DEFAULT_FRAUD_RULES,
  normalizeFraudRules,
  type BundleOfferRecord,
  type FraudBlocklistEntry,
  type FraudRuleConfig,
  type FraudTrustedPhone,
  type IncompleteCheckoutRecord,
} from '../../src/shared/fraudRisk';
import type { BackgroundJobRecord } from '../providers/interfaces';
import type { LocalDiskStorageProvider } from '../providers/defaults';
import { SqlCommerceDatabase } from './sqlDatabase';
import { isPaymentGatewayConfigured } from '../providers/payments';

export interface SubOrderRecord {
  id: string;
  subOrderNumber: string;
  orderId: string;
  orderNumber: string;
  sellerId: string;
  sellerName: string;
  status: OrderStatus;
  fulfillmentType?: 'PHYSICAL' | 'DIGITAL' | 'HYBRID';
  subtotalBdt: number;
  promoShareBdt: number;
  commissionRatePct: number;
  commissionAmountBdt: number;
  netSellerPayoutBdt: number;
  courierName: string;
  trackingCode: string;
  items: VendorSubOrderQuote['items'];
  deliveredAt?: string;
  codCollectedBdt?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  customerId?: string;
  customerName: string;
  phone: string;
  email?: string;
  division: BangladeshDivision | string;
  address: string;
  billingAddress?: string;
  adminNotes?: string;
  sourceLabel?: string;
  paymentMethod: PaymentMethod;
  paymentStatus:
    | 'PENDING_COD'
    | 'PAYMENT_PENDING'
    | 'PARTIAL_PAID'
    | 'PAID'
    | 'PAID_SANDBOX'
    | 'REFUNDED'
    | 'FAILED';
  paidAmountBdt?: number;
  gatewayRef: string;
  trackingToken?: string;
  cartComposition?: CartComposition;
  physicalSubtotalBdt?: number;
  digitalSubtotalBdt?: number;
  subtotalBdt: number;
  promoDiscountBdt: number;
  promoCodeApplied: string | null;
  deliveryFeeBdt: number;
  totalPayableBdt: number;
  estimatedDays: string;
  digitalFulfillmentStatus?: 'NONE' | 'INSTANT_DELIVERED';
  digitalDeliverables?: DigitalDeliverableRecord[];
  timeline: Array<{ status: string; note: string; at: string }>;
  createdAt: string;
}

export interface ReturnRequestRecord {
  id: string;
  orderNumber: string;
  subOrderId: string;
  sellerId: string;
  customerPhone: string;
  reason: string;
  refundAmountBdt: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  resolvedAt: string | null;
}

export interface SettlementRecord {
  id: string;
  sellerId: string;
  sellerName: string;
  amountBdt: number;
  bankOrWalletRef: string;
  status: 'REQUESTED' | 'PAID';
  requestedAt: string;
  paidAt: string | null;
}

export interface SellerCredentialRecord {
  sellerId: string;
  email: string;
  passwordHash: string;
}

export interface StaffCredentialRecord {
  staffId: string;
  email: string;
  passwordHash: string;
}

export interface CustomerCredentialRecord {
  customerPhone: string;
  passwordHash: string;
  updatedAt: string;
}

export interface DatabaseState {
  adminPasswordHash: string | null;
  sellers: SellerRecord[];
  sellerCredentials: SellerCredentialRecord[];
  customers: CustomerRecord[];
  customerCredentials: CustomerCredentialRecord[];
  products: ProductRecord[];
  orders: OrderRecord[];
  subOrders: SubOrderRecord[];
  returns: ReturnRequestRecord[];
  settlements: SettlementRecord[];
  tags: TagRecord[];
  topics: TopicRecord[];
  events: EventRecord[];
  offers: OfferRecord[];
  posts: PostRecord[];
  pages: PageRecord[];
  brands: BrandRecord[];
  categories: CategoryRecord[];
  attributes: AttributeRecord[];
  sizeGuides: SizeGuideRecord[];
  reviews: ProductReviewRecord[];
  wishlists: WishlistEntryRecord[];
  couriers: CourierIntegrationRecord[];
  courierInvoiceSettings: CourierInvoiceSettings;
  courierDispatches: CourierDispatchRecord[];
  courierReturnRequests: CourierReturnRequestRecord[];
  courierPickupRequests: CourierPickupRequestRecord[];
  courierPayments: CourierPaymentRecord[];
  paymentGateways: PaymentGatewayConfig[];
  taxRules: TaxRuleRecord[];
  transactions: FinancialTransactionRecord[];
  shippingZones: ShippingZoneRecord[];
  studioState: StudioState;
  mediaLibrary: MediaAssetRecord[];
  comments: CommentRecord[];
  projects: ProjectRecord[];
  cmsForms: FormDefinition[];
  formSubmissions: FormSubmissionRecord[];
  marketingConfig: MarketingConfig;
  campaigns: AdCampaignRecord[];
  socialPosts: SocialPublishRecord[];
  newsletterSubscribers: NewsletterSubscriberRecord[];
  newsletterCampaigns: NewsletterCampaignRecord[];
  seoConfig: SeoConfig;
  redirections: RedirectionRule[];
  telemetryStats: TelemetryStats;
  staffUsers: StaffUserRecord[];
  staffCredentials: StaffCredentialRecord[];
  roles: RoleRecord[];
  activityLogs: ActivityLogRecord[];
  extensions: ExtensionRecord[];
  webhooks: WebhookEndpointRecord[];
  customCode: CustomCodeConfig;
  licenseKeys: DigitalLicenseKeyRecord[];
  systemSettings: SystemSettings;
  jobs: BackgroundJobRecord[];
  flashSalesSeeded?: boolean;
  incompleteCheckouts: IncompleteCheckoutRecord[];
  fraudBlocklist: FraudBlocklistEntry[];
  fraudTrustedPhones: FraudTrustedPhone[];
  fraudRules: FraudRuleConfig;
  bundleOffers: BundleOfferRecord[];
}

function createSeasonalFlashSeeds(
  products: ProductRecord[],
  baseTimeMs: number = Date.now()
): { offers: OfferRecord[]; events: EventRecord[] } {
  const nowIso = new Date(baseTimeMs).toISOString();
  const eidEndsAt = new Date(baseTimeMs + (4 * 86400 + 18 * 3600 + 42 * 60) * 1000).toISOString();
  const boishakhEndsAt = new Date(baseTimeMs + (9 * 86400 + 11 * 3600 + 25 * 60) * 1000).toISOString();

  const eidOffer: OfferRecord = {
    id: 'offer-eidflash20',
    code: 'EIDFLASH20',
    titleBn: 'ঈদ ফ্ল্যাশ সেলে ২০% ছাড়',
    titleEn: 'Eid Flash Sale 20% OFF',
    descriptionBn: '৳৬০০+ অর্ডারে খেজুর, ঘি, মধু ও উপহারের বইয়ে ২০% ছাড় (সর্বোচ্চ ৳৪০০)।',
    descriptionEn: 'Save 20% on Medjool dates, Bogura ghee, raw honey & gift editions (up to ৳400).',
    discountType: 'PERCENT',
    discountValue: 20,
    minOrderBdt: 600,
    maxDiscountBdt: 400,
    appliesToProductType: 'all',
    productIds: [],
    eventId: 'event-eid-mubarak-flash',
    startsAt: nowIso,
    endsAt: eidEndsAt,
    usageLimit: 600,
    usageCount: 0,
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const boishakhOffer: OfferRecord = {
    id: 'offer-boishakh15',
    code: 'BOISHAKH15',
    titleBn: 'পহেলা বৈশাখ ১৫% উৎসব ছাড়',
    titleEn: 'Pohela Boishakh 15% Festive OFF',
    descriptionBn: '৳৫০০+ অর্ডারে বাংলা সাহিত্য, চা ও দেশীয় পণ্যে ১৫% ছাড় (সর্বোচ্চ ৳৩০০)।',
    descriptionEn: 'Save 15% on Bengali literature, estate tea & artisan goods over ৳500 (up to ৳300).',
    discountType: 'PERCENT',
    discountValue: 15,
    minOrderBdt: 500,
    maxDiscountBdt: 300,
    appliesToProductType: 'all',
    productIds: [],
    eventId: 'event-pohela-boishakh-flash',
    startsAt: nowIso,
    endsAt: boishakhEndsAt,
    usageLimit: 500,
    usageCount: 0,
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const eidEvent: EventRecord = {
    id: 'event-eid-mubarak-flash',
    slug: 'eid-flash-sale',
    kickerBn: 'ঈদ ফ্ল্যাশ সেল · সীমিত সময়ের উৎসব অফার',
    kickerEn: 'Eid Flash Sale · Limited-Time Festive Drop',
    titleBn: 'ঈদ উৎসব সংগ্রহ: ২০% পর্যন্ত ফ্ল্যাশ ছাড়',
    titleEn: 'Eid Grand Flash Sale: Flat 20% OFF Pantry & Gift Editions',
    descBn:
      'মেডজুল খেজুর, বগুড়ার খাঁটি ঘি, সুন্দরবনের মধু ও ধ্রুপদী উপহারের বই—EIDFLASH20 কোডে দ্রুত ডেলিভারিতে সংগ্রহ করুন।',
    descEn:
      'Handpicked Medjool dates, Bogura ghee, Sundarbans honey, and hardcover gift books with instant courier dispatch.',
    ctaBn: 'ঈদ অফার দেখুন',
    ctaEn: 'Shop Eid Deals',
    dateLabelBn: 'ঈদ ফ্ল্যাশ ক্যাম্পেইন · EIDFLASH20 কোডে ২০% ছাড়',
    dateLabelEn: 'Eid Flash Campaign · 20% OFF with code EIDFLASH20',
    startsAt: nowIso,
    endsAt: eidEndsAt,
    image: '/src/assets/images/prod_medjool_dates_1796528093895.jpg',
    imageAlt: 'Eid festive Medjool dates, Bogura ghee, and traditional gift assortment',
    categorySlugs: ['dates-dryfruits', 'organic-pantry', 'books'],
    productIds: products
      .filter((p) => ['dates-dryfruits', 'organic-pantry', 'books'].includes(p.categorySlug))
      .slice(0, 8)
      .map((p) => p.id),
    offerId: 'offer-eidflash20',
    featuredOnHero: false,
    status: 'ACTIVE',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const boishakhEvent: EventRecord = {
    id: 'event-pohela-boishakh-flash',
    slug: 'pohela-boishakh-flash',
    kickerBn: 'পহেলা বৈশাখ ১৪৩৩ · নববর্ষ ফ্ল্যাশ সেল',
    kickerEn: 'Pohela Boishakh Special · Bengali New Year Drop',
    titleBn: 'পহেলা বৈশাখ বিশেষ আয়োজন: ১৫% ছাড় সব দেশীয় পণ্যে',
    titleEn: 'Pohela Boishakh Flash Sale: 15% OFF Heritage Books & Pantry',
    descBn:
      'বৈশাখী উৎসবের জন্য বাংলা সাহিত্যের সংগ্রাহক সংস্করণ, শ্রীমঙ্গলের চা ও দেশীয় আচার—BOISHAKH15 কোডে আজই অর্ডার করুন।',
    descEn:
      'Celebrate Noboborsho with Bengali literary hardcovers, Sreemangal estate tea, and heritage pantry jars using BOISHAKH15.',
    ctaBn: 'বৈশাখী অফার দেখুন',
    ctaEn: 'Shop Boishakh Deals',
    dateLabelBn: 'নববর্ষ ফ্ল্যাশ ক্যাম্পেইন · BOISHAKH15 কোডে ১৫% ছাড়',
    dateLabelEn: 'Pohela Boishakh Campaign · 15% OFF with code BOISHAKH15',
    startsAt: nowIso,
    endsAt: boishakhEndsAt,
    image: '/src/assets/images/banner_rokomari_books_1796557206760.jpg',
    imageAlt: 'Pohela Boishakh Bengali literary editions and heritage pantry showcase',
    categorySlugs: ['books', 'tea-botanicals', 'organic-pantry'],
    productIds: products
      .filter((p) => ['books', 'tea-botanicals', 'organic-pantry'].includes(p.categorySlug))
      .slice(0, 8)
      .map((p) => p.id),
    offerId: 'offer-boishakh15',
    featuredOnHero: false,
    status: 'ACTIVE',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    offers: [eidOffer, boishakhOffer],
    events: [eidEvent, boishakhEvent],
  };
}

function buildInitialSeedState(): DatabaseState {
  const now = '2026-12-01T09:00:00.000Z';

  const sellers: SellerRecord[] = [
    {
      id: 'seller-baharimart-official',
      slug: 'baharimart-official',
      storeName: 'BahariMart Official',
      storeNameBn: 'বাহারি-মার্ট অফিসিয়াল',
      ownerName: 'BahariMart Admin',
      email: 'official@baharimart.com',
      phone: '01700000000',
      city: 'Dhaka',
      commissionRatePct: 0,
      status: 'ACTIVE',
      verified: true,
      joinedAt: '2025-01-01T00:00:00.000Z',
    },
    {
      id: 'seller-dhaka-naturals',
      slug: 'dhaka-naturals',
      storeName: 'Dhaka Naturals',
      storeNameBn: 'ঢাকা ন্যাচারালস',
      ownerName: 'Tariq Mahmud',
      email: 'dhaka.naturals@baharimart.com',
      phone: '01711223344',
      city: 'Dhaka',
      commissionRatePct: 10,
      status: 'ACTIVE',
      verified: true,
      joinedAt: '2025-11-12T00:00:00.000Z',
    },
    {
      id: 'seller-bangla-sahitya',
      slug: 'bangla-sahitya-press',
      storeName: 'Bangla Sahitya Press',
      storeNameBn: 'বাংলা সাহিত্য প্রেস',
      ownerName: 'Nusrat Jahan',
      email: 'sahitya@baharimart.com',
      phone: '01811223355',
      city: 'Banglabazar, Dhaka',
      commissionRatePct: 8,
      status: 'ACTIVE',
      verified: true,
      joinedAt: '2025-12-01T00:00:00.000Z',
    },
    {
      id: 'seller-sylhet-botanicals',
      slug: 'sylhet-estate-botanicals',
      storeName: 'Sylhet Estate Botanicals',
      storeNameBn: 'সিলেট এস্টেট বোটানিক্যালস',
      ownerName: 'Farhan Chowdhury',
      email: 'sylhet.tea@baharimart.com',
      phone: '01911223366',
      city: 'Sreemangal, Sylhet',
      commissionRatePct: 12,
      status: 'ACTIVE',
      verified: true,
      joinedAt: '2026-01-18T00:00:00.000Z',
    },
  ];

  const products: ProductRecord[] = [
    {
      id: 'prod-sundarbans-honey',
      slug: 'sundarbans-khalisha-honey',
      sellerId: 'seller-dhaka-naturals',
      sellerName: 'Dhaka Naturals',
      categorySlug: 'organic-pantry',
      categoryEn: 'Organic Pantry',
      categoryBn: 'অর্গানিক খাদ্য',
      titleEn: 'Sundarbans Khalisha Raw Honey',
      titleBn: 'সুন্দরবনের খলিশা চাকের মধু',
      subtitleEn: 'Unfiltered Satkhira forest spring harvest',
      subtitleBn: 'সাতক্ষীরা সংরক্ষিত বনাঞ্চলের প্রাকৃতিক সংগ্রহ',
      descriptionEn:
        'Single-origin raw Khalisha blossom honey collected by licensed Bawali harvesters in Satkhira. Cold-strained through muslin cloth with zero heating or sugar syrup.',
      descriptionBn:
        'সাতক্ষীরার অনুমোদিত মৌয়ালদের সংগৃহীত খলিশা ফুলের অপরিশোধিত খাঁটি মধু। কোনো তাপ বা কৃত্রিম চিনি ছাড়াই প্রাকৃতিক গুণমান অক্ষুণ্ণ রেখে বোতলজাত।',
      originEn: 'Satkhira, Sundarbans',
      originBn: 'সাতক্ষীরা, সুন্দরবন',
      imageUrl: '/src/assets/images/prod_sundarbans_honey_1796528091648.jpg',
      keywords: ['honey', 'modhu', 'madhu', 'মধু', 'খলিশা', 'sundarbans', 'raw'],
      featuredRank: 1,
      active: true,
      variants: [
        {
          id: 'var-hny-500',
          sku: 'BM-DN-HNY-500',
          labelEn: '500g Glass Jar',
          labelBn: '৫০০ গ্রাম কাঁচের বয়াম',
          priceBdt: 780,
          compareAtBdt: 850,
          stock: 42,
          reservedStock: 0,
          weightGrams: 500,
        },
        {
          id: 'var-hny-1000',
          sku: 'BM-DN-HNY-1000',
          labelEn: '1kg Family Jar',
          labelBn: '১ কেজি ফ্যামিলি বয়াম',
          priceBdt: 1480,
          compareAtBdt: 1650,
          stock: 28,
          reservedStock: 0,
          weightGrams: 1000,
        },
      ],
      createdAt: now,
    },
    {
      id: 'prod-mustard-oil',
      slug: 'wood-pressed-ghani-mustard-oil',
      sellerId: 'seller-dhaka-naturals',
      sellerName: 'Dhaka Naturals',
      categorySlug: 'organic-pantry',
      categoryEn: 'Organic Pantry',
      categoryBn: 'অর্গানিক খাদ্য',
      titleEn: 'Wood-Pressed Ghani Mustard Oil',
      titleBn: 'কাঠের ঘানির খাঁটি সরিষার তেল',
      subtitleEn: 'Cold-pressed local Maghi & Rai mustard seeds',
      subtitleBn: 'দেশি মাঘী ও রাই সরিষা থেকে কোল্ড-প্রেসড',
      descriptionEn:
        'Extracted slowly in traditional wooden bullock-style ghani mills in Sirajganj at ambient temperature to preserve sharp pungency and natural antioxidants.',
      descriptionBn:
        'সিরাজগঞ্জের ঐতিহ্যবাহী কাঠের ঘানিতে কম তাপমাত্রায় ভাঙানো খাঁটি সরিষার তেল। প্রাকৃতিক ঝাঁজ ও পুষ্টিগুণ সম্পূর্ণ অটুট।',
      originEn: 'Sirajganj, Bangladesh',
      originBn: 'সিরাজগঞ্জ, বাংলাদেশ',
      imageUrl: '/src/assets/images/prod_mustard_oil_1796528092439.jpg',
      keywords: ['mustard', 'oil', 'tel', 'shorisha', 'sorisha', 'তেল', 'সরিষা', 'ghani'],
      featuredRank: 2,
      active: true,
      variants: [
        {
          id: 'var-oil-500',
          sku: 'BM-DN-OIL-500',
          labelEn: '500ml Amber Bottle',
          labelBn: '৫০০ মিলি অ্যাম্বার বোতল',
          priceBdt: 340,
          stock: 64,
          reservedStock: 0,
          weightGrams: 520,
        },
        {
          id: 'var-oil-1000',
          sku: 'BM-DN-OIL-1000',
          labelEn: '1 Litre Bottle',
          labelBn: '১ লিটার বোতল',
          priceBdt: 640,
          compareAtBdt: 700,
          stock: 35,
          reservedStock: 0,
          weightGrams: 1000,
        },
      ],
      createdAt: now,
    },
    {
      id: 'prod-bengali-books',
      slug: 'classic-bengali-literature-box',
      sellerId: 'seller-bangla-sahitya',
      sellerName: 'Bangla Sahitya Press',
      productType: 'book',
      categorySlug: 'books',
      categoryEn: 'Books & Editions',
      categoryBn: 'বই ও প্রকাশনা',
      titleEn: 'Aranyak & Pather Panchali — Collector Edition',
      titleBn: 'আরণ্যক ও পথের পাঁচালী — সংগ্রাহক সংস্করণ',
      subtitleEn: 'Bibhutibhushan Bandyopadhyay · Printed Hardcover & E-Book',
      subtitleBn: 'বিভূতিভূষণ বন্দ্যোপাধ্যায় · প্রিন্টেড হার্ডকভার ও ই-বুক সংস্করণ',
      descriptionEn:
        'Archival 100gsm off-white acid-free paper with stitched clothbound spines and gilt lettering, plus an optional DRM-free Bengali Unicode E-Book edition (PDF & EPUB) for instant reading.',
      descriptionBn:
        '১০০ জিএসএম অ্যাসিড-মুক্ত অফ-হোয়াইট কাগজে সেলাই বাঁধাই হার্ডকভার সংস্করণ এবং তাৎক্ষণিক পড়ার জন্য ইউনিকোড ই-বুক (PDF ও EPUB) সংস্করণ।',
      originEn: 'Banglabazar, Dhaka',
      originBn: 'বাংলাবাজার, ঢাকা',
      imageUrl: '/src/assets/images/prod_bengali_books_1796528094194.jpg',
      keywords: ['book', 'books', 'boi', 'বই', 'সাহিত্য', 'aranyak', 'ebook', 'rokomari'],
      featuredRank: 3,
      active: true,
      bookMeta: {
        authorName: 'Bibhutibhushan Bandyopadhyay',
        authorNameBn: 'বিভূতিভূষণ বন্দ্যোপাধ্যায়',
        authorSlug: 'bibhutibhushan-bandyopadhyay',
        authorBioEn:
          'One of the foremost chroniclers of rural Bengal and nature in Bengali literature, renowned for Pather Panchali, Aparajito, and Aranyak.',
        authorBioBn:
          'বাংলা সাহিত্যের অন্যতম শ্রেষ্ঠ কথাশিল্পী, যিনি পথের পাঁচালী, অপরাজিত এবং আরণ্যকের মাধ্যমে বাংলার প্রকৃতি ও গ্রামীণ জীবনকে অমর করে গেছেন।',
        publisherName: 'Bangla Sahitya Press',
        publisherNameBn: 'বাংলা সাহিত্য প্রেস',
        publisherSlug: 'bangla-sahitya-press',
        publisherDescEn:
          'Heritage Banglabazar publishing house specializing in stitched hardcover classics and verified Bengali Unicode e-books.',
        publisherDescBn:
          'বাংলাবাজারের ঐতিহ্যবাহী প্রকাশনা প্রতিষ্ঠান, যারা ধ্রুপদী বাংলা সাহিত্যের সংগ্রাহক হার্ডকভার ও ইউনিকোড ই-বুক প্রকাশ করে।',
        isbn: '978-984-9012-41-8',
        pages: 784,
        edition: 'Collector 2026 Edition',
        language: 'বাংলা (Bengali)',
        binding: 'Clothbound Hardcover / E-Book',
        previewPages: [
          {
            title: 'ভূমিকা ও প্রকাশকের কথা',
            content:
              'বাংলার প্রকৃতি, অরণ্য আর মানুষের নিবিড় সম্পর্কের চিরন্তন দলিল এই সংগ্রাহক সংস্করণ। মূল পাণ্ডুলিপির বানানরীতি অক্ষুণ্ণ রেখে আধুনিক পাঠকদের জন্য পরিমার্জিত মুদ্রণ ও ইউনিকোড ই-বুক প্রস্তুত করা হয়েছে।',
          },
          {
            title: 'প্রথম অধ্যায় — আরণ্যকের সূচনা (নমুনা পৃষ্ঠা ১২)',
            content:
              'লবটুলিয়া বইহারের দিগন্তবিস্তৃত কাশবন আর মুক্ত আকাশের নিচে দাঁড়িয়ে সত্যচরণ প্রথম অনুভব করলেন, কলকাতার কোলাহল থেকে বহু দূরে এক নির্জন, মহৎ সৌন্দর্য নিঃশব্দে নিশ্বাস নিচ্ছে। সন্ধ্যা নামার সাথে সাথে বনঝাউয়ের বাতাসে ভেসে আসে বুনো ফুলের গন্ধ।',
          },
          {
            title: 'দ্বিতীয় অধ্যায় — নিশ্চিন্দিপুরের সকাল (নমুনা পৃষ্ঠা ১৯৮)',
            content:
              'হরিহর রায়ের পুরোনো ভিটার বাঁশবাগানের ফাঁক গলে সকালের কাঁচা রোদ উঠোনে এসে পড়েছে। দুর্গা আঁচলে কুড়ানো বুনো আম নিয়ে অপুর হাত ধরে ছুটে চলেছে পুকুরপাড়ের সরু আলপথ ধরে—যেখানে প্রতিটি দিন নতুন বিস্ময়ের মতো খুলে যায়।',
          },
          {
            title: 'সূচিপত্র ও ই-বুক নোট',
            content:
              '১. আরণ্যক (পৃষ্ঠা ১–৩১২) · ২. পথের পাঁচালী (পৃষ্ঠা ৩১৩–৬৪০) · ৩. লেখকের জীবনী ও শব্দটীকা (পৃষ্ঠা ৬৪১–৭৮৪)। ই-বুক সংস্করণে সার্চযোগ্য বাংলা ইউনিকোড ফন্ট ও বুকমার্ক যুক্ত রয়েছে।',
          },
        ],
      },
      digitalMeta: {
        fileFormat: 'PDF + EPUB (Unicode)',
        fileSizeMb: 6.4,
        version: 'Collector e-Ed. 2026',
        compatibility: 'Kindle, Apple Books, Moon+ Reader, Adobe PDF & Mobile',
        licenseType: 'Personal Reading License (DRM-Free)',
        downloadFileName: 'aranyak-pather-panchali-ebook.txt',
      },
      variants: [
        {
          id: 'var-bk-trio',
          sku: 'BM-BS-TRIO',
          labelEn: 'Printed Hardcover (Collector Set)',
          labelBn: 'প্রিন্টেড হার্ডকভার (কালেক্টর সেট)',
          priceBdt: 1350,
          compareAtBdt: 1550,
          stock: 22,
          reservedStock: 0,
          weightGrams: 1400,
          fulfillmentMode: 'physical',
          formatKind: 'printed',
        },
        {
          id: 'var-bk-single',
          sku: 'BM-BS-ARN',
          labelEn: 'Printed Paperback (Aranyak Single)',
          labelBn: 'প্রিন্টেড পেপারব্যাক (আরণ্যক একক)',
          priceBdt: 480,
          compareAtBdt: 540,
          stock: 48,
          reservedStock: 0,
          weightGrams: 450,
          fulfillmentMode: 'physical',
          formatKind: 'printed',
        },
        {
          id: 'var-bk-ebook',
          sku: 'BM-BS-EBK-01',
          labelEn: 'E-Book Edition (PDF + EPUB)',
          labelBn: 'ই-বুক সংস্করণ (PDF + EPUB)',
          priceBdt: 290,
          compareAtBdt: 420,
          stock: 9999,
          reservedStock: 0,
          weightGrams: 0,
          fulfillmentMode: 'digital',
          formatKind: 'ebook',
          unlimitedStock: true,
          fileFormat: 'PDF + EPUB',
          fileSizeMb: 6.4,
          downloadFileName: 'aranyak-pather-panchali-ebook.txt',
        },
      ],
      createdAt: now,
    },
    {
      id: 'prod-book-padma',
      slug: 'padma-nadir-majhi-collector',
      sellerId: 'seller-bangla-sahitya',
      sellerName: 'Bangla Sahitya Press',
      productType: 'book',
      categorySlug: 'books',
      categoryEn: 'Books & Editions',
      categoryBn: 'বই ও প্রকাশনা',
      titleEn: 'Padma Nadir Majhi — Annotated Edition',
      titleBn: 'পদ্মা নদীর মাঝি — টীকাসহ সংস্করণ',
      subtitleEn: 'Manik Bandyopadhyay · Printed Hardcover & Instant E-Book',
      subtitleBn: 'মানিক বন্দ্যোপাধ্যায় · প্রিন্টেড হার্ডকভার ও তাৎক্ষণিক ই-বুক',
      descriptionEn:
        'A landmark realistic Bengali novel depicting the fishermen of Ketupur along the mighty Padma river, available in sewn hardcover and instant-download Unicode e-book.',
      descriptionBn:
        'পদ্মার পাড়ের কেতুপুর গ্রামের জেলেদের সংগ্রামী জীবন নিয়ে রচিত কালজয়ী উপন্যাস। সেলাই বাঁধাই হার্ডকভার ও তাৎক্ষণিক ই-বুক—উভয় ফরম্যাটেই উপলব্ধ।',
      originEn: 'Banglabazar, Dhaka',
      originBn: 'বাংলাবাজার, ঢাকা',
      imageUrl: '/src/assets/images/banner_rokomari_books_1796557206760.jpg',
      keywords: ['book', 'books', 'boi', 'বই', 'পদ্মা', 'মানিক', 'ebook', 'novel'],
      featuredRank: 4,
      active: true,
      bookMeta: {
        authorName: 'Manik Bandyopadhyay',
        authorNameBn: 'মানিক বন্দ্যোপাধ্যায়',
        authorSlug: 'manik-bandyopadhyay',
        authorBioEn:
          'Pioneering Bengali modernist novelist celebrated for psychological depth and social realism in Padma Nadir Majhi and Putul Nacher Itikatha.',
        authorBioBn:
          'আধুনিক বাংলা কথাসাহিত্যের অন্যতম প্রধান রূপকার, পদ্মা নদীর মাঝি ও পুতুল নাচের ইতিকথার অমর স্রষ্টা।',
        publisherName: 'Bangla Sahitya Press',
        publisherNameBn: 'বাংলা সাহিত্য প্রেস',
        publisherSlug: 'bangla-sahitya-press',
        publisherDescEn:
          'Heritage Banglabazar publishing house specializing in stitched hardcover classics and verified Bengali Unicode e-books.',
        publisherDescBn:
          'বাংলাবাজারের ঐতিহ্যবাহী প্রকাশনা প্রতিষ্ঠান, যারা ধ্রুপদী বাংলা সাহিত্যের সংগ্রাহক হার্ডকভার ও ইউনিকোড ই-বুক প্রকাশ করে।',
        isbn: '978-984-9012-88-3',
        pages: 256,
        edition: '14th Print (2026)',
        language: 'বাংলা (Bengali)',
        binding: 'Hardcover / E-Book',
        previewPages: [
          {
            title: 'প্রথম পরিচ্ছেদ — বর্ষার পদ্মা (পৃষ্ঠা ৯)',
            content:
              'বর্ষার মাঝামাঝি পদ্মায় ইলিশ ধরার মরশুম জমে উঠেছে। রাতের অন্ধকারে নদীর বুকে শত শত জেলে নৌকার ছোট ছোট আলোগুলো জোনাকির মতো ভাসতে থাকে, আর কুবের মাঝির দাঁড়ের শব্দে কেটে যায় শান্ত জলরাশি।',
          },
          {
            title: 'দ্বিতীয় পরিচ্ছেদ — কেতুপুরের জেলেপাড়া (পৃষ্ঠা ৪৪)',
            content:
              'নদীর চর জাগে, আবার ভাঙে। তবুও জেলেপাড়ার মানুষের স্বপ্ন থেমে থাকে না। হোসেন মিয়ার ময়না দ্বীপের গল্প শুনে কুবেরের মনে জাগে এক অজানা কৌতূহল ও মুক্তির আকাঙ্ক্ষা।',
          },
          {
            title: 'সম্পাদকের টীকা ও শব্দার্থ',
            content:
              'এই সংস্করণে পদ্মা অববাহিকার আঞ্চলিক জেলে শব্দাবলি, ঐতিহাসিক মানচিত্র এবং বিশ্ববিদ্যালয় পর্যায়ের পাঠকদের জন্য বিশ্লেষণধর্মী পরিশিষ্ট যুক্ত করা হয়েছে।',
          },
        ],
      },
      digitalMeta: {
        fileFormat: 'PDF + EPUB (Unicode)',
        fileSizeMb: 3.1,
        version: '2026 e-Edition',
        compatibility: 'Mobile, Tablet, Kindle, Desktop PDF Reader',
        licenseType: 'Personal Reading License',
        downloadFileName: 'padma-nadir-majhi-ebook.txt',
      },
      variants: [
        {
          id: 'var-padma-hc',
          sku: 'BM-BS-PDM-HC',
          labelEn: 'Printed Hardcover',
          labelBn: 'প্রিন্টেড হার্ডকভার',
          priceBdt: 420,
          compareAtBdt: 500,
          stock: 36,
          reservedStock: 0,
          weightGrams: 390,
          fulfillmentMode: 'physical',
          formatKind: 'printed',
        },
        {
          id: 'var-padma-ebk',
          sku: 'BM-BS-PDM-EBK',
          labelEn: 'E-Book (PDF + EPUB)',
          labelBn: 'ই-বুক (PDF + EPUB)',
          priceBdt: 160,
          compareAtBdt: 240,
          stock: 9999,
          reservedStock: 0,
          weightGrams: 0,
          fulfillmentMode: 'digital',
          formatKind: 'ebook',
          unlimitedStock: true,
          fileFormat: 'PDF + EPUB',
          fileSizeMb: 3.1,
          downloadFileName: 'padma-nadir-majhi-ebook.txt',
        },
      ],
      createdAt: now,
    },
    {
      id: 'prod-book-bela-sheshe',
      slug: 'bela-furabar-age-bangla-edition',
      sellerId: 'seller-bangla-sahitya',
      sellerName: 'Bangla Sahitya Press',
      productType: 'book',
      categorySlug: 'books',
      categoryEn: 'Books & Editions',
      categoryBn: 'বই ও প্রকাশনা',
      titleEn: 'Bela Furabar Age — Self-Reflection & Essays',
      titleBn: 'বেলা ফুরাবার আগে — আত্মউন্নয়ন ও প্রবন্ধ',
      subtitleEn: 'Arif Azad · Somokalin Prokashon · Printed & E-Book',
      subtitleBn: 'আরিফ আজাদ · সমকালীন প্রকাশন · প্রিন্টেড ও ই-বুক',
      descriptionEn:
        'Bestselling Bangladeshi self-reflection book focused on purposeful living, discipline, and mental clarity. Choose between printed paperback or instant digital e-book.',
      descriptionBn:
        'আত্মউন্নয়ন, সময় ব্যবস্থাপনা ও ইতিবাচক জীবনদর্শনের জনপ্রিয় বাংলা বই। প্রিন্টেড পেপারব্যাক অথবা তাৎক্ষণিক ই-বুক—যেকোনো ফরম্যাটে সংগ্রহ করুন।',
      originEn: 'Banglabazar, Dhaka',
      originBn: 'বাংলাবাজার, ঢাকা',
      imageUrl: '/src/assets/images/prod_bengali_books_1796528094194.jpg',
      keywords: ['book', 'books', 'boi', 'বই', 'আত্মউন্নয়ন', 'প্রবন্ধ', 'ebook'],
      featuredRank: 5,
      active: true,
      bookMeta: {
        authorName: 'Arif Azad',
        authorNameBn: 'আরিফ আজাদ',
        authorSlug: 'arif-azad',
        authorBioEn:
          'Contemporary Bangladeshi essayist and bestselling author of motivational and reflective Bengali non-fiction.',
        authorBioBn:
          'সমকালীন বাংলাদেশের জনপ্রিয় প্রাবন্ধিক ও লেখক, যিনি তরুণ প্রজন্মের আত্মউন্নয়ন ও মননশীল প্রবন্ধ রচনায় সুপরিচিত।',
        publisherName: 'Somokalin Prokashon',
        publisherNameBn: 'সমকালীন প্রকাশন',
        publisherSlug: 'somokalin-prokashon',
        publisherDescEn:
          'Modern Dhaka publisher producing crisp contemporary non-fiction, self-development books, and digital reader editions.',
        publisherDescBn:
          'ঢাকার আধুনিক প্রকাশনা সংস্থা, যা সমকালীন প্রবন্ধ, আত্মউন্নয়ন ও ডিজিটাল ই-বুক প্রকাশে অগ্রণী।',
        isbn: '978-984-9421-05-4',
        pages: 208,
        edition: '22nd Print (2026)',
        language: 'বাংলা (Bengali)',
        binding: 'Paperback / E-Book',
        previewPages: [
          {
            title: 'প্রথম অধ্যায় — সময়ের হিসাব (পৃষ্ঠা ১১)',
            content:
              'প্রতিদিনের ছোট ছোট অভ্যাসই একদিন আমাদের জীবনের বড় দিকনির্দেশনা তৈরি করে। ব্যস্ততার ভিড়ে আমরা প্রায়ই ভুলে যাই—বেলা ফুরিয়ে যাওয়ার আগেই নিজের লক্ষ্যকে স্থির করা কতটা জরুরি।',
          },
          {
            title: 'দ্বিতীয় অধ্যায় — মনকে শান্ত রাখার কৌশল (পৃষ্ঠা ৫৮)',
            content:
              'অস্থিরতা দূর করার প্রথম ধাপ হলো অপ্রয়োজনীয় তুলনা বন্ধ করা। নিজের সামর্থ্য ও দৈনন্দিন অগ্রগতির দিকে মনোযোগ দিলে কাজের আনন্দ দ্বিগুণ হয়ে ওঠে।',
          },
        ],
      },
      digitalMeta: {
        fileFormat: 'PDF + EPUB (Unicode)',
        fileSizeMb: 2.4,
        version: '2026 Digital Ed.',
        compatibility: 'Mobile, Tablet, Laptop & E-Readers',
        licenseType: 'Personal Reading License',
        downloadFileName: 'bela-furabar-age-ebook.txt',
      },
      variants: [
        {
          id: 'var-bela-pb',
          sku: 'BM-SP-BLA-PB',
          labelEn: 'Printed Paperback',
          labelBn: 'প্রিন্টেড পেপারব্যাক',
          priceBdt: 360,
          compareAtBdt: 420,
          stock: 64,
          reservedStock: 0,
          weightGrams: 310,
          fulfillmentMode: 'physical',
          formatKind: 'printed',
        },
        {
          id: 'var-bela-ebk',
          sku: 'BM-SP-BLA-EBK',
          labelEn: 'E-Book (PDF + EPUB)',
          labelBn: 'ই-বুক (PDF + EPUB)',
          priceBdt: 140,
          compareAtBdt: 200,
          stock: 9999,
          reservedStock: 0,
          weightGrams: 0,
          fulfillmentMode: 'digital',
          formatKind: 'ebook',
          unlimitedStock: true,
          fileFormat: 'PDF + EPUB',
          fileSizeMb: 2.4,
          downloadFileName: 'bela-furabar-age-ebook.txt',
        },
      ],
      createdAt: now,
    },
    {
      id: 'prod-medjool-dates',
      slug: 'crown-medjool-dates',
      sellerId: 'seller-dhaka-naturals',
      sellerName: 'Dhaka Naturals',
      categorySlug: 'dates-dryfruits',
      categoryEn: 'Dates & Dry Fruits',
      categoryBn: 'খেজুর ও ড্রাই ফ্রুটস',
      titleEn: 'Jumbo Crown Medjool Dates',
      titleBn: 'প্রিমিয়াম জাম্বো মেডজুল খেজুর',
      subtitleEn: 'Soft caramel-flesh Grade-A cold-chain stock',
      subtitleBn: 'গ্রেড-এ কোল্ড-স্টোরেজ সংরক্ষিত নরম ও রসালো খেজুর',
      descriptionEn:
        'Hand-sorted jumbo Medjool dates stored at 4°C in our Dhaka cold room to retain natural moisture, fiber, and caramel richness without glucose glaze.',
      descriptionBn:
        'কৃত্রিম গ্লুকোজ সিরাপ ছাড়াই ৪ ডিগ্রি কোল্ড-চেইনে সংরক্ষিত প্রিমিয়াম গ্রেড-এ মেডজুল খেজুর।',
      originEn: 'Dhaka Cold-Chain Reserve',
      originBn: 'ঢাকা কোল্ড-চেইন সংগ্রহ',
      imageUrl: '/src/assets/images/prod_medjool_dates_1796528093895.jpg',
      keywords: ['dates', 'khejur', 'খেজুর', 'medjool', 'iftar'],
      featuredRank: 4,
      active: true,
      variants: [
        {
          id: 'var-dat-500',
          sku: 'BM-DN-DAT-500',
          labelEn: '500g Gift Box',
          labelBn: '৫০০ গ্রাম গিফট বক্স',
          priceBdt: 920,
          stock: 30,
          reservedStock: 0,
          weightGrams: 500,
        },
        {
          id: 'var-dat-1000',
          sku: 'BM-DN-DAT-1000',
          labelEn: '1kg Family Box',
          labelBn: '১ কেজি ফ্যামিলি বক্স',
          priceBdt: 1750,
          compareAtBdt: 1900,
          stock: 18,
          reservedStock: 0,
          weightGrams: 1000,
        },
      ],
      createdAt: now,
    },
    {
      id: 'prod-sylhet-tea',
      slug: 'sreemangal-orthodox-black-tea',
      sellerId: 'seller-sylhet-botanicals',
      sellerName: 'Sylhet Estate Botanicals',
      categorySlug: 'tea-botanicals',
      categoryEn: 'Tea & Botanicals',
      categoryBn: 'চা ও ভেষজ',
      titleEn: 'Sreemangal Orthodox Whole-Leaf Tea',
      titleBn: 'শ্রীমঙ্গলের অর্থোডক্স পাতা চা',
      subtitleEn: 'Single-estate second-flush hand-rolled leaves',
      subtitleBn: 'সিঙ্গেল-এস্টেট সেকেন্ড-ফ্লাশ হ্যান্ড-রোল্ড চা পাতা',
      descriptionEn:
        'Aromatic whole-leaf orthodox black tea harvested from high-elevation Sreemangal slopes. Clean amber liquor with malty honey finish.',
      descriptionBn:
        'শ্রীমঙ্গলের উঁচু টিলার বাগান থেকে সংগৃহীত সেকেন্ড-ফ্লাশ অর্থোডক্স চা। সোনালি লিকার ও প্রাকৃতিক সুবাসসমৃদ্ধ।',
      originEn: 'Sreemangal, Sylhet',
      originBn: 'শ্রীমঙ্গল, সিলেট',
      imageUrl: '/src/assets/images/prod_sylhet_tea_1796528093371.jpg',
      keywords: ['tea', 'cha', 'চা', 'sylhet', 'sreemangal', 'orthodox'],
      featuredRank: 5,
      active: true,
      variants: [
        {
          id: 'var-tea-250',
          sku: 'BM-SE-TEA-250',
          labelEn: '250g Airtight Canister',
          labelBn: '২৫০ গ্রাম এয়ারটাইট ক্যানিস্টার',
          priceBdt: 520,
          stock: 54,
          reservedStock: 0,
          weightGrams: 250,
        },
      ],
      createdAt: now,
    },
    {
      id: 'prod-bogura-ghee',
      slug: 'bogura-cultured-cow-ghee',
      sellerId: 'seller-dhaka-naturals',
      sellerName: 'Dhaka Naturals',
      categorySlug: 'organic-pantry',
      categoryEn: 'Organic Pantry',
      categoryBn: 'অর্গানিক খাদ্য',
      titleEn: 'Bogura Danadar Cultured Cow Ghee',
      titleBn: 'বগুড়ার দানাদার গাওয়া ঘি',
      subtitleEn: 'Slow-simmered bilona-style cultured butterfat',
      subtitleBn: 'টকদইয়ের মাখন থেকে তৈরি সুগন্ধি দানাদার ঘি',
      descriptionEn:
        'Prepared in small batches using cultured yogurt butter from native Pabna-Bogura dairy cows. Granular texture and rich roasted aroma.',
      descriptionBn:
        'দেশি গরুর দুধের দই থেকে তোলা মাখন জ্বাল দিয়ে তৈরি খাঁটি দানাদার গাওয়া ঘি।',
      originEn: 'Bogura, Bangladesh',
      originBn: 'বগুড়া, বাংলাদেশ',
      imageUrl: '/src/assets/images/prod_bogura_ghee_1796557207974.jpg',
      plateKind: 'ghee',
      keywords: ['ghee', 'ghi', 'ঘি', 'bogura', 'বগুড়া', 'danadar'],
      featuredRank: 6,
      active: true,
      variants: [
        {
          id: 'var-ghe-400',
          sku: 'BM-DN-GHE-400',
          labelEn: '400g Glass Jar',
          labelBn: '৪০০ গ্রাম কাঁচের বয়াম',
          priceBdt: 760,
          stock: 25,
          reservedStock: 0,
          weightGrams: 400,
        },
        {
          id: 'var-ghe-900',
          sku: 'BM-DN-GHE-900',
          labelEn: '900g Jar',
          labelBn: '৯০০ গ্রাম বয়াম',
          priceBdt: 1620,
          compareAtBdt: 1750,
          stock: 14,
          reservedStock: 0,
          weightGrams: 900,
        },
      ],
      createdAt: now,
    },
    {
      id: 'prod-rajshahi-achar',
      slug: 'rajshahi-sun-cured-mango-pickle',
      sellerId: 'seller-sylhet-botanicals',
      sellerName: 'Sylhet Estate Botanicals',
      categorySlug: 'organic-pantry',
      categoryEn: 'Organic Pantry',
      categoryBn: 'অর্গানিক খাদ্য',
      titleEn: 'Rajshahi Sun-Cured Mango Achar',
      titleBn: 'রাজশাহীর রোদে শুকানো আমের আচার',
      subtitleEn: 'Aged in ghani mustard oil & roasted panch phoron',
      subtitleBn: 'খাঁটি সরিষার তেল ও পাঁচফোড়নে রোদে জারিত আচার',
      descriptionEn:
        'Traditional Bangladeshi green Fazli mango slices sun-cured for 14 days in terracotta vats with hand-roasted spices and zero synthetic vinegar.',
      descriptionBn:
        'কাঁচা ফজলি আম রোদে শুকিয়ে ঘানির সরিষার তেল ও ভাজা মসলায় মাটির পাত্রে জারিত ঘরোয়া আচার।',
      originEn: 'Chapainawabganj & Rajshahi',
      originBn: 'চাঁপাইনবাবগঞ্জ ও রাজশাহী',
      imageUrl: '/src/assets/images/prod_mango_achar_1796557208106.jpg',
      plateKind: 'pickle',
      keywords: ['achar', 'pickle', 'mango', 'aam', 'আচার', 'আম', 'rajshahi'],
      featuredRank: 7,
      active: true,
      variants: [
        {
          id: 'var-ach-450',
          sku: 'BM-SE-ACH-450',
          labelEn: '450g Glass Jar',
          labelBn: '৪৫০ গ্রাম কাঁচের বয়াম',
          priceBdt: 420,
          stock: 38,
          reservedStock: 0,
          weightGrams: 450,
        },
      ],
      createdAt: now,
    },
  ];

  // WordPress WXR public XML auto-import removed (HIGH-04: no PII XML artifacts in public/)

  const orders: OrderRecord[] = [
    {
      id: 'ord-seed-1001',
      orderNumber: 'BMDN-2612001',
      idempotencyKey: 'seed-1001',
      customerId: '01715889900',
      customerName: 'Mahmudul Hasan',
      phone: '01715889900',
      email: 'mahmudul.hasan@example.com',
      division: 'Dhaka Metro',
      address: 'House 18, Road 4, Dhanmondi, Dhaka 1205',
      billingAddress: 'Same as shipping address',
      adminNotes: 'First customer and verified Dhanmondi delivery.',
      sourceLabel: 'BahariMart Storefront',
      paymentMethod: 'COD',
      paymentStatus: 'PENDING_COD',
      paidAmountBdt: 0,
      gatewayRef: 'COD-BMDN-2612001',
      subtotalBdt: 1260,
      promoDiscountBdt: 0,
      promoCodeApplied: null,
      deliveryFeeBdt: 60,
      totalPayableBdt: 1320,
      estimatedDays: '1-2 business days',
      timeline: [
        { status: 'PENDING', note: 'Order placed via BahariMart Storefront', at: '2026-12-03T10:15:00.000Z' },
        { status: 'CONFIRMED', note: 'Confirmed by Dhaka Naturals & Bangla Sahitya Press', at: '2026-12-03T11:02:00.000Z' },
        { status: 'SHIPPED', note: 'Dispatched via Pathao Parcel Express', at: '2026-12-04T09:30:00.000Z' },
      ],
      createdAt: '2026-12-03T10:15:00.000Z',
    },
  ];

  const subOrders: SubOrderRecord[] = [
    {
      id: 'sub-seed-1001-a',
      subOrderNumber: 'BMDN-2612001-S1',
      orderId: 'ord-seed-1001',
      orderNumber: 'BMDN-2612001',
      sellerId: 'seller-dhaka-naturals',
      sellerName: 'Dhaka Naturals',
      status: 'SHIPPED',
      subtotalBdt: 780,
      promoShareBdt: 0,
      commissionRatePct: 10,
      commissionAmountBdt: 78,
      netSellerPayoutBdt: 702,
      courierName: 'Pathao Parcel Express',
      trackingCode: 'PTH-482910',
      items: [
        {
          productId: 'prod-sundarbans-honey',
          variantId: 'var-hny-500',
          sku: 'BM-DN-HNY-500',
          titleEn: 'Sundarbans Khalisha Raw Honey',
          titleBn: 'সুন্দরবনের খলিশা চাকের মধু',
          variantLabelEn: '500g Glass Jar',
          variantLabelBn: '৫০০ গ্রাম কাঁচের বয়াম',
          unitPriceBdt: 780,
          quantity: 1,
          lineTotalBdt: 780,
          productType: 'physical',
          fulfillmentMode: 'physical',
          formatKind: 'standard',
          downloadable: false,
        },
      ],
      createdAt: '2026-12-03T10:15:00.000Z',
      updatedAt: '2026-12-04T09:30:00.000Z',
    },
    {
      id: 'sub-seed-1001-b',
      subOrderNumber: 'BMDN-2612001-S2',
      orderId: 'ord-seed-1001',
      orderNumber: 'BMDN-2612001',
      sellerId: 'seller-bangla-sahitya',
      sellerName: 'Bangla Sahitya Press',
      status: 'CONFIRMED',
      subtotalBdt: 480,
      promoShareBdt: 0,
      commissionRatePct: 8,
      commissionAmountBdt: 38,
      netSellerPayoutBdt: 442,
      courierName: 'Pathao Parcel Express',
      trackingCode: 'PTH-482911',
      items: [
        {
          productId: 'prod-bengali-books',
          variantId: 'var-bk-single',
          sku: 'BM-BS-ARN',
          titleEn: 'Bangla Literary Classics — Hardcover Trio',
          titleBn: 'বাংলা ধ্রুপদী সাহিত্য — হার্ডকভার সংগ্রহ',
          variantLabelEn: 'Aranyak Single Edition',
          variantLabelBn: 'আরণ্যক একক সংস্করণ',
          unitPriceBdt: 480,
          quantity: 1,
          lineTotalBdt: 480,
          productType: 'book',
          fulfillmentMode: 'physical',
          formatKind: 'printed',
          downloadable: false,
        },
      ],
      createdAt: '2026-12-03T10:15:00.000Z',
      updatedAt: '2026-12-03T11:05:00.000Z',
    },
  ];

  const settlements: SettlementRecord[] = [
    {
      id: 'stl-seed-1',
      sellerId: 'seller-dhaka-naturals',
      sellerName: 'Dhaka Naturals',
      amountBdt: 12450,
      bankOrWalletRef: 'DBBL-AC-44109',
      status: 'PAID',
      requestedAt: '2026-11-28T08:00:00.000Z',
      paidAt: '2026-11-29T14:20:00.000Z',
    },
  ];

  const relationalDefaults = buildInitialRelationalEntities(products, orders, now);
  const catalogMetaDefaults = buildInitialProductCatalogMeta(products, sellers, now);

  return {
    adminPasswordHash: null,
    sellers,
    sellerCredentials: [],
    customers: relationalDefaults.customers,
    products,
    orders,
    subOrders,
    returns: [],
    settlements,
    tags: relationalDefaults.tags,
    topics: relationalDefaults.topics,
    events: relationalDefaults.events,
    offers: relationalDefaults.offers,
    posts: relationalDefaults.posts,
    pages: relationalDefaults.pages,
    brands: catalogMetaDefaults.brands,
    categories: catalogMetaDefaults.categories,
    attributes: catalogMetaDefaults.attributes,
    sizeGuides: catalogMetaDefaults.sizeGuides,
    reviews: catalogMetaDefaults.reviews,
    wishlists: catalogMetaDefaults.wishlists,
    couriers: buildInitialBangladeshCouriers(now),
    courierInvoiceSettings: buildDefaultCourierInvoiceSettings(now),
    courierDispatches: [],
    courierReturnRequests: [],
    courierPickupRequests: [],
    courierPayments: [],
    paymentGateways: createDefaultPaymentGateways(now),
    taxRules: createDefaultTaxRules(now),
    transactions: [],
    shippingZones: createDefaultShippingZones(),
    studioState: createDefaultStudioState(now),
    mediaLibrary: [],
    comments: [],
    projects: createDefaultProjects(now),
    cmsForms: createDefaultForms(now),
    formSubmissions: [],
    marketingConfig: createDefaultMarketingConfig(now),
    campaigns: [],
    socialPosts: [],
    newsletterSubscribers: [],
    newsletterCampaigns: [],
    seoConfig: createDefaultSeoConfig(now),
    redirections: [],
    telemetryStats: createDefaultTelemetry(now),
    staffUsers: [],
    staffCredentials: [],
    customerCredentials: [],
    roles: createDefaultRoles(now),
    activityLogs: [],
    extensions: createDefaultExtensions(now),
    webhooks: [],
    customCode: createDefaultCustomCode(now),
    licenseKeys: [],
    systemSettings: createDefaultSystemSettings(now),
    flashSalesSeeded: true,
    incompleteCheckouts: [],
    fraudBlocklist: [],
    fraudTrustedPhones: [],
    fraudRules: { ...DEFAULT_FRAUD_RULES },
    bundleOffers: [
      {
        id: 'bnd-pantry-duo',
        titleEn: 'Organic Pantry Saver Duo',
        titleBn: 'অর্গানিক প্যান্ট্রি কম্বো প্যাক',
        badgeText: 'Save 12%',
        productIds: products.filter((p) => p.categorySlug === 'organic-pantry').slice(0, 3).map((p) => p.id),
        minQty: 2,
        discountType: 'PERCENT',
        discountValue: 12,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    jobs: [
      {
        id: 'job-seed-1',
        type: 'REINDEX_PRODUCT_SEARCH',
        idempotencyKey: 'seed:reindex-initial',
        payload: { count: products.length },
        status: 'COMPLETED',
        attempts: 1,
        maxAttempts: 3,
        lockedAt: null,
        lastError: null,
        createdAt: '2026-12-01T09:05:00.000Z',
        updatedAt: '2026-12-01T09:05:01.000Z',
      },
    ],
  };
}

function buildInitialRelationalEntities(
  products: ProductRecord[],
  orders: OrderRecord[],
  now: string
): {
  customers: CustomerRecord[];
  tags: TagRecord[];
  topics: TopicRecord[];
  events: EventRecord[];
  offers: OfferRecord[];
  posts: PostRecord[];
  pages: PageRecord[];
} {
  // Derive relational customers from existing orders without duplicating phones
  const customerByPhone = new Map<string, CustomerRecord>();
  orders.forEach((ord, idx) => {
    const cleanPhone = ord.phone.trim();
    if (!cleanPhone) return;
    let existing = customerByPhone.get(cleanPhone);
    if (!existing) {
      existing = {
        id: `cust-seed-${idx + 1}`,
        name: ord.customerName,
        phone: cleanPhone,
        email: ord.email || '',
        division: ord.division || 'Dhaka Metro',
        address: ord.address || '',
        notes: 'Verified storefront buyer',
        status: 'ACTIVE',
        createdAt: ord.createdAt || now,
        updatedAt: ord.createdAt || now,
      };
      customerByPhone.set(cleanPhone, existing);
    }
    ord.customerId = existing.id;
  });

  const tags: TagRecord[] = [
    {
      id: 'tag-honey',
      slug: 'honey',
      nameBn: 'খাঁটি মধু',
      nameEn: 'Raw Honey',
      descriptionBn: 'সুন্দরবনের প্রাকৃতিক ও অপরিশোধিত মধু সংগ্রহ',
      descriptionEn: 'Single-origin raw wildflower honey from Sundarbans',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tag-organic',
      slug: 'organic',
      nameBn: 'অর্গানিক খাদ্য',
      nameEn: 'Organic Pantry',
      descriptionBn: 'ভেজালমুক্ত গ্রাম-বাংলার খাঁটি খাদ্যপণ্য',
      descriptionEn: 'Authentic village-sourced organic pantry goods',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tag-book',
      slug: 'book',
      nameBn: 'বাংলা সাহিত্য',
      nameEn: 'Classic Literature',
      descriptionBn: 'ধ্রুপদী বাংলা উপন্যাস, সংগ্রাহক সংস্করণ ও ই-বুক',
      descriptionEn: 'Collector Bengali hardcover editions and e-books',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tag-ebook',
      slug: 'ebook',
      nameBn: 'ই-বুক ও পিডিএফ',
      nameEn: 'E-Book & PDF',
      descriptionBn: 'তাৎক্ষণিক ডাউনলোডযোগ্য ই-বুক ও ডিজিটাল সংস্করণ',
      descriptionEn: 'Instant download PDF and EPUB digital editions',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tag-mpo',
      slug: 'mpo',
      nameBn: 'এমপিও ও অফিস ফরম',
      nameEn: 'MPO & Office Forms',
      descriptionBn: 'স্কুল-কলেজ ও অফিসের রেডি-টু-ইউজ এডিটেবল ডকুমেন্ট',
      descriptionEn: 'Editable MS Word and Excel school & office packs',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tag-tea',
      slug: 'tea',
      nameBn: 'শ্রীমঙ্গল চা',
      nameEn: 'Estate Tea',
      descriptionBn: 'সিলেটের বাগান থেকে সরাসরি সংগ্রহকৃত পাতা চা',
      descriptionEn: 'Single-estate Sreemangal orthodox whole-leaf tea',
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Link initial tagIds onto seeded products cleanly
  for (const prod of products) {
    if (!Array.isArray(prod.tagIds)) {
      const matched = tags
        .filter((t) =>
          prod.keywords.some((kw) => normalizeSlug(kw) === t.slug) ||
          (t.slug === 'organic' && prod.categorySlug === 'organic-pantry') ||
          (t.slug === 'book' && prod.productType === 'book') ||
          (t.slug === 'mpo' && prod.productType === 'digital')
        )
        .map((t) => t.id);
      prod.tagIds = matched;
    }
  }

  const offers: OfferRecord[] = [
    {
      id: 'offer-bahari100',
      code: 'BAHARI100',
      titleBn: 'সুপারস্টোর ৳১০০ ছাড়',
      titleEn: '৳100 Off Superstore Orders',
      descriptionBn: '৳১,০০০ বা তার বেশি যেকোনো অর্ডারে তাৎক্ষণিক ৳১০০ ছাড়।',
      descriptionEn: 'Instant ৳100 discount on any order of ৳1,000 or more across BahariMart.',
      discountType: 'FIXED',
      discountValue: 100,
      minOrderBdt: 1000,
      maxDiscountBdt: null,
      appliesToProductType: 'all',
      productIds: [],
      eventId: 'event-organic-superstore',
      startsAt: null,
      endsAt: null,
      usageLimit: 500,
      usageCount: 0,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'offer-boimela15',
      code: 'BOIMELA15',
      titleBn: 'বইমেলায় ১৫% বিশেষ ছাড়',
      titleEn: '15% Off Books & E-Books',
      descriptionBn: 'যেকোনো প্রিন্টেড বই ও ই-বুক অর্ডারে ১৫% ছাড় (সর্বোচ্চ ৳২৫০)।',
      descriptionEn: 'Save 15% on printed books and e-book editions (up to ৳250 discount).',
      discountType: 'PERCENT',
      discountValue: 15,
      minOrderBdt: 350,
      maxDiscountBdt: 250,
      appliesToProductType: 'book',
      productIds: [],
      eventId: 'event-boimela-classic-editions',
      startsAt: null,
      endsAt: null,
      usageLimit: 300,
      usageCount: 0,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const topics: TopicRecord[] = SEED_TOPICS.map((t, idx) => ({
    id: `topic-${t.slug}`,
    slug: t.slug,
    titleBn: t.titleBn,
    titleEn: t.titleEn,
    descBn: t.descBn,
    descEn: t.descEn,
    categorySlugs: [...t.categorySlugs],
    tagIds: tags
      .filter((tg) => t.keywords.some((kw) => normalizeSlug(kw) === tg.slug))
      .map((tg) => tg.id),
    productIds: products
      .filter((p) => t.categorySlugs.includes(p.categorySlug))
      .slice(0, 6)
      .map((p) => p.id),
    featured: idx < 4,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
  }));

  const events: EventRecord[] = SEED_EVENTS.map((ev, idx) => ({
    id: `event-${ev.slug}`,
    slug: ev.slug,
    kickerBn: ev.kickerBn,
    kickerEn: ev.kickerEn,
    titleBn: ev.titleBn,
    titleEn: ev.titleEn,
    descBn: ev.descBn,
    descEn: ev.descEn,
    ctaBn: ev.ctaBn,
    ctaEn: ev.ctaEn,
    dateLabelBn: ev.dateLabelBn,
    dateLabelEn: ev.dateLabelEn,
    startsAt: null,
    endsAt: null,
    image: ev.image,
    imageAlt: ev.imageAlt,
    categorySlugs: [...ev.categorySlugs],
    productIds: products
      .filter((p) => ev.categorySlugs.includes(p.categorySlug))
      .slice(0, 8)
      .map((p) => p.id),
    offerId: idx === 0 ? 'offer-bahari100' : idx === 1 ? 'offer-boimela15' : null,
    featuredOnHero: true,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
  }));

  const seasonalFlash = createSeasonalFlashSeeds(products);
  offers.unshift(...seasonalFlash.offers);
  events.unshift(...seasonalFlash.events);

  const honeyId = products.find((p) => p.id === 'prod-sundarbans-honey')?.id;
  const bookId = products.find((p) => p.id === 'prod-bengali-books')?.id;

  const posts: PostRecord[] = [
    {
      id: 'post-sundarbans-honey-guide',
      slug: 'how-to-identify-pure-sundarbans-khalisha-honey',
      titleBn: 'খাঁটি সুন্দরবনের খলিশা মধু চেনার ৫টি সহজ উপায়',
      titleEn: '5 Practical Ways to Identify Authentic Sundarbans Khalisha Honey',
      excerptBn:
        'মৌয়ালদের সংগ্রহ করা প্রাকৃতিক খলিশা ফুলের মধুর ঘ্রাণ, ঘনত্ব ও সংরক্ষণ পদ্ধতি জানুন।',
      excerptEn:
        'Learn how seasonal floral aroma, viscosity, and cold-straining distinguish real Satkhira Khalisha honey.',
      contentBn:
        'সাতক্ষীরা সংরক্ষিত সুন্দরবন অঞ্চলের খলিশা ফুলের মধু বাংলাদেশের অন্যতম সেরা প্রাকৃতিক মধু। খাঁটি কাঁচা মধু কখনোই অতিরিক্ত তাপে ফোটানো হয় না, ফলে এর প্রাকৃতিক এনজাইম ও হালকা পোলেন অক্ষুণ্ণ থাকে।\n\nসংরক্ষণের ক্ষেত্রে সবসময় শুকনো কাঁচের বয়ামে ঘরের স্বাভাবিক তাপমাত্রায় রাখুন। ফ্রিজে রাখলে খাঁটি মধু জমে দানাদার হয়ে যেতে পারে—যা আসলে বিশুদ্ধতারই স্বাভাবিক লক্ষণ।',
      contentEn:
        'Harvested during the spring Khalisha bloom in Satkhira, authentic Sundarbans honey is cold-strained through muslin without pasteurization so its delicate floral aroma and natural enzymes remain intact.\n\nStore raw honey in a tightly sealed glass jar at room temperature. Mild crystallization over cooler winter months is a natural indicator of unfiltered purity rather than added sugar.',
      authorName: 'BahariMart Editorial Desk',
      coverImage: '/src/assets/images/prod_sundarbans_honey_1796528091648.jpg',
      status: 'PUBLISHED',
      tagIds: ['tag-honey', 'tag-organic'],
      topicIds: ['topic-sundarbans-pantry'],
      relatedProductIds: [honeyId].filter((id): id is string => Boolean(id)),
      publishedAt: '2026-12-02T10:00:00.000Z',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'post-printed-vs-ebook-reading',
      slug: 'printed-hardcover-vs-ebook-editions-guide',
      titleBn: 'প্রিন্টেড সংগ্রাহক সংস্করণ বনাম ই-বুক: কোনটি আপনার জন্য সেরা?',
      titleEn: 'Collector Hardcover vs. Instant E-Book: Choosing Your Reading Format',
      excerptBn:
        'বাহারিমার্ট বই স্টোরে একই বইয়ে প্রিন্টেড ও তাৎক্ষণিক ডাউনলোড ই-বুক ফরম্যাট কীভাবে বেছে নেবেন।',
      excerptEn:
        'How BahariMart Books lets readers switch seamlessly between cloth-bound editions and instant PDF/EPUB downloads.',
      contentBn:
        'ধ্রুপদী বাংলা সাহিত্যের সংগ্রাহক সংস্করণ নিজের বুকশেলফে রাখার আনন্দ আলাদা। অন্যদিকে ভ্রমণ বা গবেষণার সময় তাৎক্ষণিক পড়ার জন্য ই-বুক ফরম্যাট সবচেয়ে সুবিধাজনক।\n\nবাহারিমার্টে প্রতিটি বইয়ের পেইজেই আপনি একটু পড়ে দেখুন (Look Inside) প্রিভিউ পড়ে প্রিন্টেড অথবা ৳০ শিপিংয়ের তাৎক্ষণিক ই-বুক সংস্করণ বেছে নিতে পারবেন।',
      contentEn:
        'Cloth-bound collector editions remain treasured centerpieces for any home library, while instant PDF and EPUB editions make studying and travel reading effortless with zero shipping cost.\n\nEvery BahariMart book page lets you read sample chapters with Look Inside before picking your preferred format.',
      authorName: 'Bangla Sahitya Desk',
      coverImage: '/src/assets/images/banner_rokomari_books_1796557206760.jpg',
      status: 'PUBLISHED',
      tagIds: ['tag-book', 'tag-ebook'],
      topicIds: ['topic-bangla-literature'],
      relatedProductIds: [bookId].filter((id): id is string => Boolean(id)),
      publishedAt: '2026-12-04T12:30:00.000Z',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const pages: PageRecord[] = [
    {
      id: 'page-about-baharimart',
      slug: 'about-us',
      titleBn: 'বাহারিমার্ট সম্পর্কে',
      titleEn: 'About BahariMart',
      subtitleBn: 'বাংলাদেশের নির্ভরযোগ্য তিন-সিস্টেম মাল্টি-ভেন্ডর সুপারস্টোর',
      subtitleEn: 'Bangladesh multi-vendor superstore for Books, Digital Products, and Physical Goods',
      contentBn:
        'বাহারিমার্ট বাংলাদেশের যাচাইকৃত উৎপাদক, প্রকাশনী ও ডিজিটাল ক্রিয়েটরদের সরাসরি ক্রেতাদের সাথে যুক্ত করে। অর্গানিক খাদ্যপণ্য, বাংলা সাহিত্য ও ই-বুক এবং শিক্ষাপ্রতিষ্ঠানের এডিটেবল ডকুমেন্টস—সবই এক প্ল্যাটফর্মে স্বচ্ছ কমিশন ও দ্রুত ডেলিভারিতে পাওয়া যায়।',
      contentEn:
        'BahariMart connects verified Bangladeshi producers, Banglabazar publishers, and digital template creators directly with buyers nationwide. Every physical shipment supports 64-district delivery, while e-books and digital files unlock instantly upon payment.',
      template: 'STANDARD',
      showInFooter: true,
      status: 'PUBLISHED',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'page-delivery-return-policy',
      slug: 'delivery-and-return-policy',
      titleBn: 'ডেলিভারি ও রিটার্ন নীতিমালা',
      titleEn: 'Delivery & 7-Day Happy Return Policy',
      subtitleBn: 'ঢাকা মেট্রো, সারাদেশে হোম ডেলিভারি এবং তাৎক্ষণিক ডিজিটাল ডেলিভারি নির্দেশিকা',
      subtitleEn: 'Transparent shipping rates across 64 districts and instant digital fulfillment rules',
      contentBn:
        'ঢাকা মেট্রোতে হোম ডেলিভারি চার্জ ৳৬০ (১–২ কর্মদিবস), ঢাকা সাব-আর্বানে ৳৯০ এবং সারাদেশে ৳১২০। ৳১,৫০০ বা তার বেশি ফিজিক্যাল অর্ডারে ডেলিভারি সম্পূর্ণ ফ্রি।\n\nই-বুক ও ডিজিটাল প্রোডাক্টে কোনো ডেলিভারি চার্জ নেই—অনলাইন পেমেন্ট সম্পন্ন হওয়ার সাথে সাথেই রিসিট ও অর্ডার ট্র্যাক পেইজে ডাউনলোড লিংক আনলক হয়। ফিজিক্যাল পণ্যে ৭ দিনের সহজ রিটার্ন সুবিধা প্রযোজ্য।',
      contentEn:
        'Physical delivery is ৳60 inside Dhaka Metro (1–2 business days), ৳90 in Dhaka Sub-Urban, and ৳120 nationwide. Orders of ৳1,500 or more qualify for Free Delivery.\n\nE-Books and Digital Products carry ৳0 shipping and unlock immediately on your receipt and Track Order page once online payment is verified. Physical items include a 7-Day Happy Return guarantee.',
      template: 'POLICY',
      showInFooter: true,
      status: 'PUBLISHED',
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    customers: Array.from(customerByPhone.values()),
    tags,
    topics,
    events,
    offers,
    posts,
    pages,
  };
}

function buildInitialProductCatalogMeta(
  products: ProductRecord[],
  sellers: SellerRecord[],
  now: string
): {
  brands: BrandRecord[];
  categories: CategoryRecord[];
  attributes: AttributeRecord[];
  sizeGuides: SizeGuideRecord[];
  reviews: ProductReviewRecord[];
  wishlists: WishlistEntryRecord[];
} {
  const brands: BrandRecord[] = sellers.map((s) => ({
    id: `brand-${s.slug}`,
    slug: s.slug,
    nameEn: s.storeName,
    nameBn: s.storeNameBn || s.storeName,
    descriptionEn: `Official verified brand catalog from ${s.storeName} (${s.city}).`,
    descriptionBn: `${s.storeNameBn || s.storeName} (${s.city}) এর যাচাইকৃত ব্র্যান্ড সংগ্রহ।`,
    logoUrl: null,
    website: '',
    createdAt: s.joinedAt || now,
    updatedAt: now,
  }));

  const brandBySellerName = new Map(brands.map((b) => [b.nameEn.toLowerCase(), b.id]));

  // Derive unique categories from live catalog products without duplicates
  const catMap = new Map<string, CategoryRecord>();
  for (const prod of products) {
    const slug = normalizeSlug(prod.categorySlug);
    if (!slug || catMap.has(slug)) continue;
    catMap.set(slug, {
      id: `cat-${slug}`,
      slug,
      nameEn: prod.categoryEn,
      nameBn: prod.categoryBn || prod.categoryEn,
      parentId: null,
      descriptionEn: `Curated ${prod.categoryEn} catalog on BahariMart.`,
      descriptionBn: `বাহারিমার্টে ${prod.categoryBn || prod.categoryEn} কালেকশন।`,
      imageUrl: prod.imageUrl || null,
      createdAt: now,
      updatedAt: now,
    });
  }
  const categories = Array.from(catMap.values());

  const attributes: AttributeRecord[] = [
    {
      id: 'attr-pack-weight',
      slug: 'pack-weight',
      nameEn: 'Pack Weight',
      nameBn: 'প্যাক ওজন',
      type: 'size',
      terms: [
        { id: 'term-250g', labelEn: '250g', labelBn: '২৫০ গ্রাম', slug: '250g' },
        { id: 'term-500g', labelEn: '500g', labelBn: '৫০০ গ্রাম', slug: '500g' },
        { id: 'term-1kg', labelEn: '1kg', labelBn: '১ কেজি', slug: '1kg' },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'attr-book-binding',
      slug: 'book-binding',
      nameEn: 'Book Binding',
      nameBn: 'বইয়ের বাঁধাই',
      type: 'select',
      terms: [
        { id: 'term-hardcover', labelEn: 'Hardcover', labelBn: 'হার্ডকভার', slug: 'hardcover' },
        { id: 'term-paperback', labelEn: 'Paperback', labelBn: 'পেপারব্যাক', slug: 'paperback' },
        { id: 'term-ebook', labelEn: 'E-Book (PDF + EPUB)', labelBn: 'ই-বুক (PDF + EPUB)', slug: 'ebook' },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'attr-digital-format',
      slug: 'file-format',
      nameEn: 'Digital File Format',
      nameBn: 'ডিজিটাল ফাইল ফরম্যাট',
      type: 'select',
      terms: [
        { id: 'term-docx', labelEn: 'DOCX (Editable)', labelBn: 'MS Word এডিটেবল', slug: 'docx' },
        { id: 'term-xlsx', labelEn: 'XLSX Spreadsheet', labelBn: 'Excel শিট', slug: 'xlsx' },
        { id: 'term-pdf', labelEn: 'Print-Ready PDF', labelBn: 'প্রিন্ট-রেডি PDF', slug: 'pdf' },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'attr-jar-finish',
      slug: 'packaging-finish',
      nameEn: 'Packaging & Color',
      nameBn: 'প্যাকেজিং ধরন',
      type: 'color',
      terms: [
        { id: 'term-amber', labelEn: 'Amber Glass', labelBn: 'অ্যাম্বার কাঁচ', slug: 'amber-glass', swatchColor: '#B45309' },
        { id: 'term-clear', labelEn: 'Clear Glass', labelBn: 'স্বচ্ছ কাঁচ', slug: 'clear-glass', swatchColor: '#E2E8F0' },
        { id: 'term-tin', labelEn: 'Matte Black Tin', labelBn: 'ম্যাট ব্ল্যাক টিন', slug: 'matte-tin', swatchColor: '#1E293B' },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const sizeGuides: SizeGuideRecord[] = [
    {
      id: 'sg-pantry-jars',
      slug: 'pantry-jar-weight-guide',
      titleEn: 'Organic Pantry Jar & Bottle Guide',
      titleBn: 'অর্গানিক খাদ্য বয়াম ও ওজন গাইড',
      unit: 'g',
      categorySlugs: ['organic-pantry', 'dates-dryfruits', 'tea-botanicals'],
      columns: ['Pack Size', 'Net Weight', 'Recommended Usage', 'Shelf Life'],
      rows: [
        ['Small / Trial', '250g – 400g', '1–2 person household (3 weeks)', '12 months'],
        ['Standard Jar', '500g / 500ml', 'Family of 3–4 (1 month)', '12 months'],
        ['Family Pack', '900g – 1kg / 1L', 'Family of 4–6 (2 months)', '12–18 months'],
      ],
      notes: 'Store raw honey, cold-pressed mustard oil, and cultured ghee in a cool, dry place away from direct sunlight.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sg-book-editions',
      slug: 'book-edition-format-guide',
      titleEn: 'Book Print & E-Book Edition Guide',
      titleBn: 'বইয়ের সংস্করণ ও পেপার সাইজ গাইড',
      unit: 'cm',
      categorySlugs: ['books'],
      columns: ['Format', 'Trim Size (cm)', 'Paper / Delivery', 'Weight'],
      rows: [
        ['Collector Hardcover', '14.5 × 22.0 cm', '100gsm off-white acid-free', '450g – 1.4kg'],
        ['Standard Paperback', '13.8 × 21.5 cm', '80gsm book paper', '280g – 450g'],
        ['Unicode E-Book', 'Reflowable PDF + EPUB', 'Instant Download (৳0 shipping)', 'Digital'],
      ],
      notes: 'All printed editions ship in moisture-sealed bubble wrap from Banglabazar, Dhaka.',
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Link relational brandId, attributeIds, sizeGuideId cleanly onto existing products
  for (const prod of products) {
    if (prod.brandId === undefined) {
      prod.brandId = brandBySellerName.get(prod.sellerName.toLowerCase()) ?? null;
    }
    if (!Array.isArray(prod.attributeIds)) {
      const pType = getProductType(prod);
      if (pType === 'book') prod.attributeIds = ['attr-book-binding'];
      else if (pType === 'digital') prod.attributeIds = ['attr-digital-format'];
      else prod.attributeIds = ['attr-pack-weight', 'attr-jar-finish'];
    }
    if (prod.sizeGuideId === undefined) {
      const pType = getProductType(prod);
      if (pType === 'book') prod.sizeGuideId = 'sg-book-editions';
      else if (['organic-pantry', 'dates-dryfruits', 'tea-botanicals'].includes(prod.categorySlug)) {
        prod.sizeGuideId = 'sg-pantry-jars';
      } else {
        prod.sizeGuideId = null;
      }
    }
  }

  const honeyId = products.find((p) => p.id === 'prod-sundarbans-honey')?.id ?? products[0]?.id;
  const oilId = products.find((p) => p.id === 'prod-mustard-oil')?.id ?? products[1]?.id ?? honeyId;
  const bookId = products.find((p) => p.id === 'prod-bengali-books')?.id ?? products[2]?.id ?? honeyId;
  const teaId = products.find((p) => p.id === 'prod-sylhet-tea')?.id ?? honeyId;

  const reviews: ProductReviewRecord[] = [];
  if (honeyId) {
    reviews.push(
      {
        id: 'rev-seed-1',
        productId: honeyId,
        authorName: 'Mahmudul Hasan',
        authorEmail: 'mahmudul@example.com',
        rating: 5,
        comment: 'সাতক্ষীরার খলিশা মধুর ঘ্রাণ একদম অরিজিনাল। প্যাকিংও খুব মজবুত ছিল।',
        status: 'APPROVED',
        verifiedPurchase: true,
        adminReply: 'ধন্যবাদ মাহমুদুল ভাই! আপনার সন্তুষ্টিই আমাদের প্রেরণা।',
        createdAt: '2026-12-05T11:20:00.000Z',
        updatedAt: '2026-12-05T14:00:00.000Z',
      },
      {
        id: 'rev-seed-2',
        productId: honeyId,
        authorName: 'Farzana Akter',
        authorEmail: 'farzana@example.com',
        rating: 5,
        comment: 'দ্বিতীয়বার ১ কেজি বয়াম অর্ডার করলাম। কোনো কৃত্রিম মিষ্টি নেই, একদম খাঁটি।',
        status: 'PENDING',
        verifiedPurchase: true,
        adminReply: '',
        createdAt: '2026-12-10T08:15:00.000Z',
        updatedAt: '2026-12-10T08:15:00.000Z',
      }
    );
  }
  if (bookId) {
    reviews.push(
      {
        id: 'rev-seed-3',
        productId: bookId,
        authorName: 'Tanvir Ahmed',
        authorEmail: 'tanvir@example.com',
        rating: 5,
        comment: 'হার্ডকভার বাঁধাই ও অফ-হোয়াইট কাগজের মান অসাধারণ। সাথে ই-বুক অপশনটাও দারুণ।',
        status: 'APPROVED',
        verifiedPurchase: true,
        adminReply: '',
        createdAt: '2026-12-06T16:40:00.000Z',
        updatedAt: '2026-12-06T16:40:00.000Z',
      }
    );
  }
  if (oilId) {
    reviews.push(
      {
        id: 'rev-seed-4',
        productId: oilId,
        authorName: 'Nadia Rahman',
        authorEmail: 'nadia@example.com',
        rating: 4,
        comment: 'সরিষার তেলের ঝাঁজ খুব ভালো। ডেলিভারি ১ দিন আগেই পেয়েছি।',
        status: 'PENDING',
        verifiedPurchase: true,
        adminReply: '',
        createdAt: '2026-12-11T10:05:00.000Z',
        updatedAt: '2026-12-11T10:05:00.000Z',
      }
    );
  }
  if (teaId) {
    reviews.push(
      {
        id: 'rev-seed-5',
        productId: teaId,
        authorName: 'Kamrul Islam',
        authorEmail: 'kamrul@example.com',
        rating: 5,
        comment: 'শ্রীমঙ্গলের অর্থোডক্স চায়ে দারুণ সুবাস আর লিকার আসে।',
        status: 'APPROVED',
        verifiedPurchase: false,
        adminReply: '',
        createdAt: '2026-12-08T13:10:00.000Z',
        updatedAt: '2026-12-08T13:10:00.000Z',
      }
    );
  }

  const wishlists: WishlistEntryRecord[] = [];
  if (honeyId) {
    wishlists.push(
      {
        id: 'wl-seed-1',
        productId: honeyId,
        sessionKey: 'sess-dhaka-01',
        customerName: 'Mahmudul Hasan',
        customerPhone: '01715889900',
        customerEmail: 'mahmudul@example.com',
        createdAt: '2026-12-09T14:20:00.000Z',
      },
      {
        id: 'wl-seed-2',
        productId: honeyId,
        sessionKey: 'sess-ctg-02',
        customerName: 'Sadia Afrin',
        customerPhone: '01819334455',
        customerEmail: '',
        createdAt: '2026-12-10T17:10:00.000Z',
      }
    );
  }
  if (bookId) {
    wishlists.push({
      id: 'wl-seed-3',
      productId: bookId,
      sessionKey: 'sess-dhaka-03',
      customerName: 'Tanvir Ahmed',
      customerPhone: '01912776655',
      customerEmail: 'tanvir@example.com',
      createdAt: '2026-12-11T09:30:00.000Z',
    });
  }
  if (oilId) {
    wishlists.push({
      id: 'wl-seed-4',
      productId: oilId,
      sessionKey: 'sess-syl-04',
      customerName: 'Nadia Rahman',
      customerPhone: '01755221100',
      customerEmail: '',
      createdAt: '2026-12-11T12:45:00.000Z',
    });
  }

  return {
    brands,
    categories,
    attributes,
    sizeGuides,
    reviews,
    wishlists,
  };
}

export function buildMinimalMasterState(): DatabaseState {
  const seed = buildInitialSeedState();
  const officialSeller =
    seed.sellers.find((s) => s.id === 'seller-baharimart-official') || seed.sellers[0];
  return {
    ...seed,
    sellers: officialSeller ? [officialSeller] : [],
    sellerCredentials: [],
    customers: [],
    customerCredentials: [],
    products: [],
    orders: [],
    subOrders: [],
    transactions: [],
    settlements: [],
    returns: [],
    reviews: [],
    wishlists: [],
    courierDispatches: [],
    courierReturnRequests: [],
    courierPickupRequests: [],
    courierPayments: [],
    campaigns: [],
    socialPosts: [],
    newsletterSubscribers: [],
    newsletterCampaigns: [],
    formSubmissions: [],
    comments: [],
    licenseKeys: [],
    incompleteCheckouts: [],
    jobs: [],
    activityLogs: [],
  };
}

export class CommerceStore {
  public readonly sql: SqlCommerceDatabase;
  private readonly legacyJsonPath: string;
  private state: DatabaseState;
  private cachedRevision = 0;
  private pendingTelemetry: Array<{
    eventType: 'page_view' | 'product_view' | 'search' | 'add_to_cart' | 'checkout_start' | 'purchase';
    path?: string;
    query?: string;
  }> = [];
  private pendingRedirectHits = new Map<string, number>();
  private flushTimer: NodeJS.Timeout | null = null;

  constructor(storage: LocalDiskStorageProvider) {
    this.legacyJsonPath = storage.resolveSafePath('baharimart-db.json');
    const sqlitePath = process.env.SQLITE_DB_PATH?.trim()
      ? path.resolve(process.cwd(), process.env.SQLITE_DB_PATH.trim())
      : storage.resolveSafePath('baharimart.sqlite');
    this.sql = new SqlCommerceDatabase(sqlitePath);
    this.state = this.loadOrMigrate();
    this.cachedRevision = this.sql.getRevision();
    this.flushTimer = setInterval(() => {
      try {
        this.flushBufferedCounters();
      } catch {
        // Non-fatal periodic telemetry flush error
      }
    }, 30_000);
    this.flushTimer.unref();
  }

  public close(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    try {
      this.flushBufferedCounters();
    } catch {
      // Ignore shutdown flush error
    }
    this.sql.close();
  }

  private ensureWxrCatalogSeed(state: DatabaseState): boolean {
    let changed = false;

    if (!state.sellers.some((s) => s.id === 'seller-baharimart-official')) {
      state.sellers.unshift({
        id: 'seller-baharimart-official',
        slug: 'baharimart-official',
        storeName: 'BahariMart Official',
        storeNameBn: 'বাহারি-মার্ট অফিসিয়াল',
        ownerName: 'BahariMart Admin',
        email: 'official@baharimart.com',
        phone: '01700000000',
        city: 'Dhaka',
        commissionRatePct: 0,
        status: 'ACTIVE',
        verified: true,
        joinedAt: '2025-01-01T00:00:00.000Z',
      });
      changed = true;
    }

    const backfillImages: Record<string, string> = {
      'prod-bogura-ghee': '/src/assets/images/prod_bogura_ghee_1796557207974.jpg',
      'prod-rajshahi-achar': '/src/assets/images/prod_mango_achar_1796557208106.jpg',
    };
    for (const prod of state.products) {
      if (!prod.imageUrl && backfillImages[prod.id]) {
        prod.imageUrl = backfillImages[prod.id];
        changed = true;
      }
    }

    const seededReference = buildInitialSeedState();
    const seededById = new Map(seededReference.products.map((p) => [p.id, p]));

    // Ensure the 2 newly curated books exist and prod-bengali-books gets full BookMeta + E-Book variant
    for (const refProd of seededReference.products) {
      const existing = state.products.find((p) => p.id === refProd.id);
      if (!existing && (refProd.id === 'prod-book-padma' || refProd.id === 'prod-book-bela-sheshe')) {
        state.products.splice(3, 0, refProd);
        changed = true;
      } else if (existing && refProd.id === 'prod-bengali-books' && !existing.bookMeta) {
        existing.productType = 'book';
        existing.titleEn = refProd.titleEn;
        existing.titleBn = refProd.titleBn;
        existing.subtitleEn = refProd.subtitleEn;
        existing.subtitleBn = refProd.subtitleBn;
        existing.bookMeta = refProd.bookMeta;
        existing.digitalMeta = refProd.digitalMeta;
        if (!existing.variants.some((v) => v.formatKind === 'ebook')) {
          const ebookVar = refProd.variants.find((v) => v.formatKind === 'ebook');
          if (ebookVar) existing.variants.push(ebookVar);
        }
        changed = true;
      }
    }

    // Backfill productType, metadata & variant fulfillmentMode across ALL persisted products
    for (const prod of state.products) {
      const seeded = seededById.get(prod.id);
      const resolvedType = seeded?.productType ?? getProductType(prod);
      if (prod.productType !== resolvedType) {
        prod.productType = resolvedType;
        changed = true;
      }
      if (resolvedType === 'digital' && !prod.digitalMeta) {
        const format = prod.titleEn.toLowerCase().includes('excel')
          ? 'XLSX + PDF'
          : 'DOCX (Editable) + PDF';
        prod.digitalMeta = {
          fileFormat: format,
          fileSizeMb: 3.8,
          version: 'v2.4 (2026 Updated)',
          compatibility: 'MS Word, MS Excel, Google Docs & PDF Reader',
          licenseType: 'Single School / Office License',
          downloadFileName: sanitizeDownloadFilename(`${prod.slug}.txt`),
          sampleNotes: 'Ready-to-use A4 editable template pack with Bangla Unicode support.',
        };
        prod.originEn = 'Instant Digital Delivery';
        prod.originBn = 'তাৎক্ষণিক ডিজিটাল ডেলিভারি';
        changed = true;
      }
      if (resolvedType === 'physical' && !prod.physicalMeta) {
        prod.physicalMeta = {
          weightLabel: prod.variants[0]?.weightGrams ? `${prod.variants[0].weightGrams}g` : '500g',
          warrantyText: '7-Day Happy Return Policy',
          returnPolicyDays: 7,
        };
        changed = true;
      }
      for (const v of prod.variants) {
        const mode = getVariantFulfillmentMode(prod, v);
        const kind = getVariantFormatKind(prod, v);
        const unlimited = isVariantUnlimitedStock(prod, v);
        if (v.fulfillmentMode !== mode || v.formatKind !== kind || v.unlimitedStock !== unlimited) {
          v.fulfillmentMode = mode;
          v.formatKind = kind;
          v.unlimitedStock = unlimited;
          if (mode === 'digital') {
            v.weightGrams = 0;
            v.stock = Math.max(v.stock, 9999);
            if (!v.downloadFileName) {
              v.downloadFileName = sanitizeDownloadFilename(`${prod.slug}-${v.sku}.txt`);
            }
          }
          changed = true;
        }
      }
    }

    // Public WXR XML seeding removed (HIGH-04: never read PII XML from public/)

    // One-time relational CMS migration for existing DB files (strictly checks !Array.isArray so Admin can delete down to 0 records permanently)
    const needsRelationalMigration =
      !Array.isArray(state.customers) ||
      !Array.isArray(state.tags) ||
      !Array.isArray(state.topics) ||
      !Array.isArray(state.events) ||
      !Array.isArray(state.offers) ||
      !Array.isArray(state.posts) ||
      !Array.isArray(state.pages);

    if (needsRelationalMigration) {
      const defaults = buildInitialRelationalEntities(
        state.products,
        state.orders,
        new Date().toISOString()
      );
      if (!Array.isArray(state.customers)) state.customers = defaults.customers;
      if (!Array.isArray(state.tags)) state.tags = defaults.tags;
      if (!Array.isArray(state.topics)) state.topics = defaults.topics;
      if (!Array.isArray(state.events)) state.events = defaults.events;
      if (!Array.isArray(state.offers)) state.offers = defaults.offers;
      if (!Array.isArray(state.posts)) state.posts = defaults.posts;
      if (!Array.isArray(state.pages)) state.pages = defaults.pages;
      changed = true;
    }

    // One-time relational product catalog metadata migration (brands, categories, attributes, sizeGuides, reviews, wishlists)
    const needsCatalogMetaMigration =
      !Array.isArray(state.brands) ||
      !Array.isArray(state.categories) ||
      !Array.isArray(state.attributes) ||
      !Array.isArray(state.sizeGuides) ||
      !Array.isArray(state.reviews) ||
      !Array.isArray(state.wishlists);

    if (needsCatalogMetaMigration) {
      const metaDefaults = buildInitialProductCatalogMeta(
        state.products,
        state.sellers,
        new Date().toISOString()
      );
      if (!Array.isArray(state.brands)) state.brands = metaDefaults.brands;
      if (!Array.isArray(state.categories)) state.categories = metaDefaults.categories;
      if (!Array.isArray(state.attributes)) state.attributes = metaDefaults.attributes;
      if (!Array.isArray(state.sizeGuides)) state.sizeGuides = metaDefaults.sizeGuides;
      if (!Array.isArray(state.reviews)) state.reviews = metaDefaults.reviews;
      if (!Array.isArray(state.wishlists)) state.wishlists = metaDefaults.wishlists;
      changed = true;
    }

    // One-time Bangladesh couriers & invoice print settings migration
    if (!Array.isArray(state.couriers) || state.couriers.length === 0) {
      state.couriers = buildInitialBangladeshCouriers(new Date().toISOString());
      changed = true;
    }
    if (!state.courierInvoiceSettings || typeof state.courierInvoiceSettings !== 'object') {
      state.courierInvoiceSettings = buildDefaultCourierInvoiceSettings(new Date().toISOString());
      changed = true;
    }
    if (!Array.isArray(state.courierDispatches)) {
      state.courierDispatches = [];
      changed = true;
    }
    if (!Array.isArray(state.courierReturnRequests)) {
      state.courierReturnRequests = [];
      changed = true;
    }
    if (!Array.isArray(state.courierPickupRequests)) {
      state.courierPickupRequests = [];
      changed = true;
    }
    if (!Array.isArray(state.courierPayments)) {
      state.courierPayments = [];
      changed = true;
    }

    // Backfill initial courier dispatches from existing physical orders once so Courier Dashboard starts populated with real store orders
    if (state.courierDispatches.length === 0 && state.orders.length > 0) {
      const physicalOrders = state.orders.filter((o) => o.cartComposition !== 'DIGITAL_ONLY');
      const seededDispatches: CourierDispatchRecord[] = [];
      physicalOrders.forEach((ord, idx) => {
        const sub =
          state.subOrders.find((s) => s.orderId === ord.id && s.fulfillmentType !== 'DIGITAL') ||
          state.subOrders.find((s) => s.orderId === ord.id);
        if (!sub) return;
        const fullAddr = `${ord.address}, ${ord.division}`;
        const codAmount = ord.paymentMethod === 'COD' ? ord.totalPayableBdt : 0;
        const statusMap: Record<string, string> = {
          DELIVERED: 'delivered',
          SHIPPED: 'in_review',
          PACKED: 'pending',
          CONFIRMED: 'pending',
          PENDING: 'pending',
          CANCELLED: 'cancelled',
          REFUNDED: 'cancelled',
        };
        const courierStatus = statusMap[sub.status] || 'in_review';
        const cid = String(323453000 + (physicalOrders.length - idx) * 17);
        seededDispatches.push({
          id: `dsp-seed-${ord.id}`,
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          subOrderId: sub.id,
          subOrderNumber: sub.subOrderNumber,
          courierId: 'courier-steadfast',
          courierSlug: 'steadfast',
          courierName: 'SteadFast Courier',
          consignmentId: cid,
          trackingCode: sub.trackingCode || `STF-${cid}`,
          mode: 'sandbox',
          recipientName: ord.customerName,
          recipientPhone: ord.phone,
          recipientAddress: fullAddr,
          codAmountBdt: codAmount,
          deliveryChargeBdt: estimateBdCourierDeliveryChargeBdt(fullAddr, codAmount, 0),
          settlementStatus: courierStatus === 'delivered' ? 'cleared' : 'pending',
          deliveryType: 0,
          itemDescription: sub.items.map((it) => `${it.titleEn} x${it.quantity}`).join(', ').slice(0, 160),
          totalLot: sub.items.reduce((s, it) => s + it.quantity, 0) || 1,
          note: `Order ${ord.orderNumber}`,
          status: courierStatus,
          lastSyncedAt: null,
          statusHistory: [
            {
              status: courierStatus,
              note: `Imported from BahariMart order ${ord.orderNumber}`,
              at: sub.updatedAt || ord.createdAt,
            },
          ],
          createdAt: ord.createdAt,
          updatedAt: sub.updatedAt || ord.createdAt,
        });
      });
      if (seededDispatches.length > 0) {
        state.courierDispatches = seededDispatches;
        changed = true;
      }
    }

    // Additive enterprise platform module migrations (strictly non-destructive & allows 0-item deletions)
    const nowIso = new Date().toISOString();
    if (!Array.isArray(state.paymentGateways) || state.paymentGateways.length === 0) {
      state.paymentGateways = createDefaultPaymentGateways(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.taxRules)) {
      state.taxRules = createDefaultTaxRules(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.transactions)) {
      state.transactions = [];
      changed = true;
    }
    if (!Array.isArray(state.shippingZones) || state.shippingZones.length === 0) {
      state.shippingZones = createDefaultShippingZones();
      changed = true;
    }
    if (!state.studioState || !state.studioState.draft || !state.studioState.published) {
      state.studioState = createDefaultStudioState(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.mediaLibrary)) {
      state.mediaLibrary = [];
      changed = true;
    }
    if (!Array.isArray(state.comments)) {
      state.comments = [];
      changed = true;
    }
    if (!Array.isArray(state.projects)) {
      state.projects = createDefaultProjects(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.cmsForms)) {
      state.cmsForms = createDefaultForms(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.formSubmissions)) {
      state.formSubmissions = [];
      changed = true;
    }
    if (!state.marketingConfig) {
      state.marketingConfig = createDefaultMarketingConfig(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.campaigns)) {
      state.campaigns = [];
      changed = true;
    }
    if (!Array.isArray(state.socialPosts)) {
      state.socialPosts = [];
      changed = true;
    }
    if (!Array.isArray(state.newsletterSubscribers)) {
      state.newsletterSubscribers = [];
      changed = true;
    }
    if (!Array.isArray(state.newsletterCampaigns)) {
      state.newsletterCampaigns = [];
      changed = true;
    }
    if (!state.seoConfig) {
      state.seoConfig = createDefaultSeoConfig(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.redirections)) {
      state.redirections = [];
      changed = true;
    }
    if (!state.telemetryStats) {
      state.telemetryStats = createDefaultTelemetry(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.staffUsers)) {
      state.staffUsers = [];
      changed = true;
    }
    if (!Array.isArray(state.staffCredentials)) {
      state.staffCredentials = [];
      changed = true;
    }
    if (!Array.isArray(state.customerCredentials)) {
      state.customerCredentials = [];
      changed = true;
    }
    for (const c of state.customers) {
      if (!c.customerCode && c.phone) {
        c.customerCode = c.phone;
        changed = true;
      }
    }
    // Migrate legacy seed order number BM-2026-1001 to vendor-scoped BMDN-2612001 cleanly
    const legacySeedOrder = state.orders.find(
      (o) => o.id === 'ord-seed-1001' && o.orderNumber === 'BM-2026-1001'
    );
    if (legacySeedOrder) {
      legacySeedOrder.orderNumber = 'BMDN-2612001';
      legacySeedOrder.gatewayRef = 'COD-BMDN-2612001';
      legacySeedOrder.customerId = legacySeedOrder.phone;
      for (const s of state.subOrders) {
        if (s.orderId === 'ord-seed-1001') {
          s.orderNumber = 'BMDN-2612001';
          s.subOrderNumber = s.subOrderNumber.replace('BM-2026-1001', 'BMDN-2612001');
        }
      }
      for (const d of state.courierDispatches) {
        if (d.orderId === 'ord-seed-1001' || d.orderNumber === 'BM-2026-1001') {
          d.orderNumber = 'BMDN-2612001';
          if (d.subOrderNumber) {
            d.subOrderNumber = d.subOrderNumber.replace('BM-2026-1001', 'BMDN-2612001');
          }
        }
      }
      for (const tx of state.transactions) {
        if (tx.orderId === 'ord-seed-1001' || tx.orderNumber === 'BM-2026-1001') {
          tx.orderNumber = 'BMDN-2612001';
          tx.txNumber = 'TX-BMDN-2612001';
        }
      }
      changed = true;
    }
    if (!Array.isArray(state.roles) || state.roles.length === 0) {
      state.roles = createDefaultRoles(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.activityLogs)) {
      state.activityLogs = [];
      changed = true;
    }
    if (!Array.isArray(state.extensions) || state.extensions.length === 0) {
      state.extensions = createDefaultExtensions(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.webhooks)) {
      state.webhooks = [];
      changed = true;
    }
    if (!state.customCode) {
      state.customCode = createDefaultCustomCode(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.licenseKeys)) {
      state.licenseKeys = [];
      changed = true;
    }
    if (!state.systemSettings) {
      state.systemSettings = createDefaultSystemSettings(nowIso);
      changed = true;
    }
    if (!Array.isArray(state.incompleteCheckouts)) {
      state.incompleteCheckouts = [];
      changed = true;
    }
    if (!Array.isArray(state.fraudBlocklist)) {
      state.fraudBlocklist = [];
      changed = true;
    }
    if (!Array.isArray(state.fraudTrustedPhones)) {
      state.fraudTrustedPhones = [];
      changed = true;
    }
    if (!state.fraudRules) {
      state.fraudRules = { ...DEFAULT_FRAUD_RULES };
      changed = true;
    } else {
      state.fraudRules = normalizeFraudRules(state.fraudRules);
    }
    if (!Array.isArray(state.bundleOffers)) {
      state.bundleOffers = [];
      changed = true;
    }

    // Backfill transactions & digital licenses once from existing orders if empty
    if (state.transactions.length === 0 && state.orders.length > 0) {
      for (const ord of state.orders) {
        state.transactions.push({
          id: `tx-seed-${ord.id}`,
          txNumber: `TX-${ord.orderNumber}`,
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          gatewayMethod: ord.paymentMethod,
          type: ord.paymentMethod === 'COD' && ord.paymentStatus === 'PENDING_COD' ? 'COD_PENDING' : 'CHARGE',
          amountBdt: ord.totalPayableBdt,
          feeBdt: 0,
          netAmountBdt: ord.totalPayableBdt,
          status:
            ord.paymentStatus === 'REFUNDED'
              ? 'REFUNDED'
              : ord.paymentStatus === 'PAID'
                ? 'CLEARED'
                : 'PENDING',
          reference: ord.gatewayRef,
          note: `Order ${ord.orderNumber} (${ord.paymentMethod})`,
          createdAt: ord.createdAt,
        });
        if (ord.digitalDeliverables && ord.digitalDeliverables.length > 0) {
          for (const d of ord.digitalDeliverables) {
            state.licenseKeys.push({
              id: `lic-seed-${ord.id}-${d.variantId}`,
              keyCode: generateLicenseKeyCode('BM'),
              orderNumber: ord.orderNumber,
              productId: d.productId,
              productTitle: d.titleEn,
              customerPhone: ord.phone,
              customerEmail: ord.email || '',
              status: ord.paymentStatus === 'REFUNDED' ? 'REVOKED' : 'ACTIVE',
              activationsUsed: 0,
              maxActivations: 3,
              issuedAt: ord.createdAt,
              expiresAt: null,
            });
          }
        }
      }
      changed = true;
    }

    if (!state.flashSalesSeeded) {
      const seasonalFlash = createSeasonalFlashSeeds(state.products);
      for (const offer of seasonalFlash.offers) {
        if (!state.offers.some((o) => o.id === offer.id || o.code === offer.code)) {
          state.offers.unshift(offer);
        }
      }
      for (const ev of seasonalFlash.events) {
        if (!state.events.some((e) => e.id === ev.id || e.slug === ev.slug)) {
          state.events.unshift(ev);
        }
      }
      state.flashSalesSeeded = true;
      changed = true;
    }

    // Sync online payment gateway credential availability (fail-closed when unconfigured)
    for (const gw of state.paymentGateways) {
      const configured = isPaymentGatewayConfigured(gw.id);
      if (gw.hasCredentials !== configured) {
        gw.hasCredentials = configured;
        changed = true;
      }
      if (gw.id !== 'COD' && !configured && gw.enabled) {
        gw.enabled = false;
        changed = true;
      }
    }

    return changed;
  }

  /**
   * Loads existing relational SQLite state, or performs a one-time lossless
   * migration from legacy JSON storage (`baharimart-db.json` / `0/baharimart-db.json`),
   * or initializes fresh seed data. Never silently wipes a corrupted SQLite DB.
   */
  private loadOrMigrate(): DatabaseState {
    const isProd = process.env.NODE_ENV === 'production';

    // D03: Hard-block demo data seeding in production to prevent fake GMV/orders/reviews contamination
    if (isProd && process.env.SEED_DEMO_DATA === 'true') {
      throw new Error(
        'FATAL: SEED_DEMO_DATA=true is prohibited in NODE_ENV=production. Remove SEED_DEMO_DATA from production environment.'
      );
    }

    const allowDemoSeed = !isProd && process.env.SEED_DEMO_DATA !== 'false';

    if (this.sql.isInitialized()) {
      const loaded = this.sql.readFullState(() => buildMinimalMasterState());
      if (allowDemoSeed && this.ensureWxrCatalogSeed(loaded)) {
        this.sql.writeFullState(loaded);
      }
      return loaded;
    }

    // Check for legacy JSON data to migrate losslessly (storage dir first, then workspace 0/ only when using default storage)
    const defaultStoragePath = path.resolve(process.cwd(), process.env.STORAGE_DIR || './storage');
    const isDefaultStorage = path.dirname(this.legacyJsonPath) === defaultStoragePath;
    const legacyCandidates = [
      this.legacyJsonPath,
      ...(isDefaultStorage ? [path.resolve(process.cwd(), '0/baharimart-db.json')] : []),
    ];

    for (const candidate of legacyCandidates) {
      if (!fs.existsSync(candidate)) continue;
      const raw = fs.readFileSync(candidate, 'utf8');
      // Fail closed on corrupted legacy JSON rather than silently wiping data
      const parsed = JSON.parse(raw) as DatabaseState;
      if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.sellers)) {
        throw new Error(`Corrupted legacy database file at ${candidate}; refusing silent reset.`);
      }
      if (allowDemoSeed) {
        this.ensureWxrCatalogSeed(parsed);
      }
      this.sql.writeFullState(parsed);
      return this.sql.readFullState(() => buildMinimalMasterState());
    }

    // D03: In production or when SEED_DEMO_DATA=false, bootstrap clean master data only (zero fake orders/reviews/GMV)
    if (!allowDemoSeed) {
      const clean = buildMinimalMasterState();
      this.sql.writeFullState(clean);
      return this.sql.readFullState(() => buildMinimalMasterState());
    }

    const seeded = buildInitialSeedState();
    this.ensureWxrCatalogSeed(seeded);
    this.sql.writeFullState(seeded);
    return this.sql.readFullState(() => buildMinimalMasterState());
  }

  public snapshot(): DatabaseState {
    const liveRevision = this.sql.getRevision();
    if (liveRevision !== this.cachedRevision) {
      this.state = this.sql.readFullState(() => buildMinimalMasterState());
      this.cachedRevision = liveRevision;
    }
    return this.state;
  }

  /**
   * Transactional ACID mutation (A03): acquires SQLite `BEGIN IMMEDIATE`,
   * reloads latest committed state if another instance advanced `store_meta.revision`,
   * mutates an isolated clone, persists atomically, and updates revision before COMMIT.
   * Eliminates cross-instance lost updates and guarantees full rollback on error.
   */
  public mutate<T>(fn: (draft: DatabaseState) => T): T {
    return this.mutateWithSqlHook(fn);
  }

  /**
   * Single-transaction ACID mutation with post-write SQL hook (Regression A / B01 / B02):
   * Runs `fn(draft)`, persists relational state via `writeFullState(draft)`, AND executes
   * `afterWriteInTx(result, draft)` INSIDE the exact same SQLite `BEGIN IMMEDIATE` transaction.
   * If `afterWriteInTx` throws (e.g., idempotency/reservation/payment-intent/outbox failure),
   * SQLite rolls back the entire transaction and in-memory `this.state` remains untouched.
   */
  public mutateWithSqlHook<T>(
    fn: (draft: DatabaseState) => T,
    afterWriteInTx?: (result: T, draft: DatabaseState) => void
  ): T {
    return this.sql.inTransaction(() => {
      const liveRevision = this.sql.getRevision();
      if (liveRevision !== this.cachedRevision) {
        this.state = this.sql.readFullState(() => buildMinimalMasterState());
        this.cachedRevision = liveRevision;
      }
      const draft = structuredClone(this.state);
      const result = fn(draft);
      this.sql.writeFullState(draft);
      if (afterWriteInTx) {
        afterWriteInTx(result, draft);
      }
      this.state = draft;
      this.cachedRevision = this.sql.getRevision();
      return result;
    });
  }

  /**
   * Releases expired ACTIVE stock reservations for unpaid PAYMENT_PENDING orders (B13).
   */
  public releaseExpiredReservations(nowIso = new Date().toISOString()): {
    releasedOrders: number;
    releasedLines: number;
  } {
    const expired = this.sql.listExpiredActiveReservations(nowIso);
    if (expired.length === 0) {
      return { releasedOrders: 0, releasedLines: 0 };
    }
    const orderIds = Array.from(new Set(expired.map((r) => r.orderId)));
    let releasedOrders = 0;
    let releasedLines = 0;
    this.mutate((draft) => {
      for (const orderId of orderIds) {
        const order = draft.orders.find((o) => o.id === orderId);
        const orderReservations = expired.filter((r) => r.orderId === orderId);
        if (!order || order.paymentStatus !== 'PAYMENT_PENDING') {
          this.sql.updateOrderReservationsStatus(orderId, 'CONSUMED');
          continue;
        }
        for (const resLine of orderReservations) {
          const prod = draft.products.find((p) => p.id === resLine.productId);
          const variant = prod?.variants.find((v) => v.id === resLine.variantId);
          if (variant) {
            variant.reservedStock = Math.max(0, variant.reservedStock - resLine.quantity);
          }
          releasedLines += 1;
        }
        order.paymentStatus = 'FAILED';
        order.timeline.push({
          status: 'PAYMENT_EXPIRED',
          note: 'Unpaid payment reservation expired; held inventory released.',
          at: nowIso,
        });
        for (const sub of draft.subOrders) {
          if (sub.orderId === order.id && sub.status === 'PENDING') {
            sub.status = 'CANCELLED';
            sub.updatedAt = nowIso;
          }
        }
        this.sql.updateOrderReservationsStatus(orderId, 'EXPIRED');
        releasedOrders += 1;
      }
    });
    return { releasedOrders, releasedLines };
  }

  /**
   * Buffered telemetry recording — avoids per-request synchronous disk writes (HIGH-11).
   */
  public recordTelemetryBuffered(
    eventType: 'page_view' | 'product_view' | 'search' | 'add_to_cart' | 'checkout_start' | 'purchase',
    _pathStr?: string,
    queryStr?: string
  ): void {
    if (this.pendingTelemetry.length < 2000) {
      this.pendingTelemetry.push({ eventType, query: queryStr });
    }
    const t = this.state.telemetryStats;
    const todayKey = new Date().toISOString().slice(0, 10);
    let dayRow = t.dailyTraffic.find((d) => d.dateKey === todayKey);
    if (!dayRow) {
      dayRow = { dateKey: todayKey, views: 0, searches: 0, orders: 0 };
      t.dailyTraffic.push(dayRow);
      if (t.dailyTraffic.length > 30) t.dailyTraffic.shift();
    }
    if (eventType === 'page_view') {
      t.pageViews += 1;
      dayRow.views += 1;
    } else if (eventType === 'product_view') {
      t.productViews += 1;
      dayRow.views += 1;
    } else if (eventType === 'add_to_cart') {
      t.addToCartCount += 1;
    } else if (eventType === 'checkout_start') {
      t.checkoutStarts += 1;
    } else if (eventType === 'purchase') {
      dayRow.orders += 1;
    } else if (eventType === 'search' && queryStr && queryStr.trim().length >= 2) {
      dayRow.searches += 1;
      const cleanQ = queryStr.trim().toLowerCase().slice(0, 80);
      const existingQ = t.topSearchQueries.find((q) => q.query === cleanQ);
      if (existingQ) {
        existingQ.count += 1;
        existingQ.lastSearchedAt = new Date().toISOString();
      } else {
        t.topSearchQueries.push({
          query: cleanQ,
          count: 1,
          lastSearchedAt: new Date().toISOString(),
        });
      }
      t.topSearchQueries.sort((a, b) => b.count - a.count);
      if (t.topSearchQueries.length > 25) t.topSearchQueries.length = 25;
    }
    t.updatedAt = new Date().toISOString();
  }

  public recordRedirectHitBuffered(redirectId: string): void {
    const target = this.state.redirections.find((r) => r.id === redirectId);
    if (target) {
      target.hits += 1;
      this.pendingRedirectHits.set(redirectId, (this.pendingRedirectHits.get(redirectId) ?? 0) + 1);
    }
  }

  public flushBufferedCounters(): void {
    if (this.pendingTelemetry.length === 0 && this.pendingRedirectHits.size === 0) return;
    const batch = this.pendingTelemetry.splice(0, this.pendingTelemetry.length);
    const redirectBatch = new Map(this.pendingRedirectHits);
    this.pendingRedirectHits.clear();
    // E09: Lightweight row-level persistence — NEVER rewrite full commerce snapshot on telemetry flush
    this.sql.appendTelemetryEventsBatch(batch);
    this.sql.applyRedirectHitDeltas(redirectBatch);
    this.sql.persistTelemetrySummaryOnly(this.state.telemetryStats);
  }

  public appendAuditLog(entry: {
    id: string;
    actorId?: string;
    actorName: string;
    actorRole: string;
    action: string;
    resource: string;
    resourceId?: string;
    outcome?: 'SUCCESS' | 'FAILURE' | 'DENIED';
    ip?: string;
    summary: string;
    metadata?: Record<string, unknown>;
    at: string;
  }): void {
    this.sql.appendAuditLog(entry);
    this.state.activityLogs.unshift({
      id: entry.id,
      actorName: entry.actorName,
      actorRole: entry.actorRole,
      action: entry.action,
      resource: entry.resource,
      resourceId: entry.resourceId,
      summary: entry.summary,
      at: entry.at,
    });
    if (this.state.activityLogs.length > 500) {
      this.state.activityLogs.length = 500;
    }
  }

  public claimPendingJobsAtomically(maxJobs = 10): BackgroundJobRecord[] {
    const claimed = this.sql.claimPendingJobsAtomically(maxJobs);
    if (claimed.length > 0) {
      const byId = new Map(claimed.map((j) => [j.id, j]));
      this.state.jobs = this.state.jobs.map((j) => byId.get(j.id) ?? j);
    }
    return claimed;
  }

  public finalizeJobStatus(
    jobId: string,
    status: 'COMPLETED' | 'FAILED',
    lastError: string | null
  ): void {
    this.sql.finalizeJobStatus(jobId, status, lastError);
    const target = this.state.jobs.find((j) => j.id === jobId);
    if (target) {
      target.status = status;
      target.lockedAt = null;
      target.lastError = lastError;
      target.updatedAt = new Date().toISOString();
    }
  }

  public replaceSnapshot(nextRaw: Partial<DatabaseState>): DatabaseState {
    // Strictly preserve ALL credentials, RBAC, webhooks, customCode, couriers, and security settings (HIGH-03)
    const preservedAdminHash = this.state.adminPasswordHash;
    const preservedSellerCreds = this.state.sellerCredentials;
    const preservedStaffCreds = this.state.staffCredentials;
    const preservedCustomerCreds = this.state.customerCredentials;
    const preservedStaffUsers = this.state.staffUsers;
    const preservedRoles = this.state.roles;
    const preservedWebhooks = this.state.webhooks;
    const preservedCustomCode = this.state.customCode;
    const preservedCouriers = this.state.couriers;
    const preservedSystemSettings = this.state.systemSettings;

    const sanitizedNext = { ...nextRaw } as Record<string, unknown>;
    delete sanitizedNext.adminPasswordHash;
    delete sanitizedNext.sellerCredentials;
    delete sanitizedNext.staffCredentials;
    delete sanitizedNext.customerCredentials;
    delete sanitizedNext.staffUsers;
    delete sanitizedNext.roles;
    delete sanitizedNext.webhooks;
    delete sanitizedNext.customCode;
    delete sanitizedNext.couriers;
    delete sanitizedNext.systemSettings;

    // F02: Restore merges onto minimal master state (never resurrecting deleted demo products/orders)
    const merged = {
      ...buildMinimalMasterState(),
      ...sanitizedNext,
      adminPasswordHash: preservedAdminHash,
      sellerCredentials: preservedSellerCreds,
      staffCredentials: preservedStaffCreds,
      customerCredentials: preservedCustomerCreds,
      staffUsers: preservedStaffUsers,
      roles: preservedRoles,
      webhooks: preservedWebhooks,
      customCode: preservedCustomCode,
      couriers: preservedCouriers,
      systemSettings: preservedSystemSettings,
    } as DatabaseState;

    this.sql.writeFullState(merged);
    this.state = merged;
    this.cachedRevision = this.sql.getRevision();
    return this.state;
  }
}
