import type { ProductRecord } from '../../src/shared/commerce';

export interface ICacheProvider {
  readonly driverName: string;
  get<T>(key: string): T | null;
  set<T>(key: string, value: T, ttlSeconds: number): void;
  invalidatePrefix(prefix: string): void;
  stats(): { entries: number; hits: number; misses: number };
}

export interface SearchQueryInput {
  query?: string;
  categorySlug?: string;
  sellerId?: string;
  inStockOnly?: boolean;
  sort?: 'featured' | 'price_asc' | 'price_desc' | 'newest';
  page?: number;
  limit?: number;
}

export interface ISearchProvider {
  readonly driverName: string;
  searchProducts(
    products: ProductRecord[],
    input: SearchQueryInput
  ): { items: ProductRecord[]; total: number; page: number; totalPages: number };
}

export type BackgroundJobType =
  | 'SEND_ORDER_NOTIFICATION'
  | 'REINDEX_PRODUCT_SEARCH'
  | 'SYNC_COURIER_STATUS'
  | 'SETTLEMENT_DISBURSEMENT'
  | 'DISPATCH_WEBHOOK'
  | 'RELEASE_EXPIRED_RESERVATIONS';

export interface BackgroundJobRecord {
  id: string;
  type: BackgroundJobType;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  attempts: number;
  maxAttempts: number;
  lockedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IJobQueueProvider {
  readonly driverName: string;
  enqueue(type: BackgroundJobType, idempotencyKey: string, payload: Record<string, unknown>): BackgroundJobRecord;
  processBatch(maxJobs: number): Promise<{ processed: number; succeeded: number; failed: number }>;
  listJobs(): BackgroundJobRecord[];
}

export interface IStorageProvider {
  readonly driverName: string;
  resolveSafePath(relativePath: string): string;
  ensureDirectory(): void;
}

export interface IPaymentProvider {
  readonly driverName: string;
  initiatePayment(input: {
    orderId: string;
    orderNumber: string;
    amountBdt: number;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    customerAddress: string;
    customerDivision: string;
    method: 'COD' | 'BKASH' | 'NAGAD' | 'SSLCOMMERZ';
    sandboxMode?: boolean;
    appBaseUrl?: string;
  }): Promise<{
    gatewayRef: string;
    gatewayPaymentId?: string;
    status: 'PENDING_COD' | 'PAYMENT_PENDING';
    redirectUrl?: string;
    instruction: string;
  }>;
}

export interface ILogisticsProvider {
  readonly driverName: string;
  createConsignment(input: {
    subOrderNumber: string;
    division: string;
    recipientName: string;
    phone: string;
  }): {
    courierName: string;
    trackingCode: string;
  };
}

export interface INotificationProvider {
  readonly driverName: string;
  queueOrderConfirmation(orderNumber: string, phone: string, totalBdt: number): void;
}
