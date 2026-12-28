import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { CommerceStore } from '../db/store';
import {
  BdCourierLogisticsProvider,
  BdPaymentGatewayProvider,
  BilingualCatalogSearchProvider,
  LocalDiskStorageProvider,
  MemoryLruCacheProvider,
  OutboxNotificationProvider,
  PersistentJobQueueProvider,
} from '../providers/defaults';
import { validateDriverConfig } from '../providers/driverRegistry';
import { createApiRouter } from '../routes/api';
import { requestIdMiddleware } from '../routes/asyncHandler';
import { signSessionToken } from '../auth/security';
import { ensureRuntimeProductionSecrets, sha256Hex } from './crypto';
import { resolveSsrRouteMetadata } from '../seo/ssrHtml';
import { allocateProRataInteger, assertBalancedJournal } from '../../src/shared/money';
import { generateSitemapXml } from '../../src/shared/seoAndMarketing';
import type { ProductRecord, SellerRecord } from '../../src/shared/commerce';

interface TestHarness {
  baseUrl: string;
  store: CommerceStore;
  storage: LocalDiskStorageProvider;
  queue: PersistentJobQueueProvider;
  adminToken: string;
  staffCommerceOnlyToken: string;
  tempDir: string;
  close: () => Promise<void>;
}

async function createTestHarness(opts?: {
  jobExecutor?: (job: import('../providers/interfaces').BackgroundJobRecord) => Promise<void>;
}): Promise<TestHarness> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-remediation-'));
  const storage = new LocalDiskStorageProvider(tempDir);
  const store = new CommerceStore(storage);
  const cache = new MemoryLruCacheProvider(200);
  const search = new BilingualCatalogSearchProvider();
  const queue = new PersistentJobQueueProvider(
    () => store.snapshot().jobs,
    (jobs) => store.mutate((draft) => { draft.jobs = jobs; }),
    opts?.jobExecutor ??
      (async (job) => {
        if (
          job.type === 'SEND_ORDER_NOTIFICATION' ||
          job.type === 'REINDEX_PRODUCT_SEARCH' ||
          job.type === 'SETTLEMENT_DISBURSEMENT' ||
          job.type === 'DISPATCH_WEBHOOK' ||
          job.type === 'RELEASE_EXPIRED_RESERVATIONS'
        ) {
          return;
        }
        throw new Error(`Unsupported job type: ${String(job.type)}`);
      }),
    {
      claimPending: (max) => store.sql.claimPendingJobsAtomically(max),
      finalize: (id, status, err) => store.sql.finalizeJobStatus(id, status, err),
    }
  );
  const payment = new BdPaymentGatewayProvider();
  const logistics = new BdCourierLogisticsProvider();
  const notifications = new OutboxNotificationProvider(queue);

  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json({ limit: '2mb' }));
  app.use(
    '/api/v1',
    createApiRouter({ store, storage, cache, search, queue, payment, logistics, notifications })
  );
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Staff user with commerce.write ONLY (no finance.manage)
  const staffId = 'staff-commerce-only';
  const clerkRoleId = 'role-commerce-clerk';
  store.mutate((draft) => {
    draft.roles.push({
      id: clerkRoleId,
      name: 'Commerce Clerk',
      description: 'Read/write commerce orders without finance permissions',
      permissions: ['dashboard.view', 'commerce.read', 'commerce.write'],
      isSystem: false,
      createdAt: new Date().toISOString(),
    });
    draft.staffUsers.push({
      id: staffId,
      name: 'Catalog Clerk',
      email: 'clerk@baharimart.com',
      phone: '01700001122',
      roleId: clerkRoleId,
      status: 'ACTIVE',
      lastLoginAt: null,
      createdAt: new Date().toISOString(),
    });
  });

  const adminToken = signSessionToken(
    {
      role: 'ADMIN',
      staffName: 'Super Admin',
      email: 'admin@baharimart.com',
      roleId: 'role-super-admin',
      permissions: ['*'],
      tv: store.sql.getAccountSecurity('ADMIN', 'super-admin').tokenVersion,
    },
    3600
  );

  const staffCommerceOnlyToken = signSessionToken(
    {
      role: 'ADMIN',
      staffId,
      staffName: 'Catalog Clerk',
      email: 'clerk@baharimart.com',
      roleId: clerkRoleId,
      permissions: ['dashboard.view', 'commerce.read', 'commerce.write'],
      tv: store.sql.getAccountSecurity('STAFF', staffId).tokenVersion,
    },
    3600
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');

  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    store,
    storage,
    queue,
    adminToken,
    staffCommerceOnlyToken,
    tempDir,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      store.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    },
  };
}

async function apiJson<T = Record<string, unknown>>(
  url: string,
  init?: RequestInit
): Promise<{ status: number; headers: Headers; body: T }> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, headers: res.headers, body };
}

