import type {
  BangladeshDivision,
  CartComposition,
  CheckoutQuoteResult,
  DigitalDeliverableRecord,
  FulfillmentMode,
  OrderStatus,
  PaymentMethod,
  ProductRecord,
  ProductType,
  SellerRecord,
  VariantFormatKind,
} from '../shared/commerce';
import type {
  CustomerRecord,
  EventRecord,
  OfferRecord,
  PageRecord,
  PostRecord,
  PublicCmsPayload,
  TagRecord,
  TopicRecord,
} from '../shared/cms';
import type {
  AttributeRecord,
  BrandRecord,
  CategoryRecord,
  ProductReviewRecord,
  SizeGuideRecord,
  WishlistEntryRecord,
} from '../shared/productCatalogMeta';
import type {
  CourierDispatchRecord,
  CourierEnvironment,
  CourierInvoiceSettings,
  CourierProviderType,
  CourierPublicView,
} from '../shared/courierIntegrations';
import type {
  CourierPaymentRecord,
  CourierPickupRequestRecord,
  CourierPoliceStationRecord,
  CourierReturnRequestRecord,
  SteadfastCreateParcelInput,
} from '../shared/courierDashboard';
import type {
  ActivityLogRecord,
  AdminPrincipalProfile,
  AdminSessionView,
  DigitalLicenseKeyRecord,
  FinancialTransactionRecord,
  PaymentGatewayConfig,
  RoleRecord,
  ShippingZoneRecord,
  StaffUserRecord,
  TaxRuleRecord,
} from '../shared/financeAndAccess';
import type { StudioConfig, StudioState } from '../shared/storefrontStudio';
import type {
  AdCampaignRecord,
  MarketingConfig,
  NewsletterCampaignRecord,
  NewsletterSubscriberRecord,
  RedirectionRule,
  SeoConfig,
  SocialPublishRecord,
} from '../shared/seoAndMarketing';
import type {
  BrandingSettings,
  CommentRecord,
  CustomCodeConfig,
  ExtensionRecord,
  FormDefinition,
  FormSubmissionRecord,
  MediaAssetRecord,
  ProjectRecord,
  SystemSettings,
  TelemetryStats,
  WebhookEndpointRecord,
} from '../shared/contentAndSystem';
import type {
  BundleOfferRecord,
  FraudBlocklistEntry,
  FraudRuleConfig,
  FraudTrustedPhone,
  IncompleteCheckoutRecord,
  PhoneRiskReport,
} from '../shared/fraudRisk';

export type WorkspaceView = 'storefront' | 'track' | 'seller' | 'admin';

export interface CartLine {
  product: ProductRecord;
  variantId: string;
  quantity: number;
  unavailable?: boolean;
  unavailableReason?: string;
}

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
  items: Array<{
    productId: string;
    variantId: string;
    sku: string;
    titleEn: string;
    titleBn: string;
    variantLabelEn: string;
    variantLabelBn: string;
    unitPriceBdt: number;
    quantity: number;
    lineTotalBdt: number;
    productType?: ProductType;
    fulfillmentMode?: FulfillmentMode;
    formatKind?: VariantFormatKind;
    downloadable?: boolean;
    fileFormat?: string;
    fileSizeMb?: number;
    downloadFileName?: string;
  }>;
  deliveredAt?: string | null;
  codCollectedBdt?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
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
  trackingToken?: string;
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

