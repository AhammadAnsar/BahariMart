import type {
  ActivityLogRecord,
  AdCampaignRecord,
  AdminOverviewPayload,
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
  CustomerRecord,
  CustomCodeConfig,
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
  OrderRecord,
  PageRecord,
  PaymentGatewayConfig,
  PostRecord,
  ProductRecord,
  ProductReviewRecord,
  ProjectRecord,
  PublicCmsPayload,
  RedirectionRule,
  ReturnRequestRecord,
  RoleRecord,
  SellerOverviewPayload,
  SellerRecord,
  SeoConfig,
  SettlementRecord,
  ShippingZoneRecord,
  SizeGuideRecord,
  SocialPublishRecord,
  StaffUserRecord,
  SteadfastCreateParcelInput,
  StudioConfig,
  StudioState,
  SubOrderRecord,
  SystemSettings,
  TagRecord,
  TaxRuleRecord,
  TopicRecord,
  WebhookEndpointRecord,
  WishlistEntryRecord,
} from '../types/commerce';
import type {
  CartItemInput,
  OrderStatus,
  PaymentMethod,
  ProductLandingConfig,
  ProductPageLayout,
  ProductType,
} from '../shared/commerce';
import type { BdAddressSelection, BdGeoOption } from '../shared/bdAddress';
import type { CheckoutCustomerAutofillProfile } from '../shared/customerAutofill';
import type { PermissionKey } from '../shared/financeAndAccess';
import type { SeoAuditReport } from '../shared/seoAndMarketing';
import type { InvoiceRecordView } from '../shared/invoiceManagement';
import type {
  BundleOfferRecord,
  FraudBlocklistEntry,
  FraudRuleConfig,
  FraudTrustedPhone,
  IncompleteCheckoutRecord,
  PhoneRiskReport,
} from '../shared/fraudRisk';

export interface CreateTypedProductPayload {
  productType: ProductType;
  titleEn: string;
  titleBn?: string;
  subtitleEn?: string;
  subtitleBn?: string;
  descriptionEn?: string;
  descriptionBn?: string;
  categorySlug?: string;
  originEn?: string;
  variantLabelEn?: string;
  priceBdt: number;
  stock?: number;
  weightGrams?: number;
  sku?: string;
  sellerId?: string;
  brandId?: string | null;
  sizeGuideId?: string | null;
  attributeIds?: string[];
  authorName?: string;
  authorNameBn?: string;
  publisherName?: string;
  publisherNameBn?: string;
  isbn?: string;
  pages?: number;
  edition?: string;
  binding?: string;
  includeEbook?: boolean;
  ebookPriceBdt?: number;
  previewExcerpt?: string;
  fileFormat?: string;
  fileSizeMb?: number;
  version?: string;
  compatibility?: string;
  licenseType?: string;
  downloadFileName?: string;
  sampleNotes?: string;
  pageLayout?: ProductPageLayout;
  landingConfig?: ProductLandingConfig;
}

// Session tokens are held strictly in JS memory (never localStorage or sessionStorage)
let sellerBearerToken: string | null = null;
let adminBearerToken: string | null = null;
let customerBearerToken: string | null = null;

// In-memory cache for static Bangladesh administrative geo lookups
const geoCache = new Map<string, BdGeoOption[]>();

export function setSellerToken(token: string | null) {
  sellerBearerToken = token;
}

export function getSellerToken(): string | null {
  return sellerBearerToken;
}

export function setAdminToken(token: string | null) {
  adminBearerToken = token;
}

export function getAdminToken(): string | null {
  return adminBearerToken;
}

export function setCustomerToken(token: string | null) {
  customerBearerToken = token;
}

export function getCustomerToken(): string | null {
  return customerBearerToken;
}

export class ApiRequestError extends Error {
  status: number;
  requiresOtp?: boolean;
  mfaRequired?: boolean;

  constructor(
    message: string,
    status: number,
    meta?: { requiresOtp?: boolean; mfaRequired?: boolean }
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.requiresOtp = meta?.requiresOtp;
    this.mfaRequired = meta?.mfaRequired;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { cache: 'no-store', ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    requiresOtp?: boolean;
    mfaRequired?: boolean;
  };
  if (!res.ok) {
    throw new ApiRequestError(data.error || `Request failed (${res.status})`, res.status, {
      requiresOtp: data.requiresOtp,
      mfaRequired: data.mfaRequired,
    });
  }
  return data;
}

export const api = {
  // Public Catalog
  getProducts(
    params: {
      q?: string;
      category?: string;
      productType?: string;
      brandId?: string;
      brandSlug?: string;
      sellerId?: string;
      sellerSlug?: string;
      authorSlug?: string;
      publisherSlug?: string;
      tagSlug?: string;
      topicSlug?: string;
      eventSlug?: string;
      attributeIds?: string[];
      attributeFilters?: Record<string, string[]>;
      minPrice?: number;
      maxPrice?: number;
      minRating?: number;
      minDiscountPct?: number;
      sort?: string;
      inStock?: boolean;
      includeFacets?: boolean;
      page?: number;
      limit?: number;
    },
    signal?: AbortSignal
  ) {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.productType && params.productType !== 'all') qs.set('productType', params.productType);
    if (params.brandId && params.brandId !== 'all') qs.set('brandId', params.brandId);
    if (params.brandSlug) qs.set('brandSlug', params.brandSlug);
    if (params.sellerId && params.sellerId !== 'all') qs.set('sellerId', params.sellerId);
    if (params.sellerSlug) qs.set('sellerSlug', params.sellerSlug);
    if (params.authorSlug) qs.set('authorSlug', params.authorSlug);
    if (params.publisherSlug) qs.set('publisherSlug', params.publisherSlug);
    if (params.tagSlug) qs.set('tagSlug', params.tagSlug);
    if (params.topicSlug) qs.set('topicSlug', params.topicSlug);
    if (params.eventSlug) qs.set('eventSlug', params.eventSlug);
    if (params.attributeIds && params.attributeIds.length > 0) {
      qs.set('attributeIds', params.attributeIds.join(','));
    }
    if (params.attributeFilters && Object.keys(params.attributeFilters).length > 0) {
      qs.set('attrs', JSON.stringify(params.attributeFilters));
    }
    if (typeof params.minPrice === 'number' && params.minPrice > 0) {
      qs.set('minPrice', String(params.minPrice));
    }
    if (typeof params.maxPrice === 'number' && params.maxPrice > 0) {
      qs.set('maxPrice', String(params.maxPrice));
    }
    if (typeof params.minRating === 'number' && params.minRating > 0) {
      qs.set('minRating', String(params.minRating));
    }
    if (typeof params.minDiscountPct === 'number' && params.minDiscountPct > 0) {
      qs.set('minDiscountPct', String(params.minDiscountPct));
    }
    if (params.sort) qs.set('sort', params.sort);
    if (params.inStock) qs.set('inStock', 'true');
    if (params.includeFacets) qs.set('includeFacets', 'true');
    if (params.page && params.page > 1) qs.set('page', String(params.page));
    qs.set('limit', String(params.limit ?? 60));
    return requestJson<import('../shared/catalogDiscovery').CatalogQueryResult>(
      `/api/v1/catalog/products?${qs.toString()}`,
      signal ? { signal } : {}
    );
  },

  autocompleteCatalog(q: string, limit = 6, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    qs.set('q', q);
    qs.set('limit', String(limit));
    return requestJson<import('../shared/catalogDiscovery').CatalogAutocompletePayload>(
      `/api/v1/catalog/autocomplete?${qs.toString()}`,
      signal ? { signal } : {}
    );
  },

  getDeliveryEstimate(
    division: string,
    subtotalBdt = 0,
    digitalOnly = false,
    signal?: AbortSignal
  ) {
    const qs = new URLSearchParams();
    qs.set('division', division);
    if (subtotalBdt > 0) qs.set('subtotalBdt', String(subtotalBdt));
    if (digitalOnly) qs.set('digitalOnly', 'true');
    return requestJson<import('../shared/catalogDiscovery').DeliveryEstimateResult>(
      `/api/v1/catalog/delivery-estimate?${qs.toString()}`,
      signal ? { signal } : {}
    );
  },