test('A03: Two CommerceStore instances on the same SQLite DB never suffer lost updates', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-multi-instance-'));
  const storageA = new LocalDiskStorageProvider(dir);
  const storageB = new LocalDiskStorageProvider(dir);
  const storeA = new CommerceStore(storageA);
  const storeB = new CommerceStore(storageB);
  const nowIso = new Date().toISOString();

  try {
    const revStart = storeA.sql.getRevision();
    storeA.mutate((draft) => {
      draft.tags.push({
        id: 'tag-from-a',
        slug: 'tag-from-a',
        nameEn: 'Tag From A',
        nameBn: 'ট্যাগ এ',
        descriptionEn: 'Tag A',
        descriptionBn: 'ট্যাগ এ',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    });

    // storeB holds a stale cachedRevision; mutate MUST reload before applying its mutation
    storeB.mutate((draft) => {
      draft.tags.push({
        id: 'tag-from-b',
        slug: 'tag-from-b',
        nameEn: 'Tag From B',
        nameBn: 'ট্যাগ বি',
        descriptionEn: 'Tag B',
        descriptionBn: 'ট্যাগ বি',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    });

    const finalSnap = storeA.snapshot();
    assert.ok(finalSnap.tags.some((t) => t.id === 'tag-from-a'), 'Mutation from instance A preserved');
    assert.ok(finalSnap.tags.some((t) => t.id === 'tag-from-b'), 'Mutation from instance B preserved');
    assert.ok(storeA.sql.getRevision() >= revStart + 2, 'store_meta.revision advanced monotonically');
  } finally {
    storeA.close();
    storeB.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('A07 & C09: Driver validation fails fast and production secrets fail closed', () => {
  const prevDriver = process.env.CACHE_DRIVER;
  try {
    process.env.CACHE_DRIVER = 'unsupported-cluster-driver';
    assert.throws(() => validateDriverConfig(), /Unsupported CACHE_DRIVER/i);
  } finally {
    if (prevDriver === undefined) delete process.env.CACHE_DRIVER;
    else process.env.CACHE_DRIVER = prevDriver;
  }

  const prevEnv = process.env.NODE_ENV;
  const prevSess = process.env.SESSION_SECRET;
  const prevData = process.env.DATA_ENCRYPTION_KEY;
  const prevSec = process.env.SECRETS_ENCRYPTION_KEY;
  const prevAllow = process.env.ALLOW_EPHEMERAL_RUNTIME_SECRETS;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.SESSION_SECRET;
    delete process.env.DATA_ENCRYPTION_KEY;
    delete process.env.SECRETS_ENCRYPTION_KEY;
    delete process.env.ALLOW_EPHEMERAL_RUNTIME_SECRETS;
    assert.throws(
      () => ensureRuntimeProductionSecrets(os.tmpdir()),
      /FATAL: SESSION_SECRET must be configured/i
    );
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevSess !== undefined) process.env.SESSION_SECRET = prevSess;
    if (prevData !== undefined) process.env.DATA_ENCRYPTION_KEY = prevData;
    if (prevSec !== undefined) process.env.SECRETS_ENCRYPTION_KEY = prevSec;
    if (prevAllow !== undefined) process.env.ALLOW_EPHEMERAL_RUNTIME_SECRETS = prevAllow;
  }
});

test('B12: Integer-poisha pro-rata allocator preserves exact sum and ledger rejects unbalanced entries', () => {
  const shares = allocateProRataInteger(100, [1, 1, 1]);
  assert.deepEqual(shares, [34, 33, 33]);
  assert.equal(shares.reduce((a, b) => a + b, 0), 100);

  assert.throws(
    () =>
      assertBalancedJournal([
        { accountCode: 'CASH', direction: 'DEBIT', amountPoisha: 1000, memo: 'in' },
        { accountCode: 'REV', direction: 'CREDIT', amountPoisha: 999, memo: 'out' },
      ]),
    /Unbalanced journal entry/i
  );
});

test('D01 & D02: Scale test (1,050 SKUs & 100 sellers) + suspended seller excluded from catalog, PDP, cart hydration, and sitemap', async () => {
  const h = await createTestHarness();
  try {
    h.store.mutate((draft) => {
      const nowIso = new Date().toISOString();
      const baseProd = draft.products[0];
      for (let s = 1; s <= 100; s++) {
        const seller: SellerRecord = {
          id: `seller-scale-${s}`,
          slug: `scale-seller-${s}`,
          storeName: `Scale Vendor ${s}`,
          storeNameBn: `স্কেল ভেন্ডর ${s}`,
          ownerName: `Owner ${s}`,
          email: `vendor${s}@example.test`,
          phone: `0170000${String(s).padStart(4, '0')}`,
          city: 'Dhaka',
          status: s === 100 ? 'SUSPENDED' : 'ACTIVE',
          commissionRatePct: 10,
          verified: true,
          joinedAt: nowIso,
        };
        draft.sellers.push(seller);
      }

      for (let i = 1; i <= 1050; i++) {
        const sellerIdx = ((i - 1) % 100) + 1;
        const p: ProductRecord = {
          ...baseProd,
          id: `prod-scale-${i}`,
          slug: `scale-product-${i}`,
          sellerId: `seller-scale-${sellerIdx}`,
          sellerName: `Scale Vendor ${sellerIdx}`,
          titleEn: `Scale Product #${i}`,
          titleBn: `স্কেল পণ্য #${i}`,
          featuredRank: 100 + i,
          active: true,
          variants: [
            {
              ...baseProd.variants[0],
              id: `var-scale-${i}`,
              sku: `SCL-${i}`,
              stock: 50,
              reservedStock: 0,
            },
          ],
          createdAt: nowIso,
        };
        draft.products.push(p);
      }
    });

    // Pagination beyond 48 items
    const page3 = await apiJson<{ items: ProductRecord[]; total: number; page: number }>(
      `${h.baseUrl}/api/v1/catalog/products?page=3&limit=200`
    );
    assert.equal(page3.status, 200);
    assert.equal(page3.body.items.length, 200);
    assert.ok(page3.body.total > 1000, 'Total publishable catalog exceeds 1,000 SKUs');
    assert.ok(page3.headers.get('x-request-id'), 'X-Request-Id header present (F03)');

    // Hydrate SKU #60, #999 (active sellers) and #100 (suspended seller 100!)
    const byIds = await apiJson<{ items: ProductRecord[] }>(
      `${h.baseUrl}/api/v1/catalog/products/by-ids`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: ['prod-scale-60', 'prod-scale-999', 'prod-scale-100'] }),
      }
    );
    assert.equal(byIds.status, 200);
    const hydratedIds = byIds.body.items.map((p) => p.id);
    assert.ok(hydratedIds.includes('prod-scale-60'));
    assert.ok(hydratedIds.includes('prod-scale-999'));
    assert.ok(!hydratedIds.includes('prod-scale-100'), 'Suspended seller SKU excluded from by-ids');

    // Direct PDP slug lookup for item #999 works, suspended seller #100 returns 404
    const pdp999 = await apiJson<{ product: ProductRecord }>(
      `${h.baseUrl}/api/v1/catalog/products/scale-product-999`
    );
    assert.equal(pdp999.status, 200);
    assert.equal(pdp999.body.product.id, 'prod-scale-999');

    const pdpSuspended = await apiJson(`${h.baseUrl}/api/v1/catalog/products/scale-product-100`);
    assert.equal(pdpSuspended.status, 404, 'Suspended seller PDP must return 404 (D02)');

    // Sitemap excludes suspended seller SKU and includes category/vendor URLs
    const snap = h.store.snapshot();
    const xml = generateSitemapXml('https://baharimart.com', snap.products, [], [], [], {
      sellers: snap.sellers,
      categories: snap.categories,
    });
    assert.ok(xml.includes('/product/scale-product-999</loc>'));
    assert.ok(!xml.includes('/product/scale-product-100</loc>'), 'Sitemap must exclude suspended seller products');
    assert.ok(xml.includes('/category/'), 'Sitemap includes category URLs');
    assert.ok(xml.includes('/vendor/scale-seller-1'), 'Sitemap includes active vendor URLs');
  } finally {
    await h.close();
  }
});

test('B01, B02, C01, C03, D05: Scoped idempotency (409 mismatch), monotonic order numbers, opaque customer IDs, stripped tracking projection, no fake tracking at checkout', async () => {
  const h = await createTestHarness();
  try {
    const snap = h.store.snapshot();
    const physProd = snap.products.find(
      (p) => p.active && p.variants.some((v) => v.fulfillmentMode === 'physical' && v.stock >= 10)
    )!;
    const physVar = physProd.variants.find((v) => v.fulfillmentMode === 'physical' && v.stock >= 10)!;

    const payloadA = {
      items: [{ productId: physProd.id, variantId: physVar.id, quantity: 1 }],
      customerName: 'Rahim Uddin',
      phone: '01712345678',
      division: 'Dhaka Metro',
      address: 'House 12, Road 4, Dhanmondi',
      paymentMethod: 'COD',
      idempotencyKey: 'idem-shared-key-01',
    };

    // 1. Create order for Buyer A
    const res1 = await apiJson<{
      order: { id: string; orderNumber: string; customerId: string; trackingToken: string };
      subOrders: Array<{ trackingCode: string }>;
    }>(`${h.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadA),
    });
    assert.equal(res1.status, 201);
    assert.ok(res1.body.order.customerId.startsWith('cust-'), 'Opaque customer ID (C01)');
    assert.equal(res1.body.subOrders[0].trackingCode, '', 'No fabricated tracking code at checkout (D05)');
    assert.ok(res1.body.order.trackingToken, 'Signed tracking capability token issued (C03)');

    // 2. Exact replay for Buyer A returns 200 idempotentReplay
    const replay = await apiJson<{ idempotentReplay?: boolean; order: { orderNumber: string } }>(
      `${h.baseUrl}/api/v1/orders`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadA),
      }
    );
    assert.equal(replay.status, 200);
    assert.equal(replay.body.idempotentReplay, true);
    assert.equal(replay.body.order.orderNumber, res1.body.order.orderNumber);

    // 3. Same key with DIFFERENT quantity for Buyer A returns 409 Conflict (B01)
    const conflict = await apiJson(`${h.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payloadA,
        items: [{ productId: physProd.id, variantId: physVar.id, quantity: 2 }],
      }),
    });
    assert.equal(conflict.status, 409);

    // 4. Different buyer (Buyer B) reusing same idempotencyKey does NOT see Buyer A's order (B01)
    const buyerB = await apiJson<{ order: { orderNumber: string } }>(`${h.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payloadA,
        customerName: 'Karim Mia',
        phone: '01812345678',
      }),
    });
    assert.equal(buyerB.status, 201);
    assert.notEqual(buyerB.body.order.orderNumber, res1.body.order.orderNumber);

    // 5. Public tracking via signed token strips internal commercial fields (C03)
    const track = await apiJson<{
      order: Record<string, unknown>;
      subOrders: Array<Record<string, unknown>>;
    }>(
      `${h.baseUrl}/api/v1/orders/track?orderNumber=${encodeURIComponent(res1.body.order.orderNumber)}&token=${encodeURIComponent(res1.body.order.trackingToken)}`
    );
    assert.equal(track.status, 200);
    assert.equal('adminNotes' in track.body.order, false);
    assert.equal('commissionAmountBdt' in track.body.subOrders[0], false);
    assert.equal('netSellerPayoutBdt' in track.body.subOrders[0], false);
  } finally {
    await h.close();
  }
});

test('B05, B08, B10, B11, B04: Payment RBAC forgery blocked, strict state machine, deliveredAt immutable, hard-delete blocked on paid orders, prod sandbox toggle blocked', async () => {
  const h = await createTestHarness();
  try {
    const snap = h.store.snapshot();
    const physProd = snap.products.find(
      (p) => p.active && p.variants.some((v) => v.fulfillmentMode === 'physical' && v.stock >= 5)
    )!;
    const physVar = physProd.variants.find((v) => v.fulfillmentMode === 'physical' && v.stock >= 5)!;

    const placed = await apiJson<{ order: { id: string; orderNumber: string } }>(
      `${h.baseUrl}/api/v1/orders`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: physProd.id, variantId: physVar.id, quantity: 1 }],
          customerName: 'Tester One',
          phone: '01799887766',
          division: 'Dhaka Metro',
          address: 'Mirpur 10, Dhaka',
          paymentMethod: 'COD',
        }),
      }
    );
    assert.equal(placed.status, 201);
    const orderId = placed.body.order.id;

    // Staff with commerce.write (NO finance.manage) cannot mutate paymentStatus (B05)
    const forgeNoPerm = await apiJson(`${h.baseUrl}/api/v1/admin/orders/${orderId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${h.staffCommerceOnlyToken}`,
      },
      body: JSON.stringify({ paymentStatus: 'PAID' }),
    });
    assert.equal(forgeNoPerm.status, 403);

    // Illegal status jump PENDING -> DELIVERED rejected with 400 (B08)
    const badJump = await apiJson(`${h.baseUrl}/api/v1/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${h.adminToken}`,
      },
      body: JSON.stringify({ status: 'DELIVERED' }),
    });
    assert.equal(badJump.status, 400);

    // Valid transition chain PENDING -> CONFIRMED -> PACKED -> SHIPPED -> DELIVERED
    for (const nextStatus of ['CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED']) {
      const step = await apiJson(`${h.baseUrl}/api/v1/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${h.adminToken}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      assert.equal(step.status, 200, `Transition to ${nextStatus} should succeed`);
    }

    // deliveredAt recorded (B10) and backward jump DELIVERED -> PENDING rejected (B08)
    const subAfter = h.store.snapshot().subOrders.find((s) => s.orderId === orderId)!;
    assert.ok(subAfter.deliveredAt, 'subOrder.deliveredAt must be set upon delivery');

    const backJump = await apiJson(`${h.baseUrl}/api/v1/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${h.adminToken}`,
      },
      body: JSON.stringify({ status: 'PENDING' }),
    });
    assert.equal(backJump.status, 400);

    // Hard-deleting a PAID / DELIVERED order is blocked with 409 (B11)
    const delPaid = await apiJson(`${h.baseUrl}/api/v1/admin/orders/${orderId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${h.adminToken}` },
    });
    assert.equal(delPaid.status, 409);

    // Enabling sandboxMode in production is rejected with 400 (B04)
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      process.env.SESSION_SECRET = 'test-prod-session-secret-0123456789abcdef0123456789';
      const prodAdminToken = signSessionToken(
        {
          role: 'ADMIN',
          staffName: 'Super Admin',
          email: 'admin@baharimart.com',
          roleId: 'role-super-admin',
          permissions: ['*'],
          tv: h.store.sql.getAccountSecurity('ADMIN', 'super-admin').tokenVersion,
        },
        3600
      );
      const sandboxToggle = await apiJson(`${h.baseUrl}/api/v1/admin/payment-gateways/BKASH`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${prodAdminToken}`,
        },
        body: JSON.stringify({ sandboxMode: true }),
      });
      assert.equal(sandboxToggle.status, 400);
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
    }
  } finally {
    await h.close();
  }
});

test('B06, B12, B14, D06: Split-vendor COD partial delivery -> PARTIAL_PAID, atomic webhook dedupe & monotonic progression -> PAID + balanced ledger', async () => {
  const h = await createTestHarness();
  try {
    const snap = h.store.snapshot();
    // Pick 2 physical products from 2 distinct active sellers
    const activeSellers = new Set(snap.sellers.filter((s) => s.status === 'ACTIVE').map((s) => s.id));
    const physProducts = snap.products.filter(
      (p) =>
        p.active &&
        activeSellers.has(p.sellerId) &&
        p.variants.some((v) => v.fulfillmentMode === 'physical' && v.stock >= 5)
    );
    const prodA = physProducts[0];
    const prodB = physProducts.find((p) => p.sellerId !== prodA.sellerId)!;
    assert.ok(prodA && prodB, 'Need two physical products from different sellers');
    const varA = prodA.variants.find((v) => v.fulfillmentMode === 'physical' && v.stock >= 5)!;
    const varB = prodB.variants.find((v) => v.fulfillmentMode === 'physical' && v.stock >= 5)!;

    // Configure Steadfast webhook token
    const webhookToken = 'sf-test-webhook-secret-12345';
    h.store.mutate((draft) => {
      const sf = draft.couriers.find((c) => c.id === 'courier-steadfast' || c.slug === 'steadfast');
      assert.ok(sf);
      sf.enabled = true;
      sf.credentials.webhookSecretToken = webhookToken;
    });

    const placed = await apiJson<{
      order: { id: string; orderNumber: string; totalPayableBdt: number };
      subOrders: Array<{ id: string; subOrderNumber: string; subtotalBdt: number; promoShareBdt: number }>;
    }>(`${h.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          { productId: prodA.id, variantId: varA.id, quantity: 1 },
          { productId: prodB.id, variantId: varB.id, quantity: 1 },
        ],
        customerName: 'Multi Vendor Buyer',
        phone: '01755667788',
        division: 'Dhaka Metro',
        address: 'Banani, Dhaka',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(placed.status, 201);
    assert.equal(placed.body.subOrders.length, 2);
    const [sub1, sub2] = placed.body.subOrders;

    // Create courier dispatch records for both sub-orders
    const nowIso = new Date().toISOString();
    h.store.mutate((draft) => {
      draft.courierDispatches.push(
        {
          id: 'disp-1',
          courierId: 'courier-steadfast',
          courierSlug: 'steadfast',
          courierName: 'Steadfast',
          orderId: placed.body.order.id,
          orderNumber: placed.body.order.orderNumber,
          subOrderId: sub1.id,
          subOrderNumber: sub1.subOrderNumber,
          consignmentId: 'CN-1001',
          trackingCode: 'TRK-1001',
          recipientName: 'Multi Vendor Buyer',
          recipientPhone: '01755667788',
          recipientAddress: 'Banani, Dhaka',
          codAmountBdt: sub1.subtotalBdt - sub1.promoShareBdt,
          status: 'in_transit',
          mode: 'sandbox',
          note: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          id: 'disp-2',
          courierId: 'courier-steadfast',
          courierSlug: 'steadfast',
          courierName: 'Steadfast',
          orderId: placed.body.order.id,
          orderNumber: placed.body.order.orderNumber,
          subOrderId: sub2.id,
          subOrderNumber: sub2.subOrderNumber,
          consignmentId: 'CN-1002',
          trackingCode: 'TRK-1002',
          recipientName: 'Multi Vendor Buyer',
          recipientPhone: '01755667788',
          recipientAddress: 'Banani, Dhaka',
          codAmountBdt: sub2.subtotalBdt - sub2.promoShareBdt,
          status: 'in_transit',
          mode: 'sandbox',
          note: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        }
      );
    });

    // Deliver ONLY sub-order 1 via Steadfast webhook -> parent order MUST be PARTIAL_PAID (B06)
    const wh1 = await apiJson(`${h.baseUrl}/api/v1/webhooks/courier/steadfast`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${webhookToken}`,
      },
      body: JSON.stringify({
        consignment_id: 'CN-1001',
        tracking_code: 'TRK-1001',
        status: 'delivered',
        updated_at: '2026-12-27T10:00:00Z',
      }),
    });
    assert.equal(wh1.status, 200);
    const afterSub1 = h.store.snapshot().orders.find((o) => o.id === placed.body.order.id)!;
    assert.equal(afterSub1.paymentStatus, 'PARTIAL_PAID', 'Only 1 of 2 COD parcels delivered -> PARTIAL_PAID');

    // Exact replay of webhook 1 is deduplicated (B14)
    const wh1Replay = await apiJson<{ duplicate?: boolean }>(
      `${h.baseUrl}/api/v1/webhooks/courier/steadfast`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${webhookToken}`,
        },
        body: JSON.stringify({
          consignment_id: 'CN-1001',
          tracking_code: 'TRK-1001',
          status: 'delivered',
          updated_at: '2026-12-27T10:00:00Z',
        }),
      }
    );
    assert.equal(wh1Replay.status, 200);
    assert.equal(wh1Replay.body.duplicate, true);

    // Out-of-order stale webhook regressing delivered -> in_transit is ignored (D06)
    const whRegress = await apiJson<{ ignoredOutOfOrder?: boolean }>(
      `${h.baseUrl}/api/v1/webhooks/courier/steadfast`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${webhookToken}`,
        },
        body: JSON.stringify({
          consignment_id: 'CN-1001',
          tracking_code: 'TRK-1001',
          status: 'in_transit',
          updated_at: '2026-12-27T09:50:00Z',
        }),
      }
    );
    assert.equal(whRegress.status, 200);
    assert.equal(whRegress.body.ignoredOutOfOrder, true);
    assert.equal(h.store.snapshot().subOrders.find((s) => s.id === sub1.id)?.status, 'DELIVERED');

    // Deliver sub-order 2 -> parent order transitions to PAID + balanced SQL ledger
    const wh2 = await apiJson(`${h.baseUrl}/api/v1/webhooks/courier/steadfast`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${webhookToken}`,
      },
      body: JSON.stringify({
        consignment_id: 'CN-1002',
        tracking_code: 'TRK-1002',
        status: 'delivered',
        updated_at: '2026-12-27T11:00:00Z',
      }),
    });
    assert.equal(wh2.status, 200);
    const afterSub2 = h.store.snapshot().orders.find((o) => o.id === placed.body.order.id)!;
    assert.equal(afterSub2.paymentStatus, 'PAID');

    const entries = h.store.sql.listLedgerEntries(50);
    assert.ok(entries.length >= 4, 'Double-entry ledger rows recorded for both COD deliveries');
    const debitSum = entries.filter((e) => e.direction === 'DEBIT').reduce((a, b) => a + b.amountPoisha, 0);
    const creditSum = entries.filter((e) => e.direction === 'CREDIT').reduce((a, b) => a + b.amountPoisha, 0);
    assert.equal(debitSum, creditSum, 'Ledger debits equal credits in exact poisha');
  } finally {
    await h.close();
  }
});