export interface BackgroundJobRecord {
  id: string;
  type: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SellerOverviewPayload {
  seller: SellerRecord;
  metrics: {
    activeSkus: number;
    pendingOrders: number;
    grossSalesBdt: number;
    totalCommissionBdt: number;
    availableBalanceBdt: number;
  };
  products: ProductRecord[];
  subOrders: SubOrderRecord[];
  settlements: SettlementRecord[];
}

export interface AdminOverviewPayload {
  metrics: {
    gmvBdt: number;
    commissionRevenueBdt: number;
    activeVendors: number;
    totalProducts: number;
    totalOrders: number;
    pendingReturns: number;
    pendingJobs: number;
  };
  products: ProductRecord[];
  sellers: SellerRecord[];
  customers: CustomerRecord[];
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
  couriers: CourierPublicView[];
  courierInvoiceSettings: CourierInvoiceSettings;
  courierDispatches: CourierDispatchRecord[];
  courierReturnRequests?: CourierReturnRequestRecord[];
  courierPickupRequests?: CourierPickupRequestRecord[];
  courierPayments?: CourierPaymentRecord[];
  paymentGateways?: PaymentGatewayConfig[];
  taxRules?: TaxRuleRecord[];
  transactions?: FinancialTransactionRecord[];
  shippingZones?: ShippingZoneRecord[];
  studioState?: StudioState;
  mediaLibrary?: MediaAssetRecord[];
  comments?: CommentRecord[];
  projects?: ProjectRecord[];
  cmsForms?: FormDefinition[];
  formSubmissions?: FormSubmissionRecord[];
  marketingConfig?: MarketingConfig;
  campaigns?: AdCampaignRecord[];
  socialPosts?: SocialPublishRecord[];
  newsletterSubscribers?: NewsletterSubscriberRecord[];
  newsletterCampaigns?: NewsletterCampaignRecord[];
  seoConfig?: SeoConfig;
  redirections?: RedirectionRule[];
  telemetryStats?: TelemetryStats;
  staffUsers?: StaffUserRecord[];
  roles?: RoleRecord[];
  activityLogs?: ActivityLogRecord[];
  extensions?: ExtensionRecord[];
  webhooks?: WebhookEndpointRecord[];
  customCode?: CustomCodeConfig;
  licenseKeys?: DigitalLicenseKeyRecord[];
  systemSettings?: SystemSettings;
  branding?: BrandingSettings;
  currentPrincipal?: AdminPrincipalProfile;
  incompleteCheckouts?: IncompleteCheckoutRecord[];
  fraudBlocklist?: FraudBlocklistEntry[];
  fraudTrustedPhones?: FraudTrustedPhone[];
  fraudRules?: FraudRuleConfig;
  bundleOffers?: BundleOfferRecord[];
  jobs: BackgroundJobRecord[];
  cacheStats: { entries: number; hits: number; misses: number };
}

export type {
  ActivityLogRecord,
  AdCampaignRecord,
  AdminPrincipalProfile,
  AdminSessionView,
  AttributeRecord,
  BrandingSettings,
  BrandRecord,
  CategoryRecord,
  CheckoutQuoteResult,
  CommentRecord,
  CourierDispatchRecord,
  CourierEnvironment,
  CourierInvoiceSettings,
  CourierPaymentRecord,
  CourierPickupRequestRecord,
  CourierPoliceStationRecord,
  CourierProviderType,
  CourierPublicView,
  CourierReturnRequestRecord,
  CustomCodeConfig,
  CustomerRecord,
  DigitalLicenseKeyRecord,
  EventRecord,
  ExtensionRecord,
  FinancialTransactionRecord,
  FormDefinition,
  FormSubmissionRecord,
  MarketingConfig,
  MediaAssetRecord,
  NewsletterCampaignRecord,
  NewsletterSubscriberRecord,
  OfferRecord,
  PageRecord,
  PaymentGatewayConfig,
  PostRecord,
  ProductRecord,
  ProductReviewRecord,
  ProjectRecord,
  PublicCmsPayload,
  RedirectionRule,
  RoleRecord,
  SellerRecord,
  SeoConfig,
  ShippingZoneRecord,
  SizeGuideRecord,
  SocialPublishRecord,
  StaffUserRecord,
  SteadfastCreateParcelInput,
  StudioConfig,
  StudioState,
  SystemSettings,
  TagRecord,
  TaxRuleRecord,
  TelemetryStats,
  TopicRecord,
  WebhookEndpointRecord,
  WishlistEntryRecord,
  BundleOfferRecord,
  FraudBlocklistEntry,
  FraudRuleConfig,
  FraudTrustedPhone,
  IncompleteCheckoutRecord,
  PhoneRiskReport,
};
