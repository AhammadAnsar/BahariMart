import fs from 'node:fs';
import path from 'node:path';
import { scoreCatalogMatch, type ProductRecord } from '../../src/shared/commerce';
import type {
  BackgroundJobRecord,
  BackgroundJobType,
  ICacheProvider,
  IJobQueueProvider,
  ILogisticsProvider,
  INotificationProvider,
  IPaymentProvider,
  ISearchProvider,
  IStorageProvider,
  SearchQueryInput,
} from './interfaces';

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

export class MemoryLruCacheProvider implements ICacheProvider {
  public readonly driverName = 'memory-lru-shared-host';
  private store = new Map<string, CacheEntry>();
  private hits = 0;
  private misses = 0;
  private readonly maxEntries: number;

  constructor(maxEntries = 400) {
    this.maxEntries = maxEntries;
  }

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return null;
    }
    this.hits += 1;
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlSeconds: number): void {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  stats(): { entries: number; hits: number; misses: number } {
    return { entries: this.store.size, hits: this.hits, misses: this.misses };
  }
}

export class BilingualCatalogSearchProvider implements ISearchProvider {
  public readonly driverName = 'bilingual-db-transliteration';

  searchProducts(products: ProductRecord[], input: SearchQueryInput) {
    const query = (input.query ?? '').trim();
    const page = Math.max(1, input.page ?? 1);
    const limit = Math.min(48, Math.max(1, input.limit ?? 12));

    let filtered = products.filter((p) => p.active);

    if (input.categorySlug && input.categorySlug !== 'all') {
      filtered = filtered.filter((p) => p.categorySlug === input.categorySlug);
    }

    if (input.sellerId && input.sellerId !== 'all') {
      filtered = filtered.filter((p) => p.sellerId === input.sellerId);
    }

    if (input.inStockOnly) {
      filtered = filtered.filter((p) =>
        p.variants.some((v) => v.stock - v.reservedStock > 0)
      );
    }

    let scored = filtered.map((p) => ({
      product: p,
      score: query ? scoreCatalogMatch(p, query) : 1,
    }));

    if (query) {
      scored = scored.filter((entry) => entry.score > 0);
    }

    const sortMode = input.sort ?? 'featured';
    scored.sort((a, b) => {
      if (query && b.score !== a.score) return b.score - a.score;
      const minPriceA = Math.min(...a.product.variants.map((v) => v.priceBdt));
      const minPriceB = Math.min(...b.product.variants.map((v) => v.priceBdt));
      if (sortMode === 'price_asc') return minPriceA - minPriceB;
      if (sortMode === 'price_desc') return minPriceB - minPriceA;
      if (sortMode === 'newest') {
        return new Date(b.product.createdAt).getTime() - new Date(a.product.createdAt).getTime();
      }
      return a.product.featuredRank - b.product.featuredRank;
    });

    const total = scored.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    return {
      items: scored.slice(start, start + limit).map((e) => e.product),
      total,
      page: safePage,
      totalPages,
    };
  }
}

export class LocalDiskStorageProvider implements IStorageProvider {
  public readonly driverName = 'local-disk-confined';
  private readonly baseDir: string;

  constructor(storageDir = process.env.STORAGE_DIR || './storage') {
    this.baseDir = path.resolve(process.cwd(), storageDir);
    this.ensureDirectory();
  }

  ensureDirectory(): void {
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  resolveSafePath(relativePath: string): string {
    const resolvedPath = path.resolve(this.baseDir, relativePath);
    if (!resolvedPath.startsWith(this.baseDir + path.sep)) {
      throw new Error('Path traversal outside storage root is prohibited');
    }
    return resolvedPath;
  }
}

export class BdPaymentGatewayProvider implements IPaymentProvider {
  public readonly driverName = 'bd-verified-cod-sslcommerz-bkash-nagad';

  async initiatePayment(input: {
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
  }) {
    const { initiateVerifiedPaymentSession } = await import('./payments');
    return initiateVerifiedPaymentSession({
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      amountBdt: input.amountBdt,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      customerEmail: input.customerEmail,
      customerAddress: input.customerAddress,
      customerDivision: input.customerDivision,
      method: input.method,
      sandboxMode: input.sandboxMode !== false,
      appBaseUrl: input.appBaseUrl || process.env.APP_URL || 'https://baharimart.com',
    });
  }
}

export class BdCourierLogisticsProvider implements ILogisticsProvider {
  public readonly driverName = 'bd-courier-steadfast-pathao';

