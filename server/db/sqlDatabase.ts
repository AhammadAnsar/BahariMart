import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseState } from './store';
import type { BackgroundJobRecord } from '../providers/interfaces';
import type { ActivityLogRecord } from '../../src/shared/financeAndAccess';
import { encryptSecret, isEncryptedSecret } from '../security/crypto';

import { assertBalancedJournal, bdtToPoisha, type JournalPostingInput } from '../../src/shared/money';

export interface PaymentIntentRow {
  id: string;
  orderId: string;
  orderNumber: string;
  gateway: 'BKASH' | 'NAGAD' | 'SSLCOMMERZ';
  environment?: 'sandbox' | 'live';
  gatewayPaymentId: string | null;
  amountBdt: number;
  currency: string;
  status: 'INITIATED' | 'VERIFIED' | 'FAILED' | 'CANCELLED' | 'REFUNDED';
  verifiedTrxId: string | null;
  rawVerificationJson: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdempotencyRecordRow {
  scopeKey: string;
  idemKey: string;
  requestHash: string;
  orderId: string;
  createdAt: string;
}

export interface DigitalAssetRow {
  id: string;
  productId: string;
  variantId: string;
  storageRelPath: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  version: string;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntryRow {
  id: string;
  journalId: string;
  accountCode: string;
  direction: 'DEBIT' | 'CREDIT';
  amountPoisha: number;
  currency: string;
  sellerId: string | null;
  orderId: string | null;
  referenceId: string | null;
  memo: string;
  createdAt: string;
}

export interface OtpChallengeRow {
  id: string;
  phone: string;
  purpose: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

export interface AccountSecurityRow {
  accountType: 'ADMIN' | 'STAFF' | 'SELLER' | 'CUSTOMER';
  accountId: string;
  tokenVersion: number;
  mfaEnabled: boolean;
  mfaSecretEnc: string | null;
  mfaRecoveryHashes: string[];
  updatedAt: string;
}

export interface AuthLockoutRow {
  identifier: string;
  failedAttempts: number;
  lockedUntil: string | null;
  updatedAt: string;
}

const MIGRATIONS: Array<{ version: number; name: string; sql: string }> = [
  {
    version: 1,
    name: '001_initial_relational_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_account (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        password_hash TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        permissions_json TEXT NOT NULL,
        is_system INTEGER NOT NULL CHECK (is_system IN (0, 1)),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS staff_users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT NOT NULL,
        role_id TEXT NOT NULL REFERENCES roles(id),
        status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'SUSPENDED')),
        last_login_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS staff_credentials (
        staff_id TEXT PRIMARY KEY REFERENCES staff_users(id) ON DELETE CASCADE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sellers (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        store_name TEXT NOT NULL,
        store_name_bn TEXT NOT NULL,
        owner_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT NOT NULL,
        city TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'PENDING', 'SUSPENDED')),
        verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
        commission_rate_pct REAL NOT NULL CHECK (commission_rate_pct >= 0 AND commission_rate_pct <= 100),
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS seller_credentials (
        seller_id TEXT PRIMARY KEY REFERENCES sellers(id) ON DELETE CASCADE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        phone TEXT NOT NULL UNIQUE,
        email TEXT,
        name TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'BLOCKED')),
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customer_credentials (
        customer_phone TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        seller_id TEXT NOT NULL REFERENCES sellers(id),
        slug TEXT NOT NULL UNIQUE,
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        featured_rank INTEGER NOT NULL DEFAULT 100,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS product_variants (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        sku TEXT NOT NULL,
        price_bdt REAL NOT NULL CHECK (price_bdt >= 0),
        stock INTEGER NOT NULL CHECK (stock >= 0),
        reserved_stock INTEGER NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
        unlimited_stock INTEGER NOT NULL DEFAULT 0 CHECK (unlimited_stock IN (0, 1))
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        order_number TEXT NOT NULL UNIQUE,
        idempotency_key TEXT NOT NULL UNIQUE,
        customer_id TEXT,
        phone TEXT NOT NULL,
        payment_method TEXT NOT NULL,
        payment_status TEXT NOT NULL CHECK (
          payment_status IN ('PENDING_COD', 'PAYMENT_PENDING', 'PARTIAL_PAID', 'PAID', 'PAID_SANDBOX', 'REFUNDED', 'FAILED')
        ),
        paid_amount_bdt REAL NOT NULL DEFAULT 0 CHECK (paid_amount_bdt >= 0),
        total_payable_bdt REAL NOT NULL CHECK (total_payable_bdt >= 0),
        gateway_ref TEXT NOT NULL,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sub_orders (
        id TEXT PRIMARY KEY,
        sub_order_number TEXT NOT NULL UNIQUE,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        seller_id TEXT NOT NULL,
        status TEXT NOT NULL,
        net_seller_payout_bdt REAL NOT NULL CHECK (net_seller_payout_bdt >= 0),
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        tx_number TEXT NOT NULL UNIQUE,
        order_id TEXT,
        order_number TEXT,
        gateway_method TEXT NOT NULL,
        type TEXT NOT NULL,
        amount_bdt REAL NOT NULL,
        status TEXT NOT NULL,
        reference TEXT NOT NULL,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settlements (
        id TEXT PRIMARY KEY,
        seller_id TEXT NOT NULL,
        amount_bdt REAL NOT NULL CHECK (amount_bdt > 0),
        status TEXT NOT NULL CHECK (status IN ('REQUESTED', 'PAID')),
        data_json TEXT NOT NULL,
        requested_at TEXT NOT NULL,
        paid_at TEXT
      );

      CREATE TABLE IF NOT EXISTS returns (
        id TEXT PRIMARY KEY,
        order_number TEXT NOT NULL,
        sub_order_id TEXT NOT NULL,
        seller_id TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        refund_amount_bdt REAL NOT NULL CHECK (refund_amount_bdt >= 0),
        status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS background_jobs (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
        locked_at TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_collections (
        collection_key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_products_seller ON products(seller_id);
      CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);
      CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders(phone);
      CREATE INDEX IF NOT EXISTS idx_sub_orders_order ON sub_orders(order_id);
      CREATE INDEX IF NOT EXISTS idx_sub_orders_seller ON sub_orders(seller_id);
      CREATE INDEX IF NOT EXISTS idx_jobs_status ON background_jobs(status);
    `,
  },
  {
    version: 2,
    name: '002_security_controls_mfa_otp_payments_audit',
    sql: `
      CREATE TABLE IF NOT EXISTS account_security (
        account_type TEXT NOT NULL CHECK (account_type IN ('ADMIN', 'STAFF', 'SELLER', 'CUSTOMER')),
        account_id TEXT NOT NULL,
        token_version INTEGER NOT NULL DEFAULT 1 CHECK (token_version >= 1),
        mfa_enabled INTEGER NOT NULL DEFAULT 0 CHECK (mfa_enabled IN (0, 1)),
        mfa_secret_enc TEXT,
        mfa_recovery_hashes_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL,
        PRIMARY KEY (account_type, account_id)
      );

      CREATE TABLE IF NOT EXISTS revoked_tokens (
        jti TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL,
        revoked_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS otp_challenges (
        id TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        purpose TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
        expires_at TEXT NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_lockouts (
        identifier TEXT PRIMARY KEY,
        failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
        locked_until TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payment_intents (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        order_number TEXT NOT NULL,
        gateway TEXT NOT NULL CHECK (gateway IN ('BKASH', 'NAGAD', 'SSLCOMMERZ')),
        gateway_payment_id TEXT,
        amount_bdt REAL NOT NULL CHECK (amount_bdt >= 0),
        currency TEXT NOT NULL DEFAULT 'BDT',
        status TEXT NOT NULL CHECK (status IN ('INITIATED', 'VERIFIED', 'FAILED', 'CANCELLED', 'REFUNDED')),
        verified_trx_id TEXT UNIQUE,
        raw_verification_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS processed_webhook_events (
        event_key TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        processed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT,
        actor_name TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        resource TEXT NOT NULL,
        resource_id TEXT,
        outcome TEXT NOT NULL DEFAULT 'SUCCESS',
        ip TEXT,
        summary TEXT NOT NULL,
        metadata_json TEXT,
        at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhook_secrets (
        webhook_id TEXT PRIMARY KEY,
        secret_enc TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_otp_phone_purpose ON otp_challenges(phone, purpose);
      CREATE INDEX IF NOT EXISTS idx_payment_intents_order ON payment_intents(order_number);
      CREATE INDEX IF NOT EXISTS idx_payment_intents_gw_id ON payment_intents(gateway_payment_id);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_at ON audit_logs(at DESC);
      CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens(expires_at);
    `,
  },
  {
    version: 3,
    name: '003_relational_normalization_and_concurrency',
    sql: `
      CREATE TABLE IF NOT EXISTS store_meta (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
        updated_at TEXT NOT NULL
      );
      INSERT OR IGNORE INTO store_meta (id, revision, updated_at) VALUES (1, 1, datetime('now'));

      CREATE TABLE IF NOT EXISTS order_sequences (
        seq_key TEXT PRIMARY KEY,
        last_value INTEGER NOT NULL DEFAULT 0 CHECK (last_value >= 0),
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS order_items (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        sub_order_id TEXT NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
        seller_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        variant_id TEXT NOT NULL,
        sku TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        unit_price_poisha INTEGER NOT NULL CHECK (unit_price_poisha >= 0),
        line_total_poisha INTEGER NOT NULL CHECK (line_total_poisha >= 0),
        fulfillment_mode TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS inventory_reservations (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        product_id TEXT NOT NULL,
        variant_id TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED', 'EXPIRED')),
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS idempotency_records (
        scope_key TEXT NOT NULL,
        idem_key TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (scope_key, idem_key)
      );

      CREATE TABLE IF NOT EXISTS ledger_entries (
        id TEXT PRIMARY KEY,
        journal_id TEXT NOT NULL,
        account_code TEXT NOT NULL,
        direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
        amount_poisha INTEGER NOT NULL CHECK (amount_poisha > 0),
        currency TEXT NOT NULL DEFAULT 'BDT',
        seller_id TEXT,
        order_id TEXT,
        reference_id TEXT,
        memo TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS digital_assets (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        variant_id TEXT NOT NULL,
        storage_rel_path TEXT NOT NULL,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL CHECK (byte_size > 0),
        sha256 TEXT NOT NULL,
        version TEXT NOT NULL DEFAULT 'v1',
        uploaded_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (product_id, variant_id)
      );

      CREATE TABLE IF NOT EXISTS telemetry_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        query TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS redirect_hit_deltas (
        redirect_id TEXT PRIMARY KEY,
        hits_delta INTEGER NOT NULL DEFAULT 0 CHECK (hits_delta >= 0),
        updated_at TEXT NOT NULL
      );

      ALTER TABLE payment_intents ADD COLUMN environment TEXT NOT NULL DEFAULT 'live';

      CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
      CREATE INDEX IF NOT EXISTS idx_order_items_sub ON order_items(sub_order_id);
      CREATE INDEX IF NOT EXISTS idx_reservations_status_exp ON inventory_reservations(status, expires_at);
      CREATE INDEX IF NOT EXISTS idx_reservations_order ON inventory_reservations(order_id);
      CREATE INDEX IF NOT EXISTS idx_ledger_journal ON ledger_entries(journal_id);
      CREATE INDEX IF NOT EXISTS idx_ledger_seller ON ledger_entries(seller_id);
      CREATE INDEX IF NOT EXISTS idx_ledger_order ON ledger_entries(order_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_intents_gw_env_trx
        ON payment_intents(gateway, environment, verified_trx_id)
        WHERE verified_trx_id IS NOT NULL;
    `,
  },
];

const COLLECTION_KEYS: Array<keyof DatabaseState> = [
  'tags',
  'topics',
  'events',
  'offers',
  'posts',
  'pages',
  'brands',
  'categories',
  'attributes',
  'sizeGuides',
  'reviews',
  'wishlists',
  'couriers',
  'courierInvoiceSettings',
  'courierDispatches',
  'courierReturnRequests',
  'courierPickupRequests',
  'courierPayments',
  'paymentGateways',
  'taxRules',
  'shippingZones',
  'studioState',
  'mediaLibrary',
  'comments',
  'projects',
  'cmsForms',
  'formSubmissions',
  'marketingConfig',
  'campaigns',
  'socialPosts',
  'newsletterSubscribers',
  'newsletterCampaigns',
  'seoConfig',
  'redirections',
  'telemetryStats',
  'extensions',
  'webhooks',
  'customCode',
  'licenseKeys',
  'systemSettings',
  'flashSalesSeeded',
  'incompleteCheckouts',
  'fraudBlocklist',
  'fraudTrustedPhones',
  'fraudRules',
  'bundleOffers',
];

export class SqlCommerceDatabase {
  public readonly dbPath: string;
  private readonly db: DatabaseSync;
  private txDepth = 0;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      const dir = path.dirname(dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = FULL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 8000;');
    this.runMigrations();
  }

  public close(): void {
    this.db.close();
  }

  public ping(): boolean {
    const row = this.db.prepare('SELECT 1 AS ok').get() as { ok?: number } | undefined;
    return row?.ok === 1;
  }

  public getRevision(): number {
    const row = this.db.prepare('SELECT revision FROM store_meta WHERE id = 1').get() as
      | { revision?: number }
      | undefined;
    return Number(row?.revision ?? 1);
  }

  private bumpRevisionInsideTx(nowIso: string): number {
    this.db
      .prepare('UPDATE store_meta SET revision = revision + 1, updated_at = ? WHERE id = 1')
      .run(nowIso);
    return this.getRevision();
  }

  private runMigrations(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.db
      .prepare('SELECT version FROM schema_migrations')
      .all() as Array<{ version: number }>;
    const applied = new Set(appliedRows.map((r) => Number(r.version)));

    for (const mig of MIGRATIONS) {
      if (applied.has(mig.version)) continue;
      this.inTransaction(() => {
        this.db.exec(mig.sql);
        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(mig.version, mig.name, new Date().toISOString());
      });
    }
  }

  public inTransaction<T>(fn: () => T): T {
    if (this.txDepth > 0) {
      const spName = `sp_${this.txDepth}`;
      this.txDepth += 1;
      this.db.exec(`SAVEPOINT ${spName}`);
      try {
        const result = fn();
        this.db.exec(`RELEASE SAVEPOINT ${spName}`);
        return result;
      } catch (err) {
        try {
          this.db.exec(`ROLLBACK TO SAVEPOINT ${spName}`);
          this.db.exec(`RELEASE SAVEPOINT ${spName}`);
        } catch {
          // Ignore nested savepoint rollback failure
        }
        throw err;
      } finally {
        this.txDepth -= 1;
      }
    }

    this.txDepth = 1;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure if connection already rolled back
      }
      throw err;
    } finally {
      this.txDepth = 0;
    }
  }

  public isInitialized(): boolean {
    const row = this.db
      .prepare('SELECT COUNT(*) as cnt FROM sellers')
      .get() as { cnt: number } | undefined;
    return Number(row?.cnt ?? 0) > 0;
  }

  /**
   * Synchronizes full relational tables inside a single ACID SQL transaction,
   * enforcing all PRIMARY KEY, FOREIGN KEY, UNIQUE, and CHECK constraints.
   */
  public writeFullState(state: DatabaseState): void {
    const nowIso = new Date().toISOString();

    // Ensure courier credentials are encrypted at rest before saving to SQL
    const encryptedCouriers = (state.couriers || []).map((c) => {
      const creds = c.credentials;
      if (!creds) return c;
      const nextExtra: Record<string, string> = {};
      if (creds.extraSecrets) {
        for (const [k, v] of Object.entries(creds.extraSecrets)) {
          nextExtra[k] = v ? (isEncryptedSecret(v) ? v : encryptSecret(v)) : '';
        }
      }
      return {
        ...c,
        credentials: {
          ...creds,
          apiKey: creds.apiKey ? (isEncryptedSecret(creds.apiKey) ? creds.apiKey : encryptSecret(creds.apiKey)) : '',
          secretKey: creds.secretKey
            ? isEncryptedSecret(creds.secretKey)
              ? creds.secretKey
              : encryptSecret(creds.secretKey)
            : '',
          webhookSecretToken: creds.webhookSecretToken
            ? isEncryptedSecret(creds.webhookSecretToken)
              ? creds.webhookSecretToken
              : encryptSecret(creds.webhookSecretToken)
            : '',
          extraSecrets: nextExtra,
        },
      };
    });
    state.couriers = encryptedCouriers;

    this.inTransaction(() => {
      // Preserve child-table ordering for foreign keys
      this.db.exec('DELETE FROM staff_credentials;');
      this.db.exec('DELETE FROM staff_users;');
      this.db.exec('DELETE FROM roles;');
      this.db.exec('DELETE FROM seller_credentials;');
      this.db.exec('DELETE FROM product_variants;');
      this.db.exec('DELETE FROM products;');
      this.db.exec('DELETE FROM sellers;');
      this.db.exec('DELETE FROM customer_credentials;');
      this.db.exec('DELETE FROM customers;');
      this.db.exec('DELETE FROM sub_orders;');
      this.db.exec('DELETE FROM returns;');
      this.db.exec('DELETE FROM settlements;');
      this.db.exec('DELETE FROM transactions;');

      // Note: Do not blindly wipe orders if payment_intents reference them; upsert orders and remove deleted ones cleanly.
      const existingOrderIds = new Set(
        (this.db.prepare('SELECT id FROM orders').all() as Array<{ id: string }>).map((r) => r.id)
      );
      const nextOrderIds = new Set((state.orders || []).map((o) => o.id));
      for (const oldId of existingOrderIds) {
        if (!nextOrderIds.has(oldId)) {
          this.db.prepare('DELETE FROM orders WHERE id = ?').run(oldId);
        }
      }

      // Admin account
      this.db
        .prepare(
          'INSERT INTO admin_account (id, password_hash, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at'
        )
        .run(state.adminPasswordHash ?? null, nowIso);

      // Roles
      const insertRole = this.db.prepare(
        'INSERT INTO roles (id, name, description, permissions_json, is_system, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      );
      for (const r of state.roles || []) {
        insertRole.run(
          r.id,
          r.name,
          r.description || '',
          JSON.stringify(r.permissions || []),
          r.isSystem ? 1 : 0,
          r.createdAt || nowIso
        );
      }

      // Staff users & credentials
      const insertStaff = this.db.prepare(
        'INSERT INTO staff_users (id, name, email, phone, role_id, status, last_login_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const u of state.staffUsers || []) {
        insertStaff.run(
          u.id,
          u.name,
          u.email.toLowerCase(),
          u.phone || '',
          u.roleId,
          u.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
          u.lastLoginAt ?? null,
          u.createdAt || nowIso
        );
      }
      const insertStaffCred = this.db.prepare(
        'INSERT INTO staff_credentials (staff_id, email, password_hash) VALUES (?, ?, ?)'
      );
      for (const sc of state.staffCredentials || []) {
        if ((state.staffUsers || []).some((u) => u.id === sc.staffId)) {
          insertStaffCred.run(sc.staffId, sc.email.toLowerCase(), sc.passwordHash);
        }
      }

      // Sellers & credentials
      const insertSeller = this.db.prepare(
        `INSERT INTO sellers (
          id, slug, store_name, store_name_bn, owner_name, email, phone, city,
          status, verified, commission_rate_pct, data_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const s of state.sellers || []) {
        insertSeller.run(
          s.id,
          s.slug,
          s.storeName,
          s.storeNameBn || s.storeName,
          s.ownerName || s.storeName,
          s.email.toLowerCase(),
          s.phone || '',
          s.city || 'Dhaka',
          s.status === 'PENDING' || s.status === 'SUSPENDED' ? s.status : 'ACTIVE',
          s.verified ? 1 : 0,
          Math.max(0, Math.min(100, Number(s.commissionRatePct ?? 10))),
          JSON.stringify(s),
          (s as unknown as { createdAt?: string; joinedAt?: string }).createdAt ||
            (s as unknown as { joinedAt?: string }).joinedAt ||
            nowIso
        );
      }
      const insertSellerCred = this.db.prepare(
        'INSERT INTO seller_credentials (seller_id, email, password_hash) VALUES (?, ?, ?)'
      );
      for (const sc of state.sellerCredentials || []) {
        if ((state.sellers || []).some((s) => s.id === sc.sellerId)) {
          insertSellerCred.run(sc.sellerId, sc.email.toLowerCase(), sc.passwordHash);
        }
      }

      // Customers & credentials
      const insertCustomer = this.db.prepare(
        'INSERT INTO customers (id, phone, email, name, status, data_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const c of state.customers || []) {
        insertCustomer.run(
          c.id,
          c.phone,
          c.email ?? null,
          c.name,
          c.status === 'BLOCKED' ? 'BLOCKED' : 'ACTIVE',
          JSON.stringify(c),
          c.createdAt || nowIso
        );
      }
      const insertCustomerCred = this.db.prepare(
        'INSERT INTO customer_credentials (customer_phone, password_hash, updated_at) VALUES (?, ?, ?)'
      );
      for (const cc of state.customerCredentials || []) {
        insertCustomerCred.run(cc.customerPhone, cc.passwordHash, cc.updatedAt || nowIso);
      }

      // Products & variants (enforces CHECK(stock >= 0) and FOREIGN KEY seller_id)
      const insertProduct = this.db.prepare(
        'INSERT INTO products (id, seller_id, slug, active, featured_rank, data_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      const insertVariant = this.db.prepare(
        'INSERT INTO product_variants (id, product_id, sku, price_bdt, stock, reserved_stock, unlimited_stock) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      const sellerIdSet = new Set((state.sellers || []).map((s) => s.id));
      for (const p of state.products || []) {
        if (!sellerIdSet.has(p.sellerId)) continue;
        insertProduct.run(
          p.id,
          p.sellerId,
          p.slug,
          p.active ? 1 : 0,
          Number(p.featuredRank ?? 100),
          JSON.stringify(p),
          p.createdAt || nowIso
        );
        for (const v of p.variants || []) {
          insertVariant.run(
            v.id,
            p.id,
            v.sku || v.id,
            Math.max(0, Number(v.priceBdt ?? 0)),
            Math.max(0, Math.floor(Number(v.stock ?? 0))),
            Math.max(0, Math.floor(Number(v.reservedStock ?? 0))),
            v.unlimitedStock ? 1 : 0
          );
        }
      }

      // Orders (upsert so payment_intents foreign keys remain valid)
      const upsertOrder = this.db.prepare(
        `INSERT INTO orders (
          id, order_number, idempotency_key, customer_id, phone, payment_method,
          payment_status, paid_amount_bdt, total_payable_bdt, gateway_ref, data_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          order_number = excluded.order_number,
          idempotency_key = excluded.idempotency_key,
          customer_id = excluded.customer_id,
          phone = excluded.phone,
          payment_method = excluded.payment_method,
          payment_status = excluded.payment_status,
          paid_amount_bdt = excluded.paid_amount_bdt,
          total_payable_bdt = excluded.total_payable_bdt,
          gateway_ref = excluded.gateway_ref,
          data_json = excluded.data_json`
      );
      for (const o of state.orders || []) {
        upsertOrder.run(
          o.id,
          o.orderNumber,
          o.idempotencyKey || o.orderNumber,
          o.customerId ?? null,
          o.phone,
          o.paymentMethod,
          o.paymentStatus,
          Math.max(0, Number(o.paidAmountBdt ?? 0)),
          Math.max(0, Number(o.totalPayableBdt ?? 0)),
          o.gatewayRef || '',
          JSON.stringify(o),
          o.createdAt || nowIso
        );
      }

      // Sub-orders & normalized order_items (A05)
      this.db.exec('DELETE FROM order_items;');
      const insertSub = this.db.prepare(
        `INSERT INTO sub_orders (
          id, sub_order_number, order_id, seller_id, status, net_seller_payout_bdt,
          data_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertOrderItem = this.db.prepare(
        `INSERT INTO order_items (
          id, order_id, sub_order_id, seller_id, product_id, variant_id, sku,
          quantity, unit_price_poisha, line_total_poisha, fulfillment_mode, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const validOrderIds = new Set((state.orders || []).map((o) => o.id));
      for (const sub of state.subOrders || []) {
        if (!validOrderIds.has(sub.orderId)) continue;
        insertSub.run(
          sub.id,
          sub.subOrderNumber,
          sub.orderId,
          sub.sellerId,
          sub.status,
          Math.max(0, Number(sub.netSellerPayoutBdt ?? 0)),
          JSON.stringify(sub),
          sub.createdAt || nowIso,
          sub.updatedAt || nowIso
        );
        const subItems = Array.isArray(sub.items) ? sub.items : [];
        for (let idx = 0; idx < subItems.length; idx += 1) {
          const item = subItems[idx];
          insertOrderItem.run(
            `${sub.id}:item:${idx}`,
            sub.orderId,
            sub.id,
            sub.sellerId,
            item.productId,
            item.variantId,
            item.sku || item.variantId,
            Math.max(1, Math.floor(Number(item.quantity ?? 1))),
            Math.max(0, bdtToPoisha(Number(item.unitPriceBdt ?? 0))),
            Math.max(0, bdtToPoisha(Number(item.lineTotalBdt ?? 0))),
            item.fulfillmentMode || 'physical',
            sub.createdAt || nowIso
          );
        }
      }

      // Transactions
      const insertTx = this.db.prepare(
        `INSERT INTO transactions (
          id, tx_number, order_id, order_number, gateway_method, type,
          amount_bdt, status, reference, data_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const tx of state.transactions || []) {
        insertTx.run(
          tx.id,
          tx.txNumber,
          tx.orderId ?? null,
          tx.orderNumber ?? null,
          tx.gatewayMethod,
          tx.type,
          Number(tx.amountBdt ?? 0),
          tx.status,
          tx.reference || '',
          JSON.stringify(tx),
          tx.createdAt || nowIso
        );
      }

      // Settlements
      const insertSettlement = this.db.prepare(
        'INSERT INTO settlements (id, seller_id, amount_bdt, status, data_json, requested_at, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const st of state.settlements || []) {
        insertSettlement.run(
          st.id,
          st.sellerId,
          Math.max(1, Number(st.amountBdt ?? 1)),
          st.status === 'PAID' ? 'PAID' : 'REQUESTED',
          JSON.stringify(st),
          st.requestedAt || nowIso,
          st.paidAt ?? null
        );
      }

      // Returns
      const insertReturn = this.db.prepare(
        'INSERT INTO returns (id, order_number, sub_order_id, seller_id, customer_phone, refund_amount_bdt, status, data_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const ret of state.returns || []) {
        insertReturn.run(
          ret.id,
          ret.orderNumber,
          ret.subOrderId,
          ret.sellerId,
          ret.customerPhone,
          Math.max(0, Number(ret.refundAmountBdt ?? 0)),
          ret.status,
          JSON.stringify(ret),
          ret.createdAt || nowIso
        );
      }

      // Background jobs
      this.db.exec('DELETE FROM background_jobs;');
      const insertJob = this.db.prepare(
        `INSERT INTO background_jobs (
          id, type, idempotency_key, payload_json, status, attempts,
          max_attempts, locked_at, last_error, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const j of state.jobs || []) {
        insertJob.run(
          j.id,
          j.type,
          j.idempotencyKey,
          JSON.stringify(j.payload || {}),
          j.status,
          Number(j.attempts ?? 0),
          Math.max(1, Number(j.maxAttempts ?? 3)),
          j.lockedAt ?? null,
          j.lastError ?? null,
          j.createdAt || nowIso,
          j.updatedAt || nowIso
        );
      }

      // App collections (CMS, Studio, SEO, Couriers, Settings, etc.)
      const upsertColl = this.db.prepare(
        `INSERT INTO app_collections (collection_key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(collection_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      );
      for (const key of COLLECTION_KEYS) {
        const val = state[key];
        if (val !== undefined) {
          upsertColl.run(String(key), JSON.stringify(val), nowIso);
        }
      }
      this.bumpRevisionInsideTx(nowIso);
    });
  }

  public readFullState(defaultFactory: () => DatabaseState): DatabaseState {
    const base = defaultFactory();

    const adminRow = this.db
      .prepare('SELECT password_hash FROM admin_account WHERE id = 1')
      .get() as { password_hash: string | null } | undefined;
    base.adminPasswordHash = adminRow?.password_hash ?? null;

    const rolesRows = this.db.prepare('SELECT * FROM roles').all() as Array<{
      id: string;
      name: string;
      description: string;
      permissions_json: string;
      is_system: number;
      created_at: string;
    }>;
    if (rolesRows.length > 0) {
      base.roles = rolesRows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        permissions: JSON.parse(r.permissions_json),
        isSystem: r.is_system === 1,
        createdAt: r.created_at,
      }));
    }

    const staffRows = this.db.prepare('SELECT * FROM staff_users').all() as Array<{
      id: string;
      name: string;
      email: string;
      phone: string;
      role_id: string;
      status: 'ACTIVE' | 'SUSPENDED';
      last_login_at: string | null;
      created_at: string;
    }>;
    base.staffUsers = staffRows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      roleId: u.role_id,
      status: u.status,
      lastLoginAt: u.last_login_at,
      createdAt: u.created_at,
    }));

    const staffCredRows = this.db.prepare('SELECT * FROM staff_credentials').all() as Array<{
      staff_id: string;
      email: string;
      password_hash: string;
    }>;
    base.staffCredentials = staffCredRows.map((sc) => ({
      staffId: sc.staff_id,
      email: sc.email,
      passwordHash: sc.password_hash,
    }));

    const sellerRows = this.db.prepare('SELECT data_json FROM sellers').all() as Array<{ data_json: string }>;
    if (sellerRows.length > 0) {
      base.sellers = sellerRows.map((r) => JSON.parse(r.data_json));
    }

    const sellerCredRows = this.db.prepare('SELECT * FROM seller_credentials').all() as Array<{
      seller_id: string;
      email: string;
      password_hash: string;
    }>;
    base.sellerCredentials = sellerCredRows.map((sc) => ({
      sellerId: sc.seller_id,
      email: sc.email,
      passwordHash: sc.password_hash,
    }));

    const custRows = this.db.prepare('SELECT data_json FROM customers').all() as Array<{ data_json: string }>;
    base.customers = custRows.map((r) => JSON.parse(r.data_json));

    const custCredRows = this.db.prepare('SELECT * FROM customer_credentials').all() as Array<{
      customer_phone: string;
      password_hash: string;
      updated_at: string;
    }>;
    base.customerCredentials = custCredRows.map((cc) => ({
      customerPhone: cc.customer_phone,
      passwordHash: cc.password_hash,
      updatedAt: cc.updated_at,
    }));

    const prodRows = this.db
      .prepare('SELECT data_json FROM products ORDER BY featured_rank ASC')
      .all() as Array<{ data_json: string }>;
    if (prodRows.length > 0) {
      base.products = prodRows.map((r) => JSON.parse(r.data_json));
    }

    const orderRows = this.db
      .prepare('SELECT data_json FROM orders ORDER BY created_at DESC')
      .all() as Array<{ data_json: string }>;
    base.orders = orderRows.map((r) => JSON.parse(r.data_json));

    const subRows = this.db
      .prepare('SELECT data_json FROM sub_orders ORDER BY created_at DESC')
      .all() as Array<{ data_json: string }>;
    base.subOrders = subRows.map((r) => JSON.parse(r.data_json));

    const txRows = this.db
      .prepare('SELECT data_json FROM transactions ORDER BY created_at DESC')
      .all() as Array<{ data_json: string }>;
    base.transactions = txRows.map((r) => JSON.parse(r.data_json));

    const settlementRows = this.db
      .prepare('SELECT data_json FROM settlements ORDER BY requested_at DESC')
      .all() as Array<{ data_json: string }>;
    base.settlements = settlementRows.map((r) => JSON.parse(r.data_json));

    const returnRows = this.db
      .prepare('SELECT data_json FROM returns ORDER BY created_at DESC')
      .all() as Array<{ data_json: string }>;
    base.returns = returnRows.map((r) => JSON.parse(r.data_json));

    const jobRows = this.db
      .prepare('SELECT * FROM background_jobs ORDER BY created_at DESC')
      .all() as Array<{
      id: string;
      type: BackgroundJobRecord['type'];
      idempotency_key: string;
      payload_json: string;
      status: BackgroundJobRecord['status'];
      attempts: number;
      max_attempts: number;
      locked_at: string | null;
      last_error: string | null;
      created_at: string;
      updated_at: string;
    }>;
    base.jobs = jobRows.map((j) => ({
      id: j.id,
      type: j.type,
      idempotencyKey: j.idempotency_key,
      payload: JSON.parse(j.payload_json),
      status: j.status,
      attempts: j.attempts,
      maxAttempts: j.max_attempts,
      lockedAt: j.locked_at,
      lastError: j.last_error,
      createdAt: j.created_at,
      updatedAt: j.updated_at,
    }));

    const collRows = this.db
      .prepare('SELECT collection_key, value_json FROM app_collections')
      .all() as Array<{ collection_key: string; value_json: string }>;
    const recordBase = base as unknown as Record<string, unknown>;
    for (const row of collRows) {
      if (COLLECTION_KEYS.includes(row.collection_key as keyof DatabaseState)) {
        recordBase[row.collection_key] = JSON.parse(row.value_json);
      }
    }

    // Recent audit logs view (unlimited in SQL table; top 500 hydrated for UI overview)
    base.activityLogs = this.listRecentAuditLogs(500);

    return base;
  }

  // ==================== ATOMIC STOCK DECREMENT (MED-01 & HIGH-11) ====================

  public atomicDecrementVariantStock(items: Array<{ variantId: string; quantity: number }>): boolean {
    try {
      return this.inTransaction(() => {
        const stmt = this.db.prepare(
          'UPDATE product_variants SET stock = stock - ? WHERE id = ? AND unlimited_stock = 0 AND stock >= ?'
        );
        const checkUnlimited = this.db.prepare(
          'SELECT unlimited_stock FROM product_variants WHERE id = ?'
        );
        for (const item of items) {
          const row = checkUnlimited.get(item.variantId) as { unlimited_stock: number } | undefined;
          if (!row) throw new Error(`Variant not found: ${item.variantId}`);
          if (row.unlimited_stock === 1) continue;
          const res = stmt.run(item.quantity, item.variantId, item.quantity);
          if (Number(res.changes) !== 1) {
            throw new Error(`Insufficient stock for variant ${item.variantId}`);
          }
        }
        return true;
      });
    } catch {
      return false;
    }
  }

  // ==================== ACCOUNT SECURITY: TOKEN VERSION & MFA ====================

  public getAccountSecurity(
    accountType: 'ADMIN' | 'STAFF' | 'SELLER' | 'CUSTOMER',
    accountId: string
  ): AccountSecurityRow {
    const row = this.db
      .prepare(
        'SELECT * FROM account_security WHERE account_type = ? AND account_id = ?'
      )
      .get(accountType, accountId) as
      | {
          account_type: AccountSecurityRow['accountType'];
          account_id: string;
          token_version: number;
          mfa_enabled: number;
          mfa_secret_enc: string | null;
          mfa_recovery_hashes_json: string;
          updated_at: string;
        }
      | undefined;

    if (!row) {
      return {
        accountType,
        accountId,
        tokenVersion: 1,
        mfaEnabled: false,
        mfaSecretEnc: null,
        mfaRecoveryHashes: [],
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      accountType: row.account_type,
      accountId: row.account_id,
      tokenVersion: Number(row.token_version),
      mfaEnabled: row.mfa_enabled === 1,
      mfaSecretEnc: row.mfa_secret_enc,
      mfaRecoveryHashes: JSON.parse(row.mfa_recovery_hashes_json || '[]'),
      updatedAt: row.updated_at,
    };
  }

  public bumpTokenVersion(
    accountType: 'ADMIN' | 'STAFF' | 'SELLER' | 'CUSTOMER',
    accountId: string
  ): number {
    const current = this.getAccountSecurity(accountType, accountId);
    const nextVersion = current.tokenVersion + 1;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO account_security (
          account_type, account_id, token_version, mfa_enabled, mfa_secret_enc, mfa_recovery_hashes_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_type, account_id) DO UPDATE SET
          token_version = excluded.token_version,
          updated_at = excluded.updated_at`
      )
      .run(
        accountType,
        accountId,
        nextVersion,
        current.mfaEnabled ? 1 : 0,
        current.mfaSecretEnc,
        JSON.stringify(current.mfaRecoveryHashes),
        now
      );
    return nextVersion;
  }

  public saveMfaConfig(
    accountType: 'ADMIN' | 'STAFF' | 'SELLER',
    accountId: string,
    config: {
      enabled: boolean;
      secretEnc: string | null;
      recoveryHashes: string[];
    }
  ): void {
    const current = this.getAccountSecurity(accountType, accountId);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO account_security (
          account_type, account_id, token_version, mfa_enabled, mfa_secret_enc, mfa_recovery_hashes_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_type, account_id) DO UPDATE SET
          mfa_enabled = excluded.mfa_enabled,
          mfa_secret_enc = excluded.mfa_secret_enc,
          mfa_recovery_hashes_json = excluded.mfa_recovery_hashes_json,
          updated_at = excluded.updated_at`
      )
      .run(
        accountType,
        accountId,
        current.tokenVersion,
        config.enabled ? 1 : 0,
        config.secretEnc,
        JSON.stringify(config.recoveryHashes),
        now
      );
  }

  // ==================== REVOKED TOKENS (LOGOUT / SESSION INVALIDATION) ====================

  public revokeToken(jti: string, expiresAtUnix: number): void {
    const now = new Date().toISOString();
    const nowUnix = Math.floor(Date.now() / 1000);
    this.db.prepare('DELETE FROM revoked_tokens WHERE expires_at < ?').run(nowUnix);
    this.db
      .prepare(
        'INSERT OR REPLACE INTO revoked_tokens (jti, expires_at, revoked_at) VALUES (?, ?, ?)'
      )
      .run(jti, expiresAtUnix, now);
  }

  public isTokenRevoked(jti: string): boolean {
    const row = this.db
      .prepare('SELECT jti FROM revoked_tokens WHERE jti = ?')
      .get(jti) as { jti: string } | undefined;
    return Boolean(row);
  }

  // ==================== OTP CHALLENGES (CRIT-02 PHONE OWNERSHIP) ====================

  public createOtpChallenge(input: {
    id: string;
    phone: string;
    purpose: string;
    codeHash: string;
    ttlSeconds?: number;
    maxAttempts?: number;
  }): OtpChallengeRow {
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + (input.ttlSeconds ?? 300) * 1000).toISOString();
    const maxAttempts = input.maxAttempts ?? 5;

    this.inTransaction(() => {
      // Invalidate any prior unconsumed challenges for this phone + purpose
      this.db
        .prepare(
          'UPDATE otp_challenges SET consumed_at = ? WHERE phone = ? AND purpose = ? AND consumed_at IS NULL'
        )
        .run(createdAt, input.phone, input.purpose);

      this.db
        .prepare(
          `INSERT INTO otp_challenges (
            id, phone, purpose, code_hash, attempts, max_attempts, expires_at, consumed_at, created_at
          ) VALUES (?, ?, ?, ?, 0, ?, ?, NULL, ?)`
        )
        .run(input.id, input.phone, input.purpose, input.codeHash, maxAttempts, expiresAt, createdAt);
    });

    return {
      id: input.id,
      phone: input.phone,
      purpose: input.purpose,
      codeHash: input.codeHash,
      attempts: 0,
      maxAttempts,
      expiresAt,
      consumedAt: null,
      createdAt,
    };
  }

  public verifyAndConsumeOtp(
    phone: string,
    purpose: string,
    candidateHash: string
  ): { ok: boolean; error?: string } {
    return this.inTransaction(() => {
      const row = this.db
        .prepare(
          `SELECT * FROM otp_challenges
           WHERE phone = ? AND purpose = ? AND consumed_at IS NULL
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(phone, purpose) as
        | {
            id: string;
            code_hash: string;
            attempts: number;
            max_attempts: number;
            expires_at: string;
          }
        | undefined;

      if (!row) {
        return { ok: false, error: 'Invalid or expired verification code.' };
      }

      if (new Date(row.expires_at).getTime() < Date.now()) {
        this.db
          .prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?')
          .run(new Date().toISOString(), row.id);
        return { ok: false, error: 'Verification code has expired. Please request a new code.' };
      }

      if (row.attempts >= row.max_attempts) {
        return { ok: false, error: 'Maximum OTP verification attempts exceeded.' };
      }

      this.db
        .prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?')
        .run(row.id);

      if (row.code_hash !== candidateHash) {
        return { ok: false, error: 'Invalid or expired verification code.' };
      }

      this.db
        .prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?')
        .run(new Date().toISOString(), row.id);

      return { ok: true };
    });
  }

  // ==================== AUTH LOCKOUTS (HIGH-06 BRUTE-FORCE PROTECTION) ====================

  public getAuthLockout(identifier: string): AuthLockoutRow | null {
    const row = this.db
      .prepare('SELECT * FROM auth_lockouts WHERE identifier = ?')
      .get(identifier.toLowerCase()) as
      | {
          identifier: string;
          failed_attempts: number;
          locked_until: string | null;
          updated_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      identifier: row.identifier,
      failedAttempts: Number(row.failed_attempts),
      lockedUntil: row.locked_until,
      updatedAt: row.updated_at,
    };
  }

  public isIdentifierLocked(identifier: string): { locked: boolean; retryAfterSec: number } {
    const row = this.getAuthLockout(identifier);
    if (!row || !row.lockedUntil) return { locked: false, retryAfterSec: 0 };
    const remainingMs = new Date(row.lockedUntil).getTime() - Date.now();
    if (remainingMs <= 0) return { locked: false, retryAfterSec: 0 };
    return { locked: true, retryAfterSec: Math.ceil(remainingMs / 1000) };
  }

  public recordFailedAuthAttempt(identifier: string, maxAttempts = 5, lockMinutes = 15): void {
    const key = identifier.toLowerCase();
    const existing = this.getAuthLockout(key);
    const nextAttempts = (existing?.failedAttempts ?? 0) + 1;
    const lockedUntil =
      nextAttempts >= maxAttempts
        ? new Date(Date.now() + lockMinutes * 60 * 1000).toISOString()
        : null;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO auth_lockouts (identifier, failed_attempts, locked_until, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(identifier) DO UPDATE SET
           failed_attempts = excluded.failed_attempts,
           locked_until = excluded.locked_until,
           updated_at = excluded.updated_at`
      )
      .run(key, nextAttempts, lockedUntil, now);
  }

  public clearAuthLockout(identifier: string): void {
    this.db.prepare('DELETE FROM auth_lockouts WHERE identifier = ?').run(identifier.toLowerCase());
  }

  // ==================== PAYMENT INTENTS (CRIT-01 SERVER-VERIFIED PAYMENTS) ====================

  public upsertPaymentIntent(intent: PaymentIntentRow): void {
    const env = intent.environment === 'sandbox' ? 'sandbox' : 'live';
    this.db
      .prepare(
        `INSERT INTO payment_intents (
          id, order_id, order_number, gateway, environment, gateway_payment_id, amount_bdt, currency,
          status, verified_trx_id, raw_verification_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          gateway_payment_id = excluded.gateway_payment_id,
          status = excluded.status,
          verified_trx_id = excluded.verified_trx_id,
          raw_verification_json = excluded.raw_verification_json,
          updated_at = excluded.updated_at`
      )
      .run(
        intent.id,
        intent.orderId,
        intent.orderNumber,
        intent.gateway,
        env,
        intent.gatewayPaymentId,
        intent.amountBdt,
        intent.currency,
        intent.status,
        intent.verifiedTrxId,
        intent.rawVerificationJson,
        intent.createdAt,
        intent.updatedAt
      );
  }

  public findPaymentIntentByOrderOrGatewayId(
    orderNumber?: string,
    gatewayPaymentId?: string
  ): PaymentIntentRow | null {
    const row = (
      gatewayPaymentId
        ? this.db
            .prepare('SELECT * FROM payment_intents WHERE gateway_payment_id = ? LIMIT 1')
            .get(gatewayPaymentId)
        : orderNumber
          ? this.db
              .prepare(
                'SELECT * FROM payment_intents WHERE order_number = ? ORDER BY created_at DESC LIMIT 1'
              )
              .get(orderNumber)
          : undefined
    ) as
      | {
          id: string;
          order_id: string;
          order_number: string;
          gateway: PaymentIntentRow['gateway'];
          environment?: 'sandbox' | 'live';
          gateway_payment_id: string | null;
          amount_bdt: number;
          currency: string;
          status: PaymentIntentRow['status'];
          verified_trx_id: string | null;
          raw_verification_json: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      orderId: row.order_id,
      orderNumber: row.order_number,
      gateway: row.gateway,
      environment: row.environment === 'sandbox' ? 'sandbox' : 'live',
      gatewayPaymentId: row.gateway_payment_id,
      amountBdt: Number(row.amount_bdt),
      currency: row.currency,
      status: row.status,
      verifiedTrxId: row.verified_trx_id,
      rawVerificationJson: row.raw_verification_json,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  public isVerifiedTrxUsed(
    trxId: string,
    gateway?: PaymentIntentRow['gateway'],
    environment?: 'sandbox' | 'live'
  ): boolean {
    const row = (
      gateway && environment
        ? this.db
            .prepare(
              'SELECT id FROM payment_intents WHERE gateway = ? AND environment = ? AND verified_trx_id = ? LIMIT 1'
            )
            .get(gateway, environment, trxId)
        : this.db
            .prepare('SELECT id FROM payment_intents WHERE verified_trx_id = ? LIMIT 1')
            .get(trxId)
    ) as { id: string } | undefined;
    return Boolean(row);
  }

  // ==================== WEBHOOK SECRETS & IDEMPOTENCY (HIGH-07, LOW-05) ====================

  public saveWebhookSecret(webhookId: string, rawSecret: string): void {
    const enc = encryptSecret(rawSecret);
    this.db
      .prepare(
        `INSERT INTO webhook_secrets (webhook_id, secret_enc, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(webhook_id) DO UPDATE SET secret_enc = excluded.secret_enc, updated_at = excluded.updated_at`
      )
      .run(webhookId, enc, new Date().toISOString());
  }

  public getWebhookSecretEncrypted(webhookId: string): string | null {
    const row = this.db
      .prepare('SELECT secret_enc FROM webhook_secrets WHERE webhook_id = ?')
      .get(webhookId) as { secret_enc: string } | undefined;
    return row?.secret_enc ?? null;
  }

  public deleteWebhookSecret(webhookId: string): void {
    this.db.prepare('DELETE FROM webhook_secrets WHERE webhook_id = ?').run(webhookId);
  }

  public recordProcessedWebhookEvent(eventKey: string, provider: string): boolean {
    try {
      this.db
        .prepare(
          'INSERT INTO processed_webhook_events (event_key, provider, processed_at) VALUES (?, ?, ?)'
        )
        .run(eventKey, provider, new Date().toISOString());
      return true;
    } catch {
      return false; // Duplicate event_key -> replay rejected
    }
  }

  // ==================== AUDIT LOGS (LOW-01 — UNBOUNDED SQL TABLE) ====================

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
    this.db
      .prepare(
        `INSERT INTO audit_logs (
          id, actor_id, actor_name, actor_role, action, resource, resource_id,
          outcome, ip, summary, metadata_json, at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id,
        entry.actorId ?? null,
        entry.actorName,
        entry.actorRole,
        entry.action,
        entry.resource,
        entry.resourceId ?? null,
        entry.outcome ?? 'SUCCESS',
        entry.ip ?? null,
        entry.summary,
        entry.metadata ? JSON.stringify(entry.metadata) : null,
        entry.at
      );
  }

  public listRecentAuditLogs(limit = 500): ActivityLogRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM audit_logs ORDER BY at DESC LIMIT ?')
      .all(limit) as Array<{
      id: string;
      actor_name: string;
      actor_role: string;
      action: string;
      resource: string;
      resource_id: string | null;
      summary: string;
      at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      actorName: r.actor_name,
      actorRole: r.actor_role,
      action: r.action,
      resource: r.resource,
      resourceId: r.resource_id ?? undefined,
      summary: r.summary,
      at: r.at,
    }));
  }

  public countAuditLogs(): number {
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM audit_logs').get() as
      | { cnt: number }
      | undefined;
    return Number(row?.cnt ?? 0);
  }

  // ==================== ATOMIC JOB CLAIMING (LOW-04) ====================

  public claimPendingJobsAtomically(
    maxJobs = 10,
    staleLockMinutes = 5
  ): BackgroundJobRecord[] {
    return this.inTransaction(() => {
      const nowIso = new Date().toISOString();
      const staleCutoff = new Date(Date.now() - staleLockMinutes * 60 * 1000).toISOString();

      // Recover stale PROCESSING locks from crashed workers
      this.db
        .prepare(
          `UPDATE background_jobs
           SET status = 'FAILED', locked_at = NULL, last_error = 'Recovered stale worker lock', updated_at = ?
           WHERE status = 'PROCESSING' AND locked_at IS NOT NULL AND locked_at < ?`
        )
        .run(nowIso, staleCutoff);

      const candidates = this.db
        .prepare(
          `SELECT * FROM background_jobs
           WHERE status = 'PENDING' OR (status = 'FAILED' AND attempts < max_attempts)
           ORDER BY created_at ASC LIMIT ?`
        )
        .all(maxJobs) as Array<{
        id: string;
        type: BackgroundJobRecord['type'];
        idempotency_key: string;
        payload_json: string;
        status: BackgroundJobRecord['status'];
        attempts: number;
        max_attempts: number;
        locked_at: string | null;
        last_error: string | null;
        created_at: string;
        updated_at: string;
      }>;

      const claimed: BackgroundJobRecord[] = [];
      const lockStmt = this.db.prepare(
        `UPDATE background_jobs
         SET status = 'PROCESSING', locked_at = ?, attempts = attempts + 1, updated_at = ?
         WHERE id = ? AND status IN ('PENDING', 'FAILED')`
      );

      for (const row of candidates) {
        const res = lockStmt.run(nowIso, nowIso, row.id);
        if (Number(res.changes) === 1) {
          claimed.push({
            id: row.id,
            type: row.type,
            idempotencyKey: row.idempotency_key,
            payload: JSON.parse(row.payload_json),
            status: 'PROCESSING',
            attempts: row.attempts + 1,
            maxAttempts: row.max_attempts,
            lockedAt: nowIso,
            lastError: row.last_error,
            createdAt: row.created_at,
            updatedAt: nowIso,
          });
        }
      }
      return claimed;
    });
  }

  public finalizeJobStatus(
    jobId: string,
    status: 'COMPLETED' | 'FAILED',
    lastError: string | null
  ): void {
    this.db
      .prepare(
        `UPDATE background_jobs
         SET status = ?, locked_at = NULL, last_error = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(status, lastError, new Date().toISOString(), jobId);
  }

  // ==================== ORDER SEQUENCES, IDEMPOTENCY, RESERVATIONS, LEDGER, DIGITAL ASSETS ====================

  public nextOrderSequence(seqKey: string): number {
    return this.inTransaction(() => {
      const nowIso = new Date().toISOString();
      this.db
        .prepare(
          `INSERT INTO order_sequences (seq_key, last_value, updated_at) VALUES (?, 1, ?)
           ON CONFLICT(seq_key) DO UPDATE SET last_value = last_value + 1, updated_at = excluded.updated_at`
        )
        .run(seqKey, nowIso);
      const row = this.db
        .prepare('SELECT last_value FROM order_sequences WHERE seq_key = ?')
        .get(seqKey) as { last_value: number };
      return Number(row.last_value);
    });
  }

  public findIdempotencyRecord(scopeKey: string, idemKey: string): IdempotencyRecordRow | null {
    const row = this.db
      .prepare('SELECT * FROM idempotency_records WHERE scope_key = ? AND idem_key = ? LIMIT 1')
      .get(scopeKey, idemKey) as
      | {
          scope_key: string;
          idem_key: string;
          request_hash: string;
          order_id: string;
          created_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      scopeKey: row.scope_key,
      idemKey: row.idem_key,
      requestHash: row.request_hash,
      orderId: row.order_id,
      createdAt: row.created_at,
    };
  }

  public saveIdempotencyRecord(rec: IdempotencyRecordRow): void {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO idempotency_records (scope_key, idem_key, request_hash, order_id, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(rec.scopeKey, rec.idemKey, rec.requestHash, rec.orderId, rec.createdAt);
  }

  public recordInventoryReservation(input: {
    id: string;
    orderId: string;
    productId: string;
    variantId: string;
    quantity: number;
    ttlMinutes?: number;
  }): void {
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + (input.ttlMinutes ?? 30) * 60 * 1000).toISOString();
    this.db
      .prepare(
        `INSERT INTO inventory_reservations (
          id, order_id, product_id, variant_id, quantity, status, expires_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`
      )
      .run(
        input.id,
        input.orderId,
        input.productId,
        input.variantId,
        input.quantity,
        expiresAt,
        nowIso,
        nowIso
      );
  }

  public listActiveReservationsForOrder(orderId: string): Array<{
    id: string;
    orderId: string;
    productId: string;
    variantId: string;
    quantity: number;
  }> {
    const rows = this.db
      .prepare(
        "SELECT id, order_id, product_id, variant_id, quantity FROM inventory_reservations WHERE order_id = ? AND status = 'ACTIVE'"
      )
      .all(orderId) as Array<{
      id: string;
      order_id: string;
      product_id: string;
      variant_id: string;
      quantity: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      orderId: r.order_id,
      productId: r.product_id,
      variantId: r.variant_id,
      quantity: Number(r.quantity),
    }));
  }

  public listExpiredActiveReservations(nowIso = new Date().toISOString()): Array<{
    id: string;
    orderId: string;
    productId: string;
    variantId: string;
    quantity: number;
  }> {
    const rows = this.db
      .prepare(
        "SELECT id, order_id, product_id, variant_id, quantity FROM inventory_reservations WHERE status = 'ACTIVE' AND expires_at <= ?"
      )
      .all(nowIso) as Array<{
      id: string;
      order_id: string;
      product_id: string;
      variant_id: string;
      quantity: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      orderId: r.order_id,
      productId: r.product_id,
      variantId: r.variant_id,
      quantity: Number(r.quantity),
    }));
  }

  public updateOrderReservationsStatus(
    orderId: string,
    status: 'CONSUMED' | 'RELEASED' | 'EXPIRED'
  ): number {
    const res = this.db
      .prepare(
        "UPDATE inventory_reservations SET status = ?, updated_at = ? WHERE order_id = ? AND status = 'ACTIVE'"
      )
      .run(status, new Date().toISOString(), orderId);
    return Number(res.changes ?? 0);
  }

  public appendBalancedLedgerJournal(journalId: string, postings: JournalPostingInput[]): void {
    assertBalancedJournal(postings);
    const nowIso = new Date().toISOString();
    this.inTransaction(() => {
      const stmt = this.db.prepare(
        `INSERT INTO ledger_entries (
          id, journal_id, account_code, direction, amount_poisha, currency,
          seller_id, order_id, reference_id, memo, created_at
        ) VALUES (?, ?, ?, ?, ?, 'BDT', ?, ?, ?, ?, ?)`
      );
      postings.forEach((p, idx) => {
        stmt.run(
          `${journalId}:${idx}`,
          journalId,
          p.accountCode,
          p.direction,
          p.amountPoisha,
          p.sellerId ?? null,
          p.orderId ?? null,
          p.referenceId ?? null,
          p.memo,
          nowIso
        );
      });
    });
  }

  public listLedgerEntries(limit = 200): LedgerEntryRow[] {
    const rows = this.db
      .prepare('SELECT * FROM ledger_entries ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Array<{
      id: string;
      journal_id: string;
      account_code: string;
      direction: 'DEBIT' | 'CREDIT';
      amount_poisha: number;
      currency: string;
      seller_id: string | null;
      order_id: string | null;
      reference_id: string | null;
      memo: string;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      journalId: r.journal_id,
      accountCode: r.account_code,
      direction: r.direction,
      amountPoisha: Number(r.amount_poisha),
      currency: r.currency,
      sellerId: r.seller_id,
      orderId: r.order_id,
      referenceId: r.reference_id,
      memo: r.memo,
      createdAt: r.created_at,
    }));
  }

  public upsertDigitalAsset(asset: DigitalAssetRow): void {
    this.db
      .prepare(
        `INSERT INTO digital_assets (
          id, product_id, variant_id, storage_rel_path, original_filename, mime_type,
          byte_size, sha256, version, uploaded_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(product_id, variant_id) DO UPDATE SET
          storage_rel_path = excluded.storage_rel_path,
          original_filename = excluded.original_filename,
          mime_type = excluded.mime_type,
          byte_size = excluded.byte_size,
          sha256 = excluded.sha256,
          version = excluded.version,
          uploaded_by = excluded.uploaded_by,
          updated_at = excluded.updated_at`
      )
      .run(
        asset.id,
        asset.productId,
        asset.variantId,
        asset.storageRelPath,
        asset.originalFilename,
        asset.mimeType,
        asset.byteSize,
        asset.sha256,
        asset.version,
        asset.uploadedBy,
        asset.createdAt,
        asset.updatedAt
      );
  }

  public getDigitalAsset(productId: string, variantId: string): DigitalAssetRow | null {
    const row = this.db
      .prepare('SELECT * FROM digital_assets WHERE product_id = ? AND variant_id = ? LIMIT 1')
      .get(productId, variantId) as
      | {
          id: string;
          product_id: string;
          variant_id: string;
          storage_rel_path: string;
          original_filename: string;
          mime_type: string;
          byte_size: number;
          sha256: string;
          version: string;
          uploaded_by: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      productId: row.product_id,
      variantId: row.variant_id,
      storageRelPath: row.storage_rel_path,
      originalFilename: row.original_filename,
      mimeType: row.mime_type,
      byteSize: Number(row.byte_size),
      sha256: row.sha256,
      version: row.version,
      uploadedBy: row.uploaded_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  public countOrderItems(): number {
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM order_items').get() as
      | { cnt: number }
      | undefined;
    return Number(row?.cnt ?? 0);
  }

  public appendTelemetryEventsBatch(
    events: Array<{ eventType: string; query?: string }>
  ): void {
    if (events.length === 0) return;
    const nowIso = new Date().toISOString();
    this.inTransaction(() => {
      const stmt = this.db.prepare(
        'INSERT INTO telemetry_events (event_type, query, created_at) VALUES (?, ?, ?)'
      );
      for (const ev of events) {
        stmt.run(ev.eventType, ev.query ?? null, nowIso);
      }
    });
  }

  public applyRedirectHitDeltas(deltas: Map<string, number>): void {
    if (deltas.size === 0) return;
    const nowIso = new Date().toISOString();
    this.inTransaction(() => {
      const stmt = this.db.prepare(
        `INSERT INTO redirect_hit_deltas (redirect_id, hits_delta, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(redirect_id) DO UPDATE SET hits_delta = hits_delta + excluded.hits_delta, updated_at = excluded.updated_at`
      );
      for (const [id, count] of deltas.entries()) {
        if (count > 0) stmt.run(id, count, nowIso);
      }
    });
  }

  public persistTelemetrySummaryOnly(telemetryStats: DatabaseState['telemetryStats']): void {
    this.db
      .prepare(
        `INSERT INTO app_collections (collection_key, value_json, updated_at) VALUES ('telemetryStats', ?, ?)
         ON CONFLICT(collection_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(telemetryStats), new Date().toISOString());
  }

  // ==================== ONLINE ATOMIC BACKUP (VACUUM INTO) ====================

  public backupToFile(destinationPath: string): void {
    const resolved = path.resolve(destinationPath);
    const dir = path.dirname(resolved);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    // Parameterized VACUUM INTO creates a consistent online snapshot safely
    this.db.prepare('VACUUM INTO ?').run(resolved);
  }
}