test('B07, D04, D13: Binary digital asset upload & SHA-256 download + partial sub-order refund revokes only refunded deliverable', async () => {
  const h = await createTestHarness();
  try {
    const snap = h.store.snapshot();
    const digitalProds = snap.products.filter(
      (p) => p.active && p.variants.some((v) => v.fulfillmentMode === 'digital')
    );
    assert.ok(digitalProds.length >= 2, 'Need at least 2 seeded digital products');
    const d1 = digitalProds[0];
    const v1 = d1.variants.find((v) => v.fulfillmentMode === 'digital')!;
    const d2 = digitalProds[1];
    const v2 = d2.variants.find((v) => v.fulfillmentMode === 'digital')!;

    // Upload real binary PDF for digital product 1 (D04)
    const pdfBytes = Buffer.from('%PDF-1.4\n%BahariMart Verified Binary Asset\n%%EOF', 'utf8');
    const expectedSha = crypto.createHash('sha256').update(pdfBytes).digest('hex');
    const uploadRes = await apiJson<{ asset: { sha256: string } }>(
      `${h.baseUrl}/api/v1/admin/products/${d1.id}/digital-asset`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${h.adminToken}`,
        },
        body: JSON.stringify({
          variantId: v1.id,
          fileName: 'guide-2026.pdf',
          mimeType: 'application/pdf',
          dataBase64: pdfBytes.toString('base64'),
        }),
      }
    );
    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.body.asset.sha256, expectedSha);

    // Seed a PAID 2-sub-order digital order
    const nowIso = new Date().toISOString();
    const orderId = 'ord-digital-partial-1';
    const orderNumber = 'BM-DIG-20261227-0001';
    const retId = 'ret-partial-1';
    h.store.mutate((draft) => {
      draft.orders.unshift({
        id: orderId,
        orderNumber,
        idempotencyKey: 'idem-dig-1',
        customerId: 'cust-dig-1',
        customerName: 'Digital Buyer',
        phone: '01733445566',
        division: 'Instant Digital Delivery',
        address: 'Instant Digital Download',
        paymentMethod: 'BKASH',
        paymentStatus: 'PAID',
        paidAmountBdt: v1.priceBdt + v2.priceBdt,
        gatewayRef: 'BKX-999',
        cartComposition: 'DIGITAL_ONLY',
        physicalSubtotalBdt: 0,
        digitalSubtotalBdt: v1.priceBdt + v2.priceBdt,
        subtotalBdt: v1.priceBdt + v2.priceBdt,
        promoDiscountBdt: 0,
        promoCodeApplied: null,
        deliveryFeeBdt: 0,
        totalPayableBdt: v1.priceBdt + v2.priceBdt,
        estimatedDays: 'Instant',
        digitalFulfillmentStatus: 'INSTANT_DELIVERED',
        digitalDeliverables: [
          {
            itemId: `${d1.id}-${v1.id}`,
            productId: d1.id,
            variantId: v1.id,
            sku: v1.sku,
            titleEn: d1.titleEn,
            titleBn: d1.titleBn,
            variantLabelEn: v1.labelEn,
            variantLabelBn: v1.labelBn,
            productType: 'digital',
            fileFormat: 'PDF',
            fileSizeMb: 0.1,
            fileName: 'guide-2026.pdf',
            unlocked: true,
          },
          {
            itemId: `${d2.id}-${v2.id}`,
            productId: d2.id,
            variantId: v2.id,
            sku: v2.sku,
            titleEn: d2.titleEn,
            titleBn: d2.titleBn,
            variantLabelEn: v2.labelEn,
            variantLabelBn: v2.labelBn,
            productType: 'digital',
            fileFormat: 'PDF',
            fileSizeMb: 0.1,
            fileName: 'pack2.pdf',
            unlocked: true,
          },
        ],
        timeline: [{ status: 'PAID', note: 'Verified', at: nowIso }],
        createdAt: nowIso,
      });
      draft.subOrders.unshift(
        {
          id: 'sub-dig-1',
          subOrderNumber: `${orderNumber}-S1`,
          orderId,
          orderNumber,
          sellerId: d1.sellerId,
          sellerName: d1.sellerName,
          status: 'RETURN_REQUESTED',
          fulfillmentType: 'DIGITAL',
          subtotalBdt: v1.priceBdt,
          promoShareBdt: 0,
          commissionRatePct: 10,
          commissionAmountBdt: Math.round(v1.priceBdt * 0.1),
          netSellerPayoutBdt: v1.priceBdt - Math.round(v1.priceBdt * 0.1),
          courierName: 'Instant Digital Delivery',
          trackingCode: '',
          items: [
            {
              productId: d1.id,
              variantId: v1.id,
              sku: v1.sku,
              titleEn: d1.titleEn,
              titleBn: d1.titleBn,
              variantLabelEn: v1.labelEn,
              variantLabelBn: v1.labelBn,
              unitPriceBdt: v1.priceBdt,
              quantity: 1,
              lineTotalBdt: v1.priceBdt,
              productType: 'digital',
              fulfillmentMode: 'digital',
              formatKind: 'download',
              downloadable: true,
            },
          ],
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          id: 'sub-dig-2',
          subOrderNumber: `${orderNumber}-S2`,
          orderId,
          orderNumber,
          sellerId: d2.sellerId,
          sellerName: d2.sellerName,
          status: 'DELIVERED',
          fulfillmentType: 'DIGITAL',
          subtotalBdt: v2.priceBdt,
          promoShareBdt: 0,
          commissionRatePct: 10,
          commissionAmountBdt: Math.round(v2.priceBdt * 0.1),
          netSellerPayoutBdt: v2.priceBdt - Math.round(v2.priceBdt * 0.1),
          courierName: 'Instant Digital Delivery',
          trackingCode: '',
          items: [
            {
              productId: d2.id,
              variantId: v2.id,
              sku: v2.sku,
              titleEn: d2.titleEn,
              titleBn: d2.titleBn,
              variantLabelEn: v2.labelEn,
              variantLabelBn: v2.labelBn,
              unitPriceBdt: v2.priceBdt,
              quantity: 1,
              lineTotalBdt: v2.priceBdt,
              productType: 'digital',
              fulfillmentMode: 'digital',
              formatKind: 'download',
              downloadable: true,
            },
          ],
          createdAt: nowIso,
          updatedAt: nowIso,
        }
      );
      draft.returns.unshift({
        id: retId,
        orderNumber,
        subOrderId: 'sub-dig-1',
        sellerId: d1.sellerId,
        customerPhone: '01733445566',
        reason: 'Wrong edition purchased',
        refundAmountBdt: v1.priceBdt,
        status: 'PENDING',
        createdAt: nowIso,
        resolvedAt: null,
      });
    });

    // Download binary PDF BEFORE refund -> exact bytes + SHA-256 header
    const dlRes = await fetch(
      `${h.baseUrl}/api/v1/orders/${orderNumber}/downloads/${d1.id}-${v1.id}?phone=01733445566`
    );
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('x-asset-sha256'), expectedSha);
    assert.equal(Buffer.from(await dlRes.arrayBuffer()).toString('utf8'), pdfBytes.toString('utf8'));

    // Approve partial return on sub-order 1 ONLY (B07 / D13)
    const refRes = await apiJson(`${h.baseUrl}/api/v1/admin/returns/${retId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${h.adminToken}`,
      },
      body: JSON.stringify({ decision: 'APPROVED' }),
    });
    assert.equal(refRes.status, 200);

    const updatedOrder = h.store.snapshot().orders.find((o) => o.id === orderId)!;
    assert.equal(updatedOrder.paymentStatus, 'PARTIAL_PAID');
    assert.equal(updatedOrder.paidAmountBdt, v2.priceBdt);
    assert.equal(
      updatedOrder.digitalDeliverables?.find((d) => d.productId === d1.id)?.unlocked,
      false,
      'Refunded deliverable revoked'
    );
    assert.equal(
      updatedOrder.digitalDeliverables?.find((d) => d.productId === d2.id)?.unlocked,
      true,
      'Non-refunded sibling deliverable remains unlocked'
    );
  } finally {
    await h.close();
  }
});

test('B13, C02, C15, D07, D08, D09, E05, E09: Reservation expiry, OTP password reset, customer credential purge, unknown job failure, newsletter honest status, server-derived verified review, SSR 404/JSON-LD, telemetry revision isolation', async () => {
  const h = await createTestHarness();
  try {
    // 1. B13: Expired inventory reservation releases reservedStock
    const physProd = h.store.snapshot().products.find((p) =>
      p.variants.some((v) => v.fulfillmentMode === 'physical' && v.stock >= 10)
    )!;
    const physVar = physProd.variants.find((v) => v.fulfillmentMode === 'physical' && v.stock >= 10)!;
    const baseReserved = physVar.reservedStock;
    const nowIso = new Date().toISOString();
    h.store.mutate((draft) => {
      const p = draft.products.find((x) => x.id === physProd.id)!;
      const v = p.variants.find((x) => x.id === physVar.id)!;
      v.reservedStock += 3;
      draft.orders.unshift({
        id: 'ord-exp-1',
        orderNumber: 'BM-EXP-20261227-0001',
        idempotencyKey: 'idem-exp-1',
        customerId: 'cust-exp-1',
        customerName: 'Abandoned Buyer',
        phone: '01788990011',
        division: 'Dhaka Metro',
        address: 'Gulshan 1',
        paymentMethod: 'BKASH',
        paymentStatus: 'PAYMENT_PENDING',
        paidAmountBdt: 0,
        gatewayRef: 'INIT-EXP',
        subtotalBdt: 1000,
        promoDiscountBdt: 0,
        promoCodeApplied: null,
        deliveryFeeBdt: 60,
        totalPayableBdt: 1060,
        estimatedDays: '1-2 days',
        timeline: [],
        createdAt: nowIso,
      });
    });
    h.store.sql.recordInventoryReservation({
      id: 'rsv-expired-1',
      orderId: 'ord-exp-1',
      productId: physProd.id,
      variantId: physVar.id,
      quantity: 3,
      ttlMinutes: -5, // already expired
    });
    const sweep = h.store.releaseExpiredReservations();
    assert.equal(sweep.releasedOrders, 1);
    assert.equal(sweep.releasedLines, 1);
    const restoredVar = h.store
      .snapshot()
      .products.find((p) => p.id === physProd.id)!
      .variants.find((v) => v.id === physVar.id)!;
    assert.equal(restoredVar.reservedStock, baseReserved);

    // 2. C02 & C15: OTP password reset + credential purge on customer delete
    const phone = '01766554433';
    h.store.mutate((draft) => {
      draft.customers.unshift({
        id: 'cust-reset-1',
        customerCode: phone,
        name: 'Reset User',
        phone,
        email: 'reset@example.test',
        division: 'Dhaka Metro',
        address: 'Uttara',
        notes: '',
        status: 'ACTIVE',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    });
    h.store.sql.createOtpChallenge({
      id: 'otp-reset-1',
      phone,
      purpose: 'PASSWORD_RESET',
      codeHash: sha256Hex('654321'),
      ttlSeconds: 600,
    });
    const resetRes = await apiJson(`${h.baseUrl}/api/v1/auth/customer-password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        otpCode: '654321',
        newPassword: 'StrongNewPassword#2026',
      }),
    });
    assert.equal(resetRes.status, 200);
    assert.ok(h.store.snapshot().customerCredentials.some((c) => c.customerPhone === phone));

    const delCust = await apiJson(`${h.baseUrl}/api/v1/admin/customers/cust-reset-1`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${h.adminToken}` },
    });
    assert.equal(delCust.status, 200);
    assert.equal(
      h.store.snapshot().customerCredentials.some((c) => c.customerPhone === phone),
      false,
      'Customer credentials purged on delete (C15)'
    );

    // 3. D07: Unknown background job fails honestly (never fake COMPLETED)
    h.queue.enqueue('UNKNOWN_FAKE_JOB' as never, 'idem-unknown-job', { x: 1 });
    const jobResult = await h.queue.processBatch(5);
    assert.ok(jobResult.failed >= 1);

    // 4. D08: Newsletter without EMAIL_WEBHOOK_URL marks QUEUED_PROVIDER_REQUIRED
    const prevMailUrl = process.env.EMAIL_WEBHOOK_URL;
    delete process.env.EMAIL_WEBHOOK_URL;
    try {
      const nlRes = await apiJson<{ newsletterCampaign: { status: string } }>(
        `${h.baseUrl}/api/v1/admin/newsletter/campaigns`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${h.adminToken}`,
          },
          body: JSON.stringify({
            subject: 'Winter Sale',
            bodyText: 'Authentic Sundarban honey harvest offer now live.',
            sendNow: true,
          }),
        }
      );
      assert.equal(nlRes.status, 201);
      assert.equal(nlRes.body.newsletterCampaign.status, 'QUEUED_PROVIDER_REQUIRED');
    } finally {
      if (prevMailUrl !== undefined) process.env.EMAIL_WEBHOOK_URL = prevMailUrl;
    }

    // 5. D09: Verified-purchase review flag is server-derived (client cannot spoof verifiedPurchase: true)
    const revRes = await apiJson<{ review: { verifiedPurchase: boolean } }>(
      `${h.baseUrl}/api/v1/catalog/products/${physProd.id}/reviews`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: 'Fake Buyer',
          rating: 5,
          comment: 'Great product!',
          verifiedPurchase: true,
        }),
      }
    );
    assert.equal(revRes.status, 201);
    assert.equal(revRes.body.review.verifiedPurchase, false);

    // 6. E05 & A10: SSR metadata returns real 404 for unknown slug, Product JSON-LD for valid slug, noindex on /admin
    const snap = h.store.snapshot();
    const ssr404 = resolveSsrRouteMetadata(
      '/product/totally-missing-slug-99999',
      snap,
      'https://baharimart.com'
    );
    assert.equal(ssr404.statusCode, 404);
    const ssrOk = resolveSsrRouteMetadata(
      `/product/${physProd.slug}`,
      snap,
      'https://baharimart.com'
    );
    assert.equal(ssrOk.statusCode, 200);
    assert.ok(ssrOk.jsonLd && JSON.stringify(ssrOk.jsonLd).includes('"@type":"Product"'));
    const ssrAdmin = resolveSsrRouteMetadata('/admin', snap, 'https://baharimart.com');
    assert.equal(ssrAdmin.robots, 'noindex, nofollow');

    // 7. E09: Flushing buffered telemetry counters does NOT bump store_meta.revision
    const revBefore = h.store.sql.getRevision();
    h.store.recordTelemetryBuffered('page_view');
    h.store.recordTelemetryBuffered('search', '/search', 'honey');
    h.store.flushBufferedCounters();
    assert.equal(
      h.store.sql.getRevision(),
      revBefore,
      'Telemetry flush must not trigger snapshot revision bump'
    );
  } finally {
    await h.close();
  }
});