  createConsignment(input: {
    subOrderNumber: string;
    division: string;
    recipientName: string;
    phone: string;
  }) {
    const isDhaka = input.division.startsWith('Dhaka');
    const courierName = isDhaka ? 'Pathao Parcel Express' : 'Steadfast Nationwide Courier';
    const trackingCode = `${isDhaka ? 'PTH' : 'STF'}-${Math.floor(100000 + Math.random() * 899999)}`;
    return { courierName, trackingCode };
  }
}

export class PersistentJobQueueProvider implements IJobQueueProvider {
  public readonly driverName = 'sql-atomic-persistent-queue';

  constructor(
    private readonly getJobs: () => BackgroundJobRecord[],
    private readonly saveJobs: (jobs: BackgroundJobRecord[]) => void,
    private readonly executeJob?: (job: BackgroundJobRecord) => Promise<void>,
    private readonly atomicHooks?: {
      claimPending: (maxJobs: number) => BackgroundJobRecord[];
      finalize: (jobId: string, status: 'COMPLETED' | 'FAILED', lastError: string | null) => void;
    }
  ) {}

  enqueue(
    type: BackgroundJobType,
    idempotencyKey: string,
    payload: Record<string, unknown>
  ): BackgroundJobRecord {
    const jobs = this.getJobs();
    const existing = jobs.find((j) => j.idempotencyKey === idempotencyKey);
    if (existing) return existing;

    const now = new Date().toISOString();
    const record: BackgroundJobRecord = {
      id: `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      idempotencyKey,
      payload,
      status: 'PENDING',
      attempts: 0,
      maxAttempts: 3,
      lockedAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };

    const nextJobs = [record, ...jobs];
    this.saveJobs(nextJobs);
    return record;
  }

  async processBatch(maxJobs = 10) {
    let candidates: BackgroundJobRecord[];
    if (this.atomicHooks) {
      candidates = this.atomicHooks.claimPending(maxJobs);
    } else {
      const jobs = this.getJobs();
      const nowIso = new Date().toISOString();
      candidates = jobs
        .filter((j) => j.status === 'PENDING' || (j.status === 'FAILED' && j.attempts < j.maxAttempts))
        .slice(0, maxJobs);
      for (const job of candidates) {
        job.status = 'PROCESSING';
        job.lockedAt = nowIso;
        job.attempts += 1;
        job.updatedAt = nowIso;
      }
      this.saveJobs(jobs);
    }

    let succeeded = 0;
    let failed = 0;

    for (const job of candidates) {
      try {
        if (this.executeJob) {
          await this.executeJob(job);
        }
        if (this.atomicHooks) {
          this.atomicHooks.finalize(job.id, 'COMPLETED', null);
        } else {
          job.status = 'COMPLETED';
          job.lockedAt = null;
          job.lastError = null;
          job.updatedAt = new Date().toISOString();
        }
        succeeded += 1;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Job execution error';
        if (this.atomicHooks) {
          this.atomicHooks.finalize(job.id, 'FAILED', errMsg);
        } else {
          job.status = 'FAILED';
          job.lockedAt = null;
          job.lastError = errMsg;
          job.updatedAt = new Date().toISOString();
        }
        failed += 1;
      }
    }

    if (!this.atomicHooks) {
      this.saveJobs(this.getJobs());
    }
    return {
      processed: candidates.length,
      succeeded,
      failed,
    };
  }

  listJobs(): BackgroundJobRecord[] {
    return this.getJobs();
  }
}

export class OutboxNotificationProvider implements INotificationProvider {
  public readonly driverName = 'outbox-job-queue';

  constructor(private readonly queue: IJobQueueProvider) {}

  queueOrderConfirmation(orderNumber: string, phone: string, totalBdt: number): void {
    this.queue.enqueue('SEND_ORDER_NOTIFICATION', `notify:${orderNumber}`, {
      orderNumber,
      phoneMasked: phone.replace(/^(\d{3})\d{5}(\d{3})$/, '$1*****$2'),
      totalBdt,
      channel: 'SMS_AND_EMAIL',
    });
  }
}