  getProductsByIds(ids: string[]) {
    return requestJson<{ items: ProductRecord[] }>('/api/v1/catalog/products/by-ids', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },

  getProductBySlug(slug: string) {
    return requestJson<{
      product: ProductRecord;
      seller?: {
        id: string;
        slug: string;
        storeName: string;
        storeNameBn: string;
        city: string;
        verified: boolean;
        logoUrl?: string;
      };
    }>(`/api/v1/catalog/products/${encodeURIComponent(slug)}`);
  },

  getCategories() {
    return requestJson<{
      categories: Array<{
        id?: string;
        slug: string;
        nameEn: string;
        nameBn: string;
        count: number;
        parentId?: string | null;
        imageUrl?: string | null;
      }>;
    }>('/api/v1/catalog/categories');
  },

  getPublicSellers() {
    return requestJson<{
      sellers: import('../shared/vendorPerformance').PublicSellerSummary[];
    }>('/api/v1/catalog/sellers');
  },

  getPublicCms() {
    return requestJson<PublicCmsPayload>('/api/v1/cms/public');
  },

  getProductReviews(productId: string) {
    return requestJson<{
      reviews: Array<{
        id: string;
        productId: string;
        authorName: string;
        rating: number;
        comment: string;
        verifiedPurchase: boolean;
        adminReply: string;
        createdAt: string;
      }>;
      averageRating: number;
      totalApproved: number;
      sizeGuide: SizeGuideRecord | null;
    }>(`/api/v1/catalog/products/${encodeURIComponent(productId)}/reviews`);
  },

  submitProductReview(
    productId: string,
    payload: { authorName: string; authorEmail?: string; rating: number; comment: string }
  ) {
    return requestJson<{
      review: {
        id: string;
        productId: string;
        authorName: string;
        rating: number;
        comment: string;
        status: string;
        verifiedPurchase: boolean;
        adminReply: string;
        createdAt: string;
      };
    }>(`/api/v1/catalog/products/${encodeURIComponent(productId)}/reviews`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  syncWishlist(payload: { productId: string; sessionKey: string; action: 'add' | 'remove' }) {
    return requestJson<{ synced: boolean }>('/api/v1/wishlists/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Bangladesh Hierarchical Geo Database
  async getGeoDivisions(): Promise<BdGeoOption[]> {
    const key = 'divisions';
    const hit = geoCache.get(key);
    if (hit) return hit;
    const res = await requestJson<{ items: BdGeoOption[] }>('/api/v1/geo/divisions');
    geoCache.set(key, res.items);
    return res.items;
  },

  async getGeoDistricts(divisionId: string): Promise<BdGeoOption[]> {
    const key = `districts:${divisionId}`;
    const hit = geoCache.get(key);
    if (hit) return hit;
    const qs = new URLSearchParams({ divisionId });
    const res = await requestJson<{ items: BdGeoOption[] }>(`/api/v1/geo/districts?${qs.toString()}`);
    geoCache.set(key, res.items);
    return res.items;
  },

  async getGeoUpazilas(districtId: string): Promise<BdGeoOption[]> {
    const key = `upazilas:${districtId}`;
    const hit = geoCache.get(key);
    if (hit) return hit;
    const qs = new URLSearchParams({ districtId });
    const res = await requestJson<{ items: BdGeoOption[] }>(`/api/v1/geo/upazilas?${qs.toString()}`);
    geoCache.set(key, res.items);
    return res.items;
  },

  async getGeoUnions(upazilaId: string): Promise<BdGeoOption[]> {
    const key = `unions:${upazilaId}`;
    const hit = geoCache.get(key);
    if (hit) return hit;
    const qs = new URLSearchParams({ upazilaId });
    const res = await requestJson<{ items: BdGeoOption[] }>(`/api/v1/geo/unions?${qs.toString()}`);
    geoCache.set(key, res.items);
    return res.items;
  },

  // Checkout & Orders
  lookupCheckoutCustomer(phone: string) {
    if (!customerBearerToken) {
      return Promise.resolve<{ found: boolean; profile?: CheckoutCustomerAutofillProfile }>({
        found: false,
      });
    }
    const qs = new URLSearchParams({ phone });
    return requestJson<{ found: boolean; profile?: CheckoutCustomerAutofillProfile }>(
      `/api/v1/checkout/customer-lookup?${qs.toString()}`,
      {},
      customerBearerToken
    );
  },

  quoteCheckout(items: CartItemInput[], division: string, promoCode?: string) {
    return requestJson<CheckoutQuoteResult>('/api/v1/checkout/quote', {
      method: 'POST',
      body: JSON.stringify({ items, division, promoCode }),
    });
  },

  placeOrder(payload: {
    items: CartItemInput[];
    customerName: string;
    phone: string;
    email?: string;
    division?: string;
    address?: string;
    bdAddress?: BdAddressSelection;
    paymentMethod: PaymentMethod;
    promoCode?: string;
    idempotencyKey: string;
  }) {
    return requestJson<{
      order: OrderRecord;
      subOrders: SubOrderRecord[];
      paymentRedirectUrl?: string | null;
    }>('/api/v1/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getDigitalDownloadUrl(orderNumber: string, itemId: string, phone: string): string {
    const qs = new URLSearchParams({ phone });
    return `/api/v1/orders/${encodeURIComponent(orderNumber)}/downloads/${encodeURIComponent(itemId)}?${qs.toString()}`;
  },

  trackOrder(orderNumber: string, phone: string) {
    const qs = new URLSearchParams({ orderNumber, phone });
    return requestJson<{
      order: OrderRecord;
      subOrders: SubOrderRecord[];
      returns: ReturnRequestRecord[];
    }>(`/api/v1/orders/track?${qs.toString()}`);
  },

  requestReturn(orderNumber: string, phone: string, subOrderId: string, reason: string) {
    return requestJson<{ returnRequest: ReturnRequestRecord }>(
      `/api/v1/orders/${encodeURIComponent(orderNumber)}/return`,
      {
        method: 'POST',
        body: JSON.stringify({ phone, subOrderId, reason }),
      }
    );
  },

  // Seller Auth & Workspace
  sellerLogin(email: string, password: string, totpCode?: string) {
    return requestJson<{ token: string; seller: SellerRecord }>('/api/v1/auth/seller-login', {
      method: 'POST',
      body: JSON.stringify({ email, password, totpCode }),
    });
  },

  sellerRegister(payload: {
    storeName: string;
    storeNameBn?: string;
    ownerName: string;
    email: string;
    phone: string;
    city: string;
    password: string;
  }) {
    return requestJson<{
      token?: string;
      pendingApproval?: boolean;
      message?: string;
      seller: SellerRecord;
    }>('/api/v1/auth/seller-register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getSellerOverview() {
    return requestJson<SellerOverviewPayload>('/api/v1/seller/overview', {}, sellerBearerToken);
  },

  updateSubOrderStatus(subOrderId: string, status: OrderStatus) {
    return requestJson<{ subOrder: SubOrderRecord }>(
      `/api/v1/seller/orders/${encodeURIComponent(subOrderId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
      sellerBearerToken
    );
  },

  createSellerProduct(payload: CreateTypedProductPayload) {
    return requestJson<{ product: ProductRecord }>(
      '/api/v1/seller/products',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      sellerBearerToken
    );
  },

  updateSellerStock(productId: string, variantId: string, stock: number, priceBdt?: number) {
    return requestJson<{ product: ProductRecord }>(
      `/api/v1/seller/products/${encodeURIComponent(productId)}/stock`,
      {
        method: 'PATCH',
        body: JSON.stringify({ variantId, stock, priceBdt }),
      },
      sellerBearerToken
    );
  },

  requestSellerSettlement(bankOrWalletRef: string) {
    return requestJson<{ settlement: SettlementRecord }>(
      '/api/v1/seller/settlements/request',
      {
        method: 'POST',
        body: JSON.stringify({ bankOrWalletRef }),
      },
      sellerBearerToken
    );
  },

  // Admin Auth & Workspace
  getAdminStatus() {
    return requestJson<{ configured: boolean; envOverride: boolean }>('/api/v1/auth/admin-status');
  },

  claimAdminPasscode(passcode: string) {
    return requestJson<{ token: string; role: 'ADMIN' }>('/api/v1/auth/admin-claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
  },

  loginAdmin(passcodeOrCreds: string | { email: string; password: string; totpCode?: string }, totpCode?: string) {
    const body =
      typeof passcodeOrCreds === 'string'
        ? { passcode: passcodeOrCreds, totpCode }
        : {
            email: passcodeOrCreds.email,
            password: passcodeOrCreds.password,
            totpCode: passcodeOrCreds.totpCode ?? totpCode,
          };
    return requestJson<{
      token: string;
      role: 'ADMIN';
      staffName?: string;
      roleId?: string;
      permissions?: string[];
    }>('/api/v1/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  logoutSession(role: 'ADMIN' | 'SELLER' | 'CUSTOMER') {
    const token =
      role === 'ADMIN'
        ? adminBearerToken
        : role === 'SELLER'
          ? sellerBearerToken
          : customerBearerToken;
    if (!token) return Promise.resolve({ ok: true });
    return requestJson<{ ok: boolean }>('/api/v1/auth/logout', { method: 'POST', body: '{}' }, token).catch(
      () => ({ ok: false })
    );
  },

  enrollMfa(role: 'ADMIN' | 'SELLER') {
    const token = role === 'ADMIN' ? adminBearerToken : sellerBearerToken;
    return requestJson<{
      secret: string;
      otpauthUrl: string;
      qrDataUrl: string;
      recoveryCodes: string[];
    }>('/api/v1/auth/mfa/enroll', { method: 'POST', body: '{}' }, token);
  },

  confirmMfa(role: 'ADMIN' | 'SELLER', code: string) {
    const token = role === 'ADMIN' ? adminBearerToken : sellerBearerToken;
    return requestJson<{ ok: boolean; mfaEnabled: boolean }>(
      '/api/v1/auth/mfa/confirm',
      { method: 'POST', body: JSON.stringify({ code }) },
      token
    );
  },

  disableMfa(role: 'ADMIN' | 'SELLER', code: string) {
    const token = role === 'ADMIN' ? adminBearerToken : sellerBearerToken;
    return requestJson<{ ok: boolean; mfaEnabled: boolean }>(
      '/api/v1/auth/mfa/disable',
      { method: 'POST', body: JSON.stringify({ code }) },
      token
    );
  },

  getAdminOverview() {
    return requestJson<AdminOverviewPayload>('/api/v1/admin/overview', {}, adminBearerToken);
  },

  updateAdminSeller(
    sellerId: string,
    payload: { status?: 'ACTIVE' | 'PENDING' | 'SUSPENDED'; commissionRatePct?: number; verified?: boolean }
  ) {
    return requestJson<{ seller: SellerRecord }>(
      `/api/v1/admin/sellers/${encodeURIComponent(sellerId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      adminBearerToken
    );
  },

  setAdminSellerPassword(sellerId: string, password: string) {
    return requestJson<{ ok: boolean; sellerId: string; email: string }>(
      `/api/v1/admin/sellers/${encodeURIComponent(sellerId)}/password`,
      {
        method: 'POST',
        body: JSON.stringify({ password }),
      },
      adminBearerToken
    );
  },

  createAdminProduct(payload: CreateTypedProductPayload) {
    return requestJson<{ product: ProductRecord }>(
      '/api/v1/admin/products',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      adminBearerToken
    );
  },

  updateAdminProduct(productId: string, active: boolean) {
    return requestJson<{ product: ProductRecord }>(
      `/api/v1/admin/products/${encodeURIComponent(productId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      },
      adminBearerToken
    );
  },

  markSettlementPaid(settlementId: string) {
    return requestJson<{ settlement: SettlementRecord }>(
      `/api/v1/admin/settlements/${encodeURIComponent(settlementId)}`,
      { method: 'PATCH', body: JSON.stringify({}) },
      adminBearerToken
    );
  },

  resolveReturnRequest(returnId: string, decision: 'APPROVED' | 'REJECTED') {
    return requestJson<{ returnRequest: ReturnRequestRecord }>(
      `/api/v1/admin/returns/${encodeURIComponent(returnId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      },
      adminBearerToken
    );
  },

  updateAdminOrderStatus(orderId: string, status: OrderStatus) {
    return requestJson<{ order: OrderRecord; subOrders: SubOrderRecord[] }>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
      adminBearerToken
    );
  },

  updateAdminOrder(
    orderId: string,
    payload: {
      customerName?: string;
      phone?: string;
      email?: string;
      division?: string;
      address?: string;
      billingAddress?: string;
      adminNotes?: string;
      paymentMethod?: PaymentMethod;
      paymentStatus?:
        | 'PENDING_COD'
        | 'PAYMENT_PENDING'
        | 'PARTIAL_PAID'
        | 'PAID'
        | 'PAID_SANDBOX'
        | 'REFUNDED'
        | 'FAILED';
      paidAmountBdt?: number;
      status?: OrderStatus;
      note?: string;
      restock?: boolean;
    }
  ) {
    return requestJson<{ order: OrderRecord; subOrders: SubOrderRecord[] }>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  addAdminOrderTimelineComment(orderId: string, note: string, status = 'COMMENT') {
    return requestJson<{
      order: OrderRecord;
      entry: { status: string; note: string; at: string };
    }>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/timeline`,
      { method: 'POST', body: JSON.stringify({ note, status }) },
      adminBearerToken
    );
  },

  setAdminCustomerPassword(customerId: string, password: string) {
    return requestJson<{ ok: boolean; customerId: string; customerCode: string }>(
      `/api/v1/admin/customers/${encodeURIComponent(customerId)}/password`,
      { method: 'POST', body: JSON.stringify({ password }) },
      adminBearerToken
    );
  },

  deleteAdminOrder(orderId: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  editAdminProduct(productId: string, payload: Record<string, unknown>) {
    return requestJson<{ product: ProductRecord }>(
      `/api/v1/admin/products/${encodeURIComponent(productId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteAdminProduct(productId: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/products/${encodeURIComponent(productId)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  bulkAdminProducts(ids: string[], action: 'publish' | 'draft' | 'delete') {
    return requestJson<{ action: string; affected: number }>(
      '/api/v1/admin/products/bulk',
      { method: 'POST', body: JSON.stringify({ ids, action }) },
      adminBearerToken
    );
  },

  // Brands CRUD
  createAdminBrand(payload: Partial<BrandRecord>) {
    return requestJson<{ brand: BrandRecord }>(
      '/api/v1/admin/brands',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminBrand(id: string, payload: Partial<BrandRecord>) {
    return requestJson<{ brand: BrandRecord }>(
      `/api/v1/admin/brands/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminBrand(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/brands/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Categories CRUD
  createAdminCategory(payload: Partial<CategoryRecord>) {
    return requestJson<{ category: CategoryRecord }>(
      '/api/v1/admin/categories',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminCategory(id: string, payload: Partial<CategoryRecord>) {
    return requestJson<{ category: CategoryRecord }>(
      `/api/v1/admin/categories/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminCategory(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/categories/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Attributes CRUD
  createAdminAttribute(payload: Partial<AttributeRecord>) {
    return requestJson<{ attribute: AttributeRecord }>(
      '/api/v1/admin/attributes',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminAttribute(id: string, payload: Partial<AttributeRecord>) {
    return requestJson<{ attribute: AttributeRecord }>(
      `/api/v1/admin/attributes/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminAttribute(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/attributes/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Size Guides CRUD
  createAdminSizeGuide(payload: Partial<SizeGuideRecord>) {
    return requestJson<{ sizeGuide: SizeGuideRecord }>(
      '/api/v1/admin/size-guides',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminSizeGuide(id: string, payload: Partial<SizeGuideRecord>) {
    return requestJson<{ sizeGuide: SizeGuideRecord }>(
      `/api/v1/admin/size-guides/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminSizeGuide(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/size-guides/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Reviews CRUD & Moderation
  createAdminReview(payload: Partial<ProductReviewRecord>) {
    return requestJson<{ review: ProductReviewRecord }>(
      '/api/v1/admin/reviews',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminReview(id: string, payload: Partial<ProductReviewRecord>) {
    return requestJson<{ review: ProductReviewRecord }>(
      `/api/v1/admin/reviews/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminReview(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/reviews/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Wishlists CRUD
  createAdminWishlist(payload: Partial<WishlistEntryRecord>) {
    return requestJson<{ wishlistEntry: WishlistEntryRecord }>(
      '/api/v1/admin/wishlists',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminWishlist(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/wishlists/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Customers CRUD
  createAdminCustomer(payload: Partial<CustomerRecord>) {
    return requestJson<{ customer: CustomerRecord }>(
      '/api/v1/admin/customers',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminCustomer(id: string, payload: Partial<CustomerRecord>) {
    return requestJson<{ customer: CustomerRecord }>(
      `/api/v1/admin/customers/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminCustomer(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/customers/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Tags CRUD
  createAdminTag(payload: Partial<TagRecord>) {
    return requestJson<{ tag: TagRecord }>(
      '/api/v1/admin/tags',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminTag(id: string, payload: Partial<TagRecord>) {
    return requestJson<{ tag: TagRecord }>(
      `/api/v1/admin/tags/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminTag(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/tags/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Topics CRUD
  createAdminTopic(payload: Partial<TopicRecord>) {
    return requestJson<{ topic: TopicRecord }>(
      '/api/v1/admin/topics',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminTopic(id: string, payload: Partial<TopicRecord>) {
    return requestJson<{ topic: TopicRecord }>(
      `/api/v1/admin/topics/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminTopic(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/topics/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Events CRUD
  createAdminEvent(payload: Partial<EventRecord>) {
    return requestJson<{ event: EventRecord }>(
      '/api/v1/admin/events',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminEvent(id: string, payload: Partial<EventRecord>) {
    return requestJson<{ event: EventRecord }>(
      `/api/v1/admin/events/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminEvent(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/events/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Offers CRUD
  createAdminOffer(payload: Partial<OfferRecord>) {
    return requestJson<{ offer: OfferRecord }>(
      '/api/v1/admin/offers',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminOffer(id: string, payload: Partial<OfferRecord>) {
    return requestJson<{ offer: OfferRecord }>(
      `/api/v1/admin/offers/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminOffer(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/offers/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Posts CRUD
  createAdminPost(payload: Partial<PostRecord>) {
    return requestJson<{ post: PostRecord }>(
      '/api/v1/admin/posts',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminPost(id: string, payload: Partial<PostRecord>) {
    return requestJson<{ post: PostRecord }>(
      `/api/v1/admin/posts/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminPost(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/posts/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Pages CRUD
  createAdminPage(payload: Partial<PageRecord>) {
    return requestJson<{ page: PageRecord }>(
      '/api/v1/admin/pages',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  updateAdminPage(id: string, payload: Partial<PageRecord>) {
    return requestJson<{ page: PageRecord }>(
      `/api/v1/admin/pages/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },
  deleteAdminPage(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/pages/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  importWooCommerce(jsonPayload: string, targetSellerId?: string) {
    return requestJson<{ importedCount: number; products: ProductRecord[] }>(
      '/api/v1/admin/import/woocommerce',
      {
        method: 'POST',
        body: JSON.stringify({ jsonPayload, targetSellerId }),
      },
      adminBearerToken
    );
  },

  importWordPressXml(payload: {
    xmlPayload: string;
    targetSellerId?: string;
  }) {
    return requestJson<{
      importedCount: number;
      skippedDuplicates: number;
      variationsCount: number;
      couponsFound: number;
      hasCustomersOrOrders: boolean;
      products: ProductRecord[];
    }>(
      '/api/v1/admin/import/wordpress-xml',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      adminBearerToken
    );
  },

  runCronBatch() {
    return requestJson<{ processed: number; succeeded: number; failed: number; executedAt: string }>(
      '/api/v1/cron/process-jobs',
      { method: 'POST', body: JSON.stringify({}) },
      adminBearerToken
    );
  },

  // Couriers & SteadFast Integration
  getAdminCouriers() {
    return requestJson<{
      couriers: CourierPublicView[];
      invoiceSettings: CourierInvoiceSettings;
      dispatches: CourierDispatchRecord[];
    }>('/api/v1/admin/couriers', {}, adminBearerToken);
  },

  createAdminCourier(payload: {
    name: string;
    providerType: CourierProviderType;
    apiBaseUrl?: string;
    environment?: CourierEnvironment;
    sendCustomerNotes?: boolean;
    apiKey?: string;
    secretKey?: string;
    webhookSecretToken?: string;
    extraConfig?: Record<string, string>;
  }) {
    return requestJson<{
      courier: CourierPublicView;
      generatedWebhookSecretToken: string;
    }>(
      '/api/v1/admin/couriers',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateAdminCourier(
    id: string,
    payload: {
      name?: string;
      enabled?: boolean;
      environment?: CourierEnvironment;
      sendCustomerNotes?: boolean;
      apiBaseUrl?: string;
      apiKey?: string;
      secretKey?: string;
      webhookSecretToken?: string;
      clearApiKey?: boolean;
      clearSecretKey?: boolean;
      clearWebhookSecretToken?: boolean;
      extraConfig?: Record<string, string>;
      extraSecrets?: Record<string, string>;
    }
  ) {
    return requestJson<{ courier: CourierPublicView }>(
      `/api/v1/admin/couriers/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteAdminCourier(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/couriers/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  rotateCourierWebhookToken(id: string) {
    return requestJson<{
      courier: CourierPublicView;
      generatedWebhookSecretToken: string;
    }>(
      `/api/v1/admin/couriers/${encodeURIComponent(id)}/rotate-webhook-token`,
      { method: 'POST', body: JSON.stringify({}) },
      adminBearerToken
    );
  },

  testCourierConnection(id: string) {
    return requestJson<{
      ok: boolean;
      message: string;
      balanceBdt?: number | null;
      courier: CourierPublicView;
    }>(
      `/api/v1/admin/couriers/${encodeURIComponent(id)}/test-connection`,
      { method: 'POST', body: JSON.stringify({}) },
      adminBearerToken
    );
  },

  dispatchOrderToCourier(
    courierId: string,
    payload: { orderId: string; note?: string; force?: boolean }
  ) {
    return requestJson<{ dispatch: CourierDispatchRecord }>(
      `/api/v1/admin/couriers/${encodeURIComponent(courierId)}/dispatch`,
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  saveCourierInvoiceSettings(payload: {
    businessName: string;
    businessAddress: string;
    businessEmail: string;
    businessNumber: string;
    termsAndConditions: string;
  }) {
    return requestJson<{ invoiceSettings: CourierInvoiceSettings }>(
      '/api/v1/admin/courier-invoice-settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  uploadCourierInvoiceLogo(payload: { filename: string; dataBase64: string }) {
    return requestJson<{ invoiceSettings: CourierInvoiceSettings }>(
      '/api/v1/admin/courier-invoice-logo',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteCourierInvoiceLogo() {
    return requestJson<{ invoiceSettings: CourierInvoiceSettings }>(
      '/api/v1/admin/courier-invoice-logo',
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // SteadFast Full Operations & Courier Dashboard APIs
  checkCourierBalance(courierId: string) {
    return requestJson<{
      ok: boolean;
      mode: 'live' | 'sandbox';
      balanceBdt: number;
      checkedAt: string;
      message: string;
    }>(`/api/v1/admin/couriers/${encodeURIComponent(courierId)}/balance`, {}, adminBearerToken);
  },

  createCourierParcel(courierId: string, payload: SteadfastCreateParcelInput) {
    return requestJson<{ dispatch: CourierDispatchRecord; mode: 'live' | 'sandbox' }>(
      `/api/v1/admin/couriers/${encodeURIComponent(courierId)}/parcels`,
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  createCourierParcelsBulk(courierId: string, items: SteadfastCreateParcelInput[]) {
    return requestJson<{
      created: CourierDispatchRecord[];
      count: number;
      mode: 'live' | 'sandbox';
    }>(
      `/api/v1/admin/couriers/${encodeURIComponent(courierId)}/parcels/bulk`,
      { method: 'POST', body: JSON.stringify({ items }) },
      adminBearerToken
    );
  },

  checkCourierParcelStatus(
    courierId: string,
    payload: { by: 'cid' | 'invoice' | 'tracking_code'; value: string }
  ) {
    return requestJson<{
      ok: boolean;
      mode: 'live' | 'local';
      deliveryStatus: string;
      checkedAt: string;
      dispatch: CourierDispatchRecord | null;
    }>(
      `/api/v1/admin/couriers/${encodeURIComponent(courierId)}/status-check`,
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateCourierDispatch(
    dispatchId: string,
    payload: { status?: string; settlementStatus?: 'pending' | 'cleared'; note?: string }
  ) {
    return requestJson<{ dispatch: CourierDispatchRecord }>(
      `/api/v1/admin/couriers/dispatches/${encodeURIComponent(dispatchId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  createCourierReturnRequest(
    courierId: string,
    payload: {
      consignmentId?: string;
      invoice?: string;
      trackingCode?: string;
      reason?: string;
    }
  ) {
    return requestJson<{ returnRequest: CourierReturnRequestRecord; mode: 'live' | 'sandbox' }>(
      `/api/v1/admin/couriers/${encodeURIComponent(courierId)}/return-requests`,
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  syncCourierReturnRequests(courierId: string) {
    return requestJson<{
      mode: 'live' | 'local';
      returnRequests: CourierReturnRequestRecord[];
      message: string;
    }>(
      `/api/v1/admin/couriers/${encodeURIComponent(courierId)}/return-requests/sync`,
      { method: 'POST', body: JSON.stringify({}) },
      adminBearerToken
    );
  },

  syncCourierPayments(courierId: string) {
    return requestJson<{
      mode: 'live' | 'local';
      payments: CourierPaymentRecord[];
      message: string;
    }>(
      `/api/v1/admin/couriers/${encodeURIComponent(courierId)}/payments/sync`,
      { method: 'POST', body: JSON.stringify({}) },
      adminBearerToken
    );
  },

  getCourierPoliceStations(courierId: string) {
    return requestJson<{
      mode: 'live' | 'directory';
      stations: CourierPoliceStationRecord[];
    }>(
      `/api/v1/admin/couriers/${encodeURIComponent(courierId)}/police-stations`,
      {},
      adminBearerToken
    );
  },

  createCourierPickupRequest(
    courierId: string,
    payload: {
      pickupAddress?: string;
      contactName?: string;
      contactPhone?: string;
      estimatedParcels: number;
      preferredSlot?: string;
      note?: string;
    }
  ) {
    return requestJson<{ pickupRequest: CourierPickupRequestRecord }>(
      `/api/v1/admin/couriers/${encodeURIComponent(courierId)}/pickup-requests`,
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateCourierPickupStatus(
    pickupId: string,
    status: 'scheduled' | 'picked_up' | 'cancelled'
  ) {
    return requestJson<{ pickupRequest: CourierPickupRequestRecord }>(
      `/api/v1/admin/couriers/pickup-requests/${encodeURIComponent(pickupId)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      adminBearerToken
    );
  },

  getHealth() {
    return requestJson<{
      status: string;
      providers: Record<string, string>;
      counts: Record<string, number>;
    }>('/api/v1/health');
  },

  // Public Studio, Telemetry, Newsletter, Forms & Comments
  getPublicStudio() {
    return requestJson<{
      studio: StudioConfig;
      customCss: string;
      customBannerText: string;
      customFooterNote: string;
      shippingZones: ShippingZoneRecord[];
      paymentGateways: Array<{
        id: PaymentMethod;
        nameEn: string;
        nameBn: string;
        channelType: 'CASH' | 'MFS' | 'CARD_GATEWAY';
        minOrderBdt: number;
        maxOrderBdt: number | null;
        instructionsEn: string;
        instructionsBn: string;
      }>;
      maintenance: SystemSettings['maintenance'];
      general: SystemSettings['general'];
      branding?: BrandingSettings;
      localization: SystemSettings['localization'];
      seo: {
        googleSiteVerification: string;
        bingSiteVerification: string;
        canonicalBaseUrl: string;
        siteTitleTemplate?: string;
        defaultMetaDescEn: string;
        defaultMetaDescBn: string;
        enableJsonLdProduct?: boolean;
        enableJsonLdOrganization?: boolean;
      };
      marketing: {
        whatsappBusinessNumber: string;
        whatsappGreetingBn: string;
        whatsappGreetingEn: string;
      };
      forms: FormDefinition[];
      projects: ProjectRecord[];
    }>('/api/v1/public/studio');
  },

  trackTelemetry(
    eventType: 'page_view' | 'product_view' | 'add_to_cart' | 'checkout_start' | 'search',
    searchQuery?: string
  ) {
    return requestJson<{ ok: boolean }>('/api/v1/public/telemetry', {
      method: 'POST',
      body: JSON.stringify({ eventType, searchQuery }),
    }).catch(() => ({ ok: false }));
  },

  subscribeNewsletter(email: string, name?: string, source: 'storefront-footer' | 'checkout' = 'storefront-footer') {
    return requestJson<{ subscriber: NewsletterSubscriberRecord }>('/api/v1/public/newsletter/subscribe', {
      method: 'POST',
      body: JSON.stringify({ email, name, source }),
    });
  },

  submitPublicForm(slug: string, data: Record<string, string>) {
    return requestJson<{ submission: FormSubmissionRecord }>(
      `/api/v1/public/forms/${encodeURIComponent(slug)}/submit`,
      { method: 'POST', body: JSON.stringify(data) }
    );
  },

  getPublicComments(targetType: 'product' | 'post', targetId: string) {
    const qs = new URLSearchParams({ targetType, targetId });
    return requestJson<{
      comments: Array<{
        id: string;
        targetType: 'product' | 'post';
        targetId: string;
        targetTitle: string;
        authorName: string;
        content: string;
        replyText: string;
        createdAt: string;
      }>;
    }>(`/api/v1/public/comments?${qs.toString()}`);
  },

  submitPublicComment(payload: {
    targetType: 'product' | 'post';
    targetId: string;
    authorName: string;
    authorEmail?: string;
    content: string;
  }) {
    return requestJson<{ comment: CommentRecord }>('/api/v1/public/comments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Finance & Payments
  updatePaymentGateway(id: PaymentMethod, payload: Partial<PaymentGatewayConfig>) {
    return requestJson<{ paymentGateway: PaymentGatewayConfig }>(
      `/api/v1/admin/payment-gateways/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  createTaxRule(payload: Partial<TaxRuleRecord>) {
    return requestJson<{ taxRule: TaxRuleRecord }>(
      '/api/v1/admin/tax-rules',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateTaxRule(id: string, payload: Partial<TaxRuleRecord>) {
    return requestJson<{ taxRule: TaxRuleRecord }>(
      `/api/v1/admin/tax-rules/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteTaxRule(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/tax-rules/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  createTransaction(payload: Partial<FinancialTransactionRecord>) {
    return requestJson<{ transaction: FinancialTransactionRecord }>(
      '/api/v1/admin/transactions',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  // Shipping Zones
  createShippingZone(payload: Partial<ShippingZoneRecord>) {
    return requestJson<{ shippingZone: ShippingZoneRecord }>(
      '/api/v1/admin/shipping-zones',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateShippingZone(id: string, payload: Partial<ShippingZoneRecord>) {
    return requestJson<{ shippingZone: ShippingZoneRecord }>(
      `/api/v1/admin/shipping-zones/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteShippingZone(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/shipping-zones/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Storefront Studio
  saveStudioDraft(config: StudioConfig) {
    return requestJson<{ studioState: StudioState }>(
      '/api/v1/admin/studio/draft',
      { method: 'PUT', body: JSON.stringify(config) },
      adminBearerToken
    );
  },

  publishStudio(label?: string) {
    return requestJson<{ studioState: StudioState }>(
      '/api/v1/admin/studio/publish',
      { method: 'POST', body: JSON.stringify({ label }) },
      adminBearerToken
    );
  },

  restoreStudioVersion(versionId: string) {
    return requestJson<{ studioState: StudioState }>(
      '/api/v1/admin/studio/restore',
      { method: 'POST', body: JSON.stringify({ versionId }) },
      adminBearerToken
    );
  },

  // Media, Comments, Projects, Forms
  uploadMediaAsset(payload: {
    filename?: string;
    dataBase64?: string;
    url?: string;
    altText?: string;
    folder?: 'products' | 'editorial' | 'branding' | 'documents';
  }) {
    return requestJson<{ mediaAsset: MediaAssetRecord }>(
      '/api/v1/admin/media',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteMediaAsset(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/media/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  updateComment(id: string, payload: { status?: 'APPROVED' | 'PENDING' | 'SPAM'; replyText?: string }) {
    return requestJson<{ comment: CommentRecord }>(
      `/api/v1/admin/comments/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteComment(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/comments/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  createProject(payload: Partial<ProjectRecord>) {
    return requestJson<{ project: ProjectRecord }>(
      '/api/v1/admin/projects',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateProject(id: string, payload: Partial<ProjectRecord>) {
    return requestJson<{ project: ProjectRecord }>(
      `/api/v1/admin/projects/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteProject(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/projects/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  createForm(payload: Partial<FormDefinition>) {
    return requestJson<{ form: FormDefinition }>(
      '/api/v1/admin/forms',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateForm(id: string, payload: Partial<FormDefinition>) {
    return requestJson<{ form: FormDefinition }>(
      `/api/v1/admin/forms/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteForm(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/forms/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  updateFormSubmission(id: string, status: 'NEW' | 'REVIEWED' | 'ARCHIVED') {
    return requestJson<{ submission: FormSubmissionRecord }>(
      `/api/v1/admin/form-submissions/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      adminBearerToken
    );
  },

  // Marketing, Social, Newsletter & SEO/AI
  updateMarketingConfig(payload: Partial<MarketingConfig>) {
    return requestJson<{ marketingConfig: MarketingConfig }>(
      '/api/v1/admin/marketing/config',
      { method: 'PUT', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  createCampaign(payload: Partial<AdCampaignRecord>) {
    return requestJson<{ campaign: AdCampaignRecord }>(
      '/api/v1/admin/campaigns',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateCampaign(id: string, payload: Partial<AdCampaignRecord>) {
    return requestJson<{ campaign: AdCampaignRecord }>(
      `/api/v1/admin/campaigns/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteCampaign(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/campaigns/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  createSocialPost(payload: Partial<SocialPublishRecord>) {
    return requestJson<{ socialPost: SocialPublishRecord }>(
      '/api/v1/admin/social-posts',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteSocialPost(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/social-posts/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  deleteNewsletterSubscriber(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/newsletter/subscribers/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  createNewsletterCampaign(payload: {
    subject: string;
    previewText?: string;
    bodyText: string;
    sendNow?: boolean;
  }) {
    return requestJson<{ newsletterCampaign: NewsletterCampaignRecord }>(
      '/api/v1/admin/newsletter/campaigns',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateSeoConfig(payload: Partial<SeoConfig>) {
    return requestJson<{ seoConfig: SeoConfig }>(
      '/api/v1/admin/seo/config',
      { method: 'PUT', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  createRedirection(payload: { sourcePath: string; targetPath: string; statusCode?: 301 | 302 }) {
    return requestJson<{ redirection: RedirectionRule }>(
      '/api/v1/admin/redirections',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateRedirection(id: string, active: boolean) {
    return requestJson<{ redirection: RedirectionRule }>(
      `/api/v1/admin/redirections/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ active }) },
      adminBearerToken
    );
  },

  deleteRedirection(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/redirections/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  runSeoAudit() {
    return requestJson<{
      audit: SeoAuditReport;
      previews: { sitemapXml: string; robotsTxt: string; llmsTxt: string };
    }>('/api/v1/admin/seo/audit', {}, adminBearerToken);
  },

  runSeoAiAssist(payload: { productId?: string; customTopic?: string; targetLanguage?: 'en' | 'bn' | 'bilingual' }) {
    return requestJson<{ output: string; model: string; generatedAt: string }>(
      '/api/v1/admin/seo/ai-assist',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  // Access Control, Integrations, Licenses & System Settings
  createStaffUser(payload: { name: string; email: string; phone?: string; roleId: string; password: string }) {
    return requestJson<{ staffUser: StaffUserRecord }>(
      '/api/v1/admin/staff',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateStaffUser(id: string, payload: { status?: 'ACTIVE' | 'SUSPENDED'; roleId?: string }) {
    return requestJson<{ staffUser: StaffUserRecord }>(
      `/api/v1/admin/staff/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteStaffUser(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/staff/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  createRole(payload: { name: string; description?: string; permissions: PermissionKey[] }) {
    return requestJson<{ role: RoleRecord }>(
      '/api/v1/admin/roles',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateRole(id: string, payload: { permissions?: Array<PermissionKey | '*'>; description?: string }) {
    return requestJson<{ role: RoleRecord }>(
      `/api/v1/admin/roles/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateExtension(id: string, enabled: boolean) {
    return requestJson<{ extension: ExtensionRecord }>(
      `/api/v1/admin/extensions/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ enabled }) },
      adminBearerToken
    );
  },

  createWebhook(payload: { name: string; url: string; events?: string[] }) {
    return requestJson<{ webhook: WebhookEndpointRecord; signingSecretOnce: string }>(
      '/api/v1/admin/webhooks',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  testWebhook(id: string) {
    return requestJson<{ ok: boolean; statusText: string; webhook: WebhookEndpointRecord }>(
      `/api/v1/admin/webhooks/${encodeURIComponent(id)}/test`,
      { method: 'POST', body: JSON.stringify({}) },
      adminBearerToken
    );
  },

  deleteWebhook(id: string) {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/admin/webhooks/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  saveCustomCode(payload: Partial<CustomCodeConfig>) {
    return requestJson<{ customCode: CustomCodeConfig }>(
      '/api/v1/admin/custom-code',
      { method: 'PUT', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  createLicenseKey(payload: {
    orderNumber?: string;
    productId?: string;
    customerPhone?: string;
    customerEmail?: string;
    maxActivations?: number;
  }) {
    return requestJson<{ licenseKey: DigitalLicenseKeyRecord }>(
      '/api/v1/admin/license-keys',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  updateLicenseKey(id: string, status: 'ACTIVE' | 'REVOKED' | 'EXPIRED') {
    return requestJson<{ licenseKey: DigitalLicenseKeyRecord }>(
      `/api/v1/admin/license-keys/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      adminBearerToken
    );
  },

  saveSystemSettings(payload: Partial<SystemSettings>) {
    return requestJson<{ systemSettings: SystemSettings }>(
      '/api/v1/admin/system-settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  purgeCache() {
    return requestJson<{ purged: boolean; cacheStats: { entries: number; hits: number; misses: number } }>(
      '/api/v1/admin/cache/purge',
      { method: 'POST', body: JSON.stringify({}) },
      adminBearerToken
    );
  },

  exportBackupJson() {
    return requestJson<{ exportedAt: string; version: number; data: Record<string, unknown> }>(
      '/api/v1/admin/backup/export',
      {},
      adminBearerToken
    );
  },

  restoreBackupJson(backupPayload: unknown) {
    return requestJson<{ restored: boolean; summary?: { products: number; orders: number; customers: number; sellers: number } }>(
      '/api/v1/admin/backup/restore',
      { method: 'POST', body: JSON.stringify(backupPayload) },
      adminBearerToken
    );
  },

  // Customer Authentication & Self-Service Dashboard
  requestCustomerOtp(phone: string, purpose?: 'CUSTOMER_CLAIM' | 'PASSWORD_RESET' | 'CHECKOUT_RISK') {
    return requestJson<{
      ok: boolean;
      message: string;
      expiresInSeconds: number;
      devOtpCode?: string;
    }>('/api/v1/auth/customer-otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone, ...(purpose ? { purpose } : {}) }),
    });
  },

  customerRegister(payload: {
    phone: string;
    password: string;
    otpCode?: string;
    name?: string;
    email?: string;
    division?: string;
    address?: string;
  }) {
    return requestJson<{ token: string; customer: CustomerRecord }>(
      '/api/v1/auth/customer-register',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  exportCustomerPrivacyData() {
    return requestJson<Record<string, unknown>>('/api/v1/customer/privacy/export', {}, customerBearerToken);
  },

  eraseCustomerPrivacyData() {
    return requestJson<{ erased: boolean }>(
      '/api/v1/customer/privacy/erase',
      { method: 'POST', body: '{}' },
      customerBearerToken
    );
  },

  customerLogin(phone: string, password: string) {
    return requestJson<{ token: string; customer: CustomerRecord }>(
      '/api/v1/auth/customer-login',
      { method: 'POST', body: JSON.stringify({ phone, password }) }
    );
  },

  customerPasswordReset(payload: { phone: string; otpCode: string; newPassword: string }) {
    return requestJson<{ ok: boolean; message: string }>(
      '/api/v1/auth/customer-password-reset',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  getCustomerDashboard() {
    return requestJson<{
      customer: CustomerRecord;
      stats: {
        totalOrders: number;
        deliveredOrders: number;
        activeOrders: number;
        totalSpentBdt: number;
        totalSavedBdt: number;
        digitalDownloadsCount: number;
      };
      orders: Array<
        OrderRecord & {
          paidAmountBdt: number;
          subOrders: SubOrderRecord[];
          dispatch: CourierDispatchRecord | null;
          returnRequests: ReturnRequestRecord[];
          invoice: InvoiceRecordView;
        }
      >;
      invoiceSettings: CourierInvoiceSettings;
      availableOffers: Array<{
        id: string;
        code: string;
        titleBn: string;
        titleEn: string;
        descriptionBn: string;
        descriptionEn: string;
        minOrderBdt: number;
        endsAt: string | null;
      }>;
    }>('/api/v1/customer/me', {}, customerBearerToken);
  },

  updateCustomerProfile(payload: {
    name?: string;
    email?: string;
    division?: string;
    address?: string;
  }) {
    return requestJson<{ customer: CustomerRecord }>(
      '/api/v1/customer/profile',
      { method: 'PATCH', body: JSON.stringify(payload) },
      customerBearerToken
    );
  },

  changeCustomerPassword(currentPassword: string, newPassword: string) {
    return requestJson<{ ok: boolean }>(
      '/api/v1/customer/password',
      { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) },
      customerBearerToken
    );
  },

  submitCustomerReturn(orderNumber: string, payload: { subOrderId?: string; reason: string }) {
    return requestJson<{ returnRequest: ReturnRequestRecord }>(
      `/api/v1/customer/orders/${encodeURIComponent(orderNumber)}/return`,
      { method: 'POST', body: JSON.stringify(payload) },
      customerBearerToken
    );
  },

  async downloadCustomerDigitalAsset(orderNumber: string, itemId: string, fallbackFileName: string) {
    const res = await fetch(
      `/api/v1/customer/orders/${encodeURIComponent(orderNumber)}/downloads/${encodeURIComponent(itemId)}`,
      {
        headers: customerBearerToken ? { Authorization: `Bearer ${customerBearerToken}` } : {},
      }
    );
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'Unable to download digital asset');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackFileName || 'digital-asset.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  // HelloSquare Parity: Incomplete Checkout Capture, Risk Preview, Bundles & Fraud Shield
  recordIncompleteCheckout(payload: {
    phone: string;
    customerName?: string;
    email?: string;
    division?: string;
    district?: string;
    thana?: string;
    address?: string;
    items: Array<{ productId: string; variantId: string; quantity: number }>;
  }) {
    return requestJson<{ recorded: boolean; id: string | null }>(
      '/api/v1/checkout/incomplete',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  getCheckoutRiskPreview(phone: string, subtotalBdt: number) {
    const qs = new URLSearchParams({
      phone,
      subtotalBdt: String(Math.max(0, Math.round(subtotalBdt))),
    });
    return requestJson<{
      codAllowed: boolean;
      requiresVerification: boolean;
      noticeEn: string | null;
      noticeBn: string | null;
    }>(`/api/v1/checkout/risk-preview?${qs.toString()}`);
  },

  getPublicBundles() {
    return requestJson<{ bundles: BundleOfferRecord[] }>('/api/v1/public/bundles');
  },

  checkAdminFraud(payload: { phone?: string; phones?: string[]; subtotalBdt?: number }) {
    return requestJson<{ results: PhoneRiskReport[] }>(
      '/api/v1/admin/fraud/check',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  trustAdminPhone(phone: string, note?: string) {
    return requestJson<{ trusted: FraudTrustedPhone }>(
      '/api/v1/admin/fraud/trust',
      { method: 'POST', body: JSON.stringify({ phone, note }) },
      adminBearerToken
    );
  },

  untrustAdminPhone(phone: string) {
    return requestJson<{ removed: boolean }>(
      `/api/v1/admin/fraud/trust/${encodeURIComponent(phone)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  blockAdminPhone(phone: string, reason?: string) {
    return requestJson<{ blocked: FraudBlocklistEntry }>(
      '/api/v1/admin/fraud/block',
      { method: 'POST', body: JSON.stringify({ phone, reason }) },
      adminBearerToken
    );
  },

  unblockAdminPhone(phone: string) {
    return requestJson<{ removed: boolean }>(
      `/api/v1/admin/fraud/block/${encodeURIComponent(phone)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  updateAdminFraudRules(rules: Partial<FraudRuleConfig>) {
    return requestJson<{ fraudRules: FraudRuleConfig }>(
      '/api/v1/admin/fraud/rules',
      { method: 'PUT', body: JSON.stringify(rules) },
      adminBearerToken
    );
  },

  updateIncompleteCheckout(
    id: string,
    payload: { status?: 'STARTED' | 'CONTACTED' | 'DISMISSED'; note?: string }
  ) {
    return requestJson<{ incompleteCheckout: IncompleteCheckoutRecord }>(
      `/api/v1/admin/incomplete-checkouts/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteIncompleteCheckout(id: string) {
    return requestJson<{ deleted: boolean }>(
      `/api/v1/admin/incomplete-checkouts/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  createBundleOffer(payload: Partial<BundleOfferRecord>) {
    return requestJson<{ bundle: BundleOfferRecord }>(
      '/api/v1/admin/bundles',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteBundleOffer(id: string) {
    return requestJson<{ deleted: boolean }>(
      `/api/v1/admin/bundles/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Unified PIM, Merchandising, Feeds & Comparison
  getProductPim(slug: string, signal?: AbortSignal) {
    return requestJson<{
      productId: string;
      slug: string;
      specGroups: Array<{
        groupId: string;
        groupNameEn: string;
        groupNameBn: string;
        rows: Array<{
          attributeId: string;
          code: string;
          nameEn: string;
          nameBn: string;
          valueEn: string;
          valueBn: string;
          unit: string | null;
          isVariantLevel: boolean;
        }>;
      }>;
      sellerOffers: Array<{
        id: string;
        productId: string;
        variantId: string | null;
        sellerId: string;
        sellerName: string;
        sellerNameBn: string;
        sellerVerified: boolean;
        priceBdt: number;
        compareAtBdt: number | null;
        availableStock: number;
        warrantyEn: string | null;
        warrantyBn: string | null;
        handlingDays: number;
        condition: string;
      }>;
      bundle: {
        id: string;
        slug: string;
        nameEn: string;
        nameBn: string;
        bundleType: string;
        virtualStock: number;
        available: boolean;
        bundlePriceBdt: number;
        componentSumBdt: number;
        savingsBdt: number;
        savingsPct: number;
        components: Array<{
          componentProductId: string;
          componentVariantId: string | null;
          quantity: number;
          titleEn: string;
          titleBn: string;
          slug: string;
        }>;
      } | null;
      relationships: Array<{
        relationType: string;
        product: ProductRecord;
      }>;
    }>(`/api/v1/catalog/products/${encodeURIComponent(slug)}/pim`, signal ? { signal } : {});
  },

  compareCatalogProducts(productIds: string[], signal?: AbortSignal) {
    const qs = new URLSearchParams();
    qs.set('ids', productIds.join(','));
    return requestJson<import('../shared/pimEngine').ProductComparisonMatrix>(
      `/api/v1/catalog/compare?${qs.toString()}`,
      signal ? { signal } : {}
    );
  },

  getAdminPimOverview() {
    return requestJson<{
      attributeGroups: import('../shared/pimEngine').AttributeGroupRecord[];
      attributeDefinitions: import('../shared/pimEngine').AttributeDefinitionRecord[];
      attributeValues: import('../shared/pimEngine').AttributeValueRecord[];
      categoryAttributes: import('../shared/pimEngine').CategoryAttributeMappingRecord[];
      categoryChannelMappings: import('../shared/pimEngine').CategoryChannelMappingRecord[];
      manufacturers: import('../shared/pimEngine').ManufacturerRecord[];
      sellerOffers: import('../shared/pimEngine').SellerOfferRecord[];
      inventoryBatches: import('../shared/pimEngine').InventoryBatchRecord[];
      productRelationships: import('../shared/pimEngine').ProductRelationshipRecord[];
      bundles: import('../shared/merchandisingEngine').ProductBundleRecord[];
      promotions: import('../shared/merchandisingEngine').PromotionRuleRecord[];
      collections: import('../shared/merchandisingEngine').CollectionRecord[];
      seoMetadata: import('../shared/pimEngine').SeoMetadataRecord[];
      catalogRedirects: import('../shared/pimEngine').CatalogRedirectRecord[];
    }>('/api/v1/admin/pim/overview', {}, adminBearerToken);
  },

  upsertPimAttributeGroup(payload: Record<string, unknown>) {
    return requestJson<{ group: import('../shared/pimEngine').AttributeGroupRecord }>(
      '/api/v1/admin/pim/attribute-groups',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  upsertPimAttributeDefinition(payload: Record<string, unknown>) {
    return requestJson<{ attribute: import('../shared/pimEngine').AttributeDefinitionRecord }>(
      '/api/v1/admin/pim/attributes',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deletePimAttributeDefinition(id: string) {
    return requestJson<{ deleted: boolean }>(
      `/api/v1/admin/pim/attributes/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  upsertPimAttributeValue(attributeId: string, payload: Record<string, unknown>) {
    return requestJson<{ value: import('../shared/pimEngine').AttributeValueRecord }>(
      `/api/v1/admin/pim/attributes/${encodeURIComponent(attributeId)}/values`,
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  upsertPimCategoryAttribute(categoryId: string, payload: Record<string, unknown>) {
    return requestJson<{ mapping: import('../shared/pimEngine').CategoryAttributeMappingRecord }>(
      `/api/v1/admin/pim/categories/${encodeURIComponent(categoryId)}/attributes`,
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  getPimProductReadiness(productId: string) {
    return requestJson<{
      readiness: import('../shared/pimEngine').ProductReadinessReport;
      attributeValues: import('../shared/pimEngine').ProductAttributeValueRecord[];
    }>(`/api/v1/admin/pim/products/${encodeURIComponent(productId)}/readiness`, {}, adminBearerToken);
  },

  setPimProductAttributes(productId: string, values: Array<Record<string, unknown>>) {
    return requestJson<{
      attributeValues: import('../shared/pimEngine').ProductAttributeValueRecord[];
    }>(
      `/api/v1/admin/pim/products/${encodeURIComponent(productId)}/attributes`,
      { method: 'PUT', body: JSON.stringify({ values }) },
      adminBearerToken
    );
  },

  generatePimProductVariants(productId: string, payload: Record<string, unknown>) {
    return requestJson<{
      variants: ProductRecord['variants'];
      createdCount: number;
    }>(
      `/api/v1/admin/pim/products/${encodeURIComponent(productId)}/generate-variants`,
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  upsertPimSellerOffer(payload: Record<string, unknown>) {
    return requestJson<{ offer: import('../shared/pimEngine').SellerOfferRecord }>(
      '/api/v1/admin/pim/seller-offers',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deletePimSellerOffer(id: string) {
    return requestJson<{ deleted: boolean }>(
      `/api/v1/admin/pim/seller-offers/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  upsertPimPromotionRule(payload: Record<string, unknown>) {
    return requestJson<{ promotion: import('../shared/merchandisingEngine').PromotionRuleRecord }>(
      '/api/v1/admin/pim/promotions',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deletePimPromotionRule(id: string) {
    return requestJson<{ deleted: boolean }>(
      `/api/v1/admin/pim/promotions/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  simulatePimPromotions(payload: Record<string, unknown>) {
    return requestJson<import('../shared/merchandisingEngine').CartPromotionsSummary>(
      '/api/v1/admin/pim/promotions/simulate',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  upsertPimBundle(payload: Record<string, unknown>) {
    return requestJson<{
      bundle: import('../shared/merchandisingEngine').ProductBundleRecord;
      availability: import('../shared/merchandisingEngine').BundleAvailabilityAndPrice;
    }>(
      '/api/v1/admin/pim/bundles',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deletePimBundle(id: string) {
    return requestJson<{ deleted: boolean }>(
      `/api/v1/admin/pim/bundles/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  upsertPimCollection(payload: Record<string, unknown>) {
    return requestJson<{ collection: import('../shared/merchandisingEngine').CollectionRecord }>(
      '/api/v1/admin/pim/collections',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deletePimCollection(id: string) {
    return requestJson<{ deleted: boolean }>(
      `/api/v1/admin/pim/collections/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  async validatePimFeed(channel: 'GOOGLE_MERCHANT' | 'OPENAI_SHOPPING' | 'META_COMMERCE') {
    const res = await requestJson<{ report: import('../shared/merchantFeeds').FeedValidationReport }>(
      `/api/v1/admin/pim/feeds/${encodeURIComponent(channel)}/validate`,
      {},
      adminBearerToken
    );
    return res.report;
  },

  upsertPimSeoMetadata(payload: Record<string, unknown>) {
    return requestJson<{ seoMetadata: import('../shared/pimEngine').SeoMetadataRecord }>(
      '/api/v1/admin/pim/seo-metadata',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  upsertPimRedirect(payload: Record<string, unknown>) {
    return requestJson<{ redirect: import('../shared/pimEngine').CatalogRedirectRecord }>(
      '/api/v1/admin/pim/redirects',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  getAgentCommerceManifest() {
    return requestJson<Record<string, unknown>>('/api/v1/agent-commerce/manifest.json');
  },

  // Centralized Business & Branding Authority
  getAdminBranding() {
    return requestJson<{ branding: BrandingSettings }>(
      '/api/v1/admin/branding',
      {},
      adminBearerToken
    );
  },

  updateAdminBranding(payload: Partial<BrandingSettings>) {
    return requestJson<{ branding: BrandingSettings }>(
      '/api/v1/admin/branding',
      { method: 'PUT', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  resetAdminBranding() {
    return requestJson<{ branding: BrandingSettings }>(
      '/api/v1/admin/branding/reset',
      { method: 'POST', body: JSON.stringify({}) },
      adminBearerToken
    );
  },

  // Personal Profile, Avatar, Password & Active Sessions
  getAdminMeProfile() {
    return requestJson<{
      profile: AdminPrincipalProfile;
      sessions: AdminSessionView[];
      securityHistory: ActivityLogRecord[];
    }>('/api/v1/admin/me/profile', {}, adminBearerToken);
  },

  updateAdminMeProfile(payload: {
    displayName?: string;
    email?: string;
    phone?: string;
    locale?: 'bn' | 'en';
  }) {
    return requestJson<{ profile: AdminPrincipalProfile }>(
      '/api/v1/admin/me/profile',
      { method: 'PUT', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  uploadAdminMeAvatar(payload: { dataBase64: string; filename?: string }) {
    return requestJson<{ profile: AdminPrincipalProfile; mediaAsset: MediaAssetRecord }>(
      '/api/v1/admin/me/avatar',
      { method: 'POST', body: JSON.stringify(payload) },
      adminBearerToken
    );
  },

  deleteAdminMeAvatar() {
    return requestJson<{ profile: AdminPrincipalProfile }>(
      '/api/v1/admin/me/avatar',
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  changeAdminMePassword(currentPassword: string, newPassword: string) {
    return requestJson<{ ok: boolean; revokedOtherSessions: number }>(
      '/api/v1/admin/me/password',
      { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) },
      adminBearerToken
    );
  },

  revokeAdminMeSession(jti: string) {
    return requestJson<{ ok: boolean; jti: string }>(
      `/api/v1/admin/me/sessions/${encodeURIComponent(jti)}`,
      { method: 'DELETE' },
      adminBearerToken
    );
  },

  // Server-backed Global Admin Search (full DB beyond page 1)
  searchAdmin(q: string, limit = 8) {
    const qs = new URLSearchParams({ q, limit: String(limit) });
    return requestJson<{
      products: Array<{
        id: string;
        slug: string;
        titleEn: string;
        titleBn: string;
        productType: string;
        active: boolean;
        priceBdt: number;
        sku: string;
        imageUrl: string | null;
      }>;
      orders: Array<{
        id: string;
        orderNumber: string;
        customerName: string;
        phone: string;
        status: string;
        totalPayableBdt: number;
        createdAt: string;
      }>;
      customers: Array<{
        id: string;
        name: string;
        phone: string;
        email: string;
        totalOrders: number;
        totalSpentBdt: number;
      }>;
      sellers: Array<{
        id: string;
        storeName: string;
        slug: string;
        status: string;
        verified: boolean;
      }>;
    }>(`/api/v1/admin/search?${qs.toString()}`, {}, adminBearerToken);
  },

  // Idempotent Legacy-to-Canonical Consolidation Migration
  runConsolidationMigration(dryRun = false) {
    return requestJson<{
      dryRun: boolean;
      summary: {
        attributes: { legacyTotal: number; migrated: number; valuesMigrated: number; alreadyCanonical: number };
        promotions: { legacyTotal: number; migrated: number; alreadyCanonical: number };
        redirects: { legacyTotal: number; migrated: number; alreadyCanonical: number };
      };
      executedAt: string;
    }>(
      '/api/v1/admin/consolidation/migrate',
      { method: 'POST', body: JSON.stringify({ dryRun }) },
      adminBearerToken
    );
  },
};

export type PublicStudioPayload = Awaited<ReturnType<typeof api.getPublicStudio>>;
export type CustomerDashboardPayload = Awaited<ReturnType<typeof api.getCustomerDashboard>>;


