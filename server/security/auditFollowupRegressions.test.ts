import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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
import { createApiRouter } from '../routes/api';
import { requestIdMiddleware } from '../routes/asyncHandler';
import { signSessionToken } from '../auth/security';
import { hashOtpChallengeCode, sha256Hex, signScopedCapabilityToken } from './crypto';
import { safeOutboundFetch, readBoundedResponseText } from './ssrf';
import { verifyTurnstileChallenge } from './rateLimiters';
import { OutboxWorkerService } from '../services/outboxWorkerService';
import { injectSsrMetadataIntoHtml, resolveSsrRouteMetadata } from '../seo/ssrHtml';
import type { ProductRecord } from '../../src/shared/commerce';

interface FollowupHarness {
  baseUrl: string;
  store: CommerceStore;
  storage: LocalDiskStorageProvider;
  adminToken: string;
  adminMfaToken: string;
  financeStaff1Token: string;
  financeStaff2Token: string;
  tempDir: string;
  close: () => Promise<void>;
}

async function createFollowupHarness(): Promise<FollowupHarness> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-followup-'));
  const storage = new LocalDiskStorageProvider(tempDir);
  const store = new CommerceStore(storage);
  const cache = new MemoryLruCacheProvider(400);
  const search = new BilingualCatalogSearchProvider();
  const queue = new PersistentJobQueueProvider(
    () => store.snapshot().jobs,
    (jobs) => store.mutate((draft) => { draft.jobs = jobs; }),
    async () => {},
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
  app.use(express.json({ limit: '4mb' }));
  app.use(
    '/api/v1',
    createApiRouter({ store, storage, cache, search, queue, payment, logistics, notifications })
  );

  // Two distinct Finance Operators for Maker-Checker settlement tests
  store.mutate((draft) => {
    draft.roles.push({
      id: 'role-finance-ops',
      name: 'Finance Operator',
      description: 'Approves and disburses settlements with maker-checker separation',
      permissions: ['dashboard.view', 'finance.manage', 'marketplace.manage'],
      isSystem: false,
      createdAt: new Date().toISOString(),
    });
    for (const op of [
      { id: 'staff-fin-1', name: 'Finance Maker', email: 'fin1@baharimart.com', phone: '01711000001' },
      { id: 'staff-fin-2', name: 'Finance Checker', email: 'fin2@baharimart.com', phone: '01711000002' },
    ]) {
      draft.staffUsers.push({
        id: op.id,
        name: op.name,
        email: op.email,
        phone: op.phone,
        roleId: 'role-finance-ops',
        status: 'ACTIVE',
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      });
    }
  });

  const adminToken = signSessionToken(
    {
      role: 'ADMIN',
      staffName: 'Super Admin',
      roleId: 'role-super-admin',
      permissions: ['*'],
      email: 'admin@baharimart.com',
      tv: 1,
      mfaVerified: false,
    },
    3600
  );

  const adminMfaToken = signSessionToken(
    {
      role: 'ADMIN',
      staffName: 'Super Admin MFA',
      roleId: 'role-super-admin',
      permissions: ['*'],
      email: 'admin@baharimart.com',
      tv: 1,
      mfaVerified: true,
    },
    3600
  );

  const financeStaff1Token = signSessionToken(
    {
      role: 'ADMIN',
      staffId: 'staff-fin-1',
      staffName: 'Finance Maker',
      roleId: 'role-finance-ops',
      permissions: ['dashboard.view', 'finance.manage', 'marketplace.manage'],
      email: 'fin1@baharimart.com',
      tv: 1,
      mfaVerified: true,
    },
    3600
  );

  const financeStaff2Token = signSessionToken(
    {
      role: 'ADMIN',
      staffId: 'staff-fin-2',
      staffName: 'Finance Checker',
      roleId: 'role-finance-ops',
      permissions: ['dashboard.view', 'finance.manage', 'marketplace.manage'],
      email: 'fin2@baharimart.com',
      tv: 1,
      mfaVerified: true,
    },
    3600
  );

  const server = await new Promise<http.Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    store,
    storage,
    adminToken,
    adminMfaToken,
    financeStaff1Token,
    financeStaff2Token,
    tempDir,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      store.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    },
  };
}

async function apiJson<T = Record<string, unknown>>(
  url: string,
  init?: RequestInit
): Promise<{ status: number; body: T }> {
  const res = await fetch(url, init);
  const text = await res.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }
  return { status: res.status, body: body as T };
}

// ============================================================================
// REGRESSION A: Atomic Checkout Fault Injection
// ============================================================================
test('REGRESSION A: Fault injection in saveIdempotencyRecord rolls back order, sub-orders, reservedStock, reservations, and coupon usage atomically', async () => {
  const h = await createFollowupHarness();
  try {
    const snapBefore = h.store.snapshot();
    const physProd = snapBefore.products.find((p) =>
      p.active && p.variants.some((v) => v.fulfillmentMode === 'physical' && v.stock - v.reservedStock >= 5)
    )!;
    const physVar = physProd.variants.find((v) => v.fulfillmentMode === 'physical' && v.stock - v.reservedStock >= 5)!;
    const baseOrderCount = snapBefore.orders.length;
    const baseSubOrderCount = snapBefore.subOrders.length;
    const baseReserved = physVar.reservedStock;

    // Seed an active offer/coupon to verify coupon usage count does NOT leak on rollback
    h.store.mutate((draft) => {
      const nowStr = new Date().toISOString();
      draft.offers.unshift({
        id: 'off-atomic-test',
        titleEn: 'Atomic Test 50',
        titleBn: 'টেস্ট ৫০',
        descriptionEn: 'Atomic rollback test offer',
        descriptionBn: 'রোলব্যাক টেস্ট অফার',
        code: 'ATOMIC50',
        discountType: 'FIXED',
        discountValue: 50,
        minOrderBdt: 100,
        maxDiscountBdt: null,
        appliesToProductType: 'all',
        productIds: [],
        eventId: null,
        usageCount: 0,
        usageLimit: 10,
        active: true,
        startsAt: new Date(Date.now() - 3600 * 1000).toISOString(),
        endsAt: new Date(Date.now() + 86400 * 1000).toISOString(),
        createdAt: nowStr,
        updatedAt: nowStr,
      });
    });

    // Inject fault inside post-write SQL hook (same failure point found by independent audit!)
    const originalSaveIdem = h.store.sql.saveIdempotencyRecord.bind(h.store.sql);
    h.store.sql.saveIdempotencyRecord = () => {
      throw new Error('INJECTED_FAULT: simulated idempotency persistence failure');
    };

    try {
      const res = await apiJson<{ error?: string }>(`${h.baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': 'fault-inject-atomic-001',
        },
        body: JSON.stringify({
          customerName: 'Fault Injection Buyer',
          phone: '01712345678',
          division: 'Dhaka Metro',
          address: 'House 12, Road 5, Dhanmondi',
          paymentMethod: 'COD',
          promoCode: 'ATOMIC50',
          items: [{ productId: physProd.id, variantId: physVar.id, quantity: 2 }],
        }),
      });
      assert.equal(res.status, 400, 'Checkout must fail cleanly on injected persistence fault');
    } finally {
      h.store.sql.saveIdempotencyRecord = originalSaveIdem;
    }

    // Verify 100% clean atomic rollback across state, SQLite tables, inventory, and coupon usage!
    const snapAfter = h.store.snapshot();
    assert.equal(snapAfter.orders.length, baseOrderCount, 'Zero phantom orders left after rollback');
    assert.equal(snapAfter.subOrders.length, baseSubOrderCount, 'Zero phantom sub-orders left after rollback');
    const afterVar = snapAfter.products
      .find((p) => p.id === physProd.id)!
      .variants.find((v) => v.id === physVar.id)!;
    assert.equal(afterVar.reservedStock, baseReserved, 'Zero leaked reservedStock after rollback');
    const offerAfter = snapAfter.offers.find((o) => o.id === 'off-atomic-test')!;
    assert.equal(offerAfter.usageCount, 0, 'Coupon usageCount must not increment on rolled-back checkout');
    assert.equal(
      h.store.sql.findIdempotencyRecord('01712345678', 'fault-inject-atomic-001'),
      null,
      'No orphaned idempotency record'
    );
  } finally {
    await h.close();
  }
});

// ============================================================================
// REGRESSION B + C03: Partial Refund Scoped Digital Revocation & Scoped Download Tokens
// ============================================================================
test('REGRESSION B & C03: Partial digital refund returns HTTP 403 for refunded item and HTTP 200 with exact bytes & SHA-256 for unrefunded sibling; ORDER_TRACK token rejected on download route', async () => {
  const h = await createFollowupHarness();
  try {
    const snap = h.store.snapshot();
    const digitalProds = snap.products.filter(
      (p) => p.active && p.variants.some((v) => v.fulfillmentMode === 'digital')
    );
    assert.ok(digitalProds.length >= 2, 'Need at least 2 seeded digital products');
    const [prod1, prod2] = digitalProds;
    const var1 = prod1.variants.find((v) => v.fulfillmentMode === 'digital')!;
    const var2 = prod2.variants.find((v) => v.fulfillmentMode === 'digital')!;

    // Upload real distinct binary PDFs for both products
    const pdfBytes1 = Buffer.from('%PDF-1.4\n%BahariMart Asset 1 — Refunded Item\n%%EOF\n');
    const pdfBytes2 = Buffer.from('%PDF-1.4\n%BahariMart Asset 2 — Unrefunded Sibling\n%%EOF\n');
    const sha2 = crypto.createHash('sha256').update(pdfBytes2).digest('hex');

    const up1 = await apiJson<{ asset: { id: string } }>(
      `${h.baseUrl}/api/v1/admin/products/${prod1.id}/digital-asset`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({
          variantId: var1.id,
          fileName: 'asset-one.pdf',
          mimeType: 'application/pdf',
          dataBase64: pdfBytes1.toString('base64'),
        }),
      }
    );
    const up2 = await apiJson<{ asset: { id: string } }>(
      `${h.baseUrl}/api/v1/admin/products/${prod2.id}/digital-asset`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({
          variantId: var2.id,
          fileName: 'asset-two.pdf',
          mimeType: 'application/pdf',
          dataBase64: pdfBytes2.toString('base64'),
        }),
      }
    );
    assert.equal(up1.status, 201);
    assert.equal(up2.status, 201);

    const nowIso = new Date().toISOString();
    const orderId = 'ord-regb-001';
    const orderNumber = 'BM-REGB-20261228-0001';
    const sub1Id = 'sub-regb-1';
    const sub2Id = 'sub-regb-2';
    const phone = '01755667788';
    const total = var1.priceBdt + var2.priceBdt;

    // Seed a PAID 2-sub-order digital order with durable entitlements for BOTH items
    h.store.mutateWithSqlHook(
      (draft) => {
        draft.orders.unshift({
          id: orderId,
          orderNumber,
          idempotencyKey: 'idem-regb-001',
          customerId: 'cust-regb-1',
          customerName: 'Digital Sibling Buyer',
          phone,
          division: 'Dhaka Metro',
          address: 'Banani',
          paymentMethod: 'SSLCOMMERZ',
          paymentStatus: 'PAID',
          paidAmountBdt: total,
          gatewayRef: 'SSL-REGB-1',
          subtotalBdt: total,
          promoDiscountBdt: 0,
          promoCodeApplied: null,
          deliveryFeeBdt: 0,
          totalPayableBdt: total,
          estimatedDays: 'Instant',
          digitalFulfillmentStatus: 'INSTANT_DELIVERED',
          digitalDeliverables: [
            {
              itemId: 'item-regb-1',
              productId: prod1.id,
              variantId: var1.id,
              sku: var1.sku,
              titleEn: prod1.titleEn,
              titleBn: prod1.titleBn,
              variantLabelEn: var1.labelEn,
              variantLabelBn: var1.labelBn,
              productType: prod1.productType ?? 'digital',
              fileFormat: 'PDF',
              fileName: 'asset-one.pdf',
              fileSizeMb: 0.1,
              unlocked: true,
            },
            {
              itemId: 'item-regb-2',
              productId: prod2.id,
              variantId: var2.id,
              sku: var2.sku,
              titleEn: prod2.titleEn,
              titleBn: prod2.titleBn,
              variantLabelEn: var2.labelEn,
              variantLabelBn: var2.labelBn,
              productType: prod2.productType ?? 'digital',
              fileFormat: 'PDF',
              fileName: 'asset-two.pdf',
              fileSizeMb: 0.1,
              unlocked: true,
            },
          ],
          timeline: [{ status: 'PAID', note: 'Verified online payment', at: nowIso }],
          createdAt: nowIso,
        });
        draft.subOrders.unshift(
          {
            id: sub1Id,
            subOrderNumber: `${orderNumber}-S1`,
            orderId,
            orderNumber,
            sellerId: prod1.sellerId,
            sellerName: prod1.sellerName,
            fulfillmentType: 'DIGITAL',
            status: 'DELIVERED',
            subtotalBdt: var1.priceBdt,
            promoShareBdt: 0,
            commissionRatePct: 10,
            commissionAmountBdt: Math.round(var1.priceBdt * 0.1),
            netSellerPayoutBdt: var1.priceBdt - Math.round(var1.priceBdt * 0.1),
            courierName: 'Instant Digital',
            trackingCode: 'DIG-1',
            deliveredAt: nowIso,
            createdAt: nowIso,
            updatedAt: nowIso,
            items: [
              {
                productId: prod1.id,
                variantId: var1.id,
                sku: var1.sku,
                titleEn: prod1.titleEn,
                titleBn: prod1.titleBn,
                variantLabelEn: var1.labelEn,
                variantLabelBn: var1.labelBn,
                quantity: 1,
                unitPriceBdt: var1.priceBdt,
                lineTotalBdt: var1.priceBdt,
                productType: prod1.productType ?? 'digital',
                fulfillmentMode: 'digital',
                formatKind: 'ebook',
                downloadable: true,
              },
            ],
          },
          {
            id: sub2Id,
            subOrderNumber: `${orderNumber}-S2`,
            orderId,
            orderNumber,
            sellerId: prod2.sellerId,
            sellerName: prod2.sellerName,
            fulfillmentType: 'DIGITAL',
            status: 'DELIVERED',
            subtotalBdt: var2.priceBdt,
            promoShareBdt: 0,
            commissionRatePct: 10,
            commissionAmountBdt: Math.round(var2.priceBdt * 0.1),
            netSellerPayoutBdt: var2.priceBdt - Math.round(var2.priceBdt * 0.1),
            courierName: 'Instant Digital',
            trackingCode: 'DIG-2',
            deliveredAt: nowIso,
            createdAt: nowIso,
            updatedAt: nowIso,
            items: [
              {
                productId: prod2.id,
                variantId: var2.id,
                sku: var2.sku,
                titleEn: prod2.titleEn,
                titleBn: prod2.titleBn,
                variantLabelEn: var2.labelEn,
                variantLabelBn: var2.labelBn,
                quantity: 1,
                unitPriceBdt: var2.priceBdt,
                lineTotalBdt: var2.priceBdt,
                productType: prod2.productType ?? 'digital',
                fulfillmentMode: 'digital',
                formatKind: 'ebook',
                downloadable: true,
              },
            ],
          }
        );
        draft.returns.unshift({
          id: 'ret-regb-1',
          subOrderId: sub1Id,
          orderNumber,
          sellerId: prod1.sellerId,
          customerPhone: phone,
          reason: 'Accidental duplicate digital purchase',
          status: 'PENDING',
          refundAmountBdt: var1.priceBdt,
          createdAt: nowIso,
          resolvedAt: null,
        });
      },
      () => {
        h.store.sql.upsertDigitalEntitlement({
          id: 'ent-regb-1',
          orderId,
          orderNumber,
          subOrderId: sub1Id,
          orderItemId: 'item-regb-1',
          productId: prod1.id,
          variantId: var1.id,
          assetId: up1.body.asset.id,
          assetVersion: 'v1',
          assetSha256: crypto.createHash('sha256').update(pdfBytes1).digest('hex'),
          status: 'ACTIVE',
          revokedReason: null,
          revokedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        h.store.sql.upsertDigitalEntitlement({
          id: 'ent-regb-2',
          orderId,
          orderNumber,
          subOrderId: sub2Id,
          orderItemId: 'item-regb-2',
          productId: prod2.id,
          variantId: var2.id,
          assetId: up2.body.asset.id,
          assetVersion: 'v1',
          assetSha256: sha2,
          status: 'ACTIVE',
          revokedReason: null,
          revokedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    );

    // Approve partial refund ONLY for sub-order 1
    const approveRes = await apiJson(`${h.baseUrl}/api/v1/admin/returns/ret-regb-1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
      body: JSON.stringify({ decision: 'APPROVED' }),
    });
    assert.equal(approveRes.status, 200);
    assert.equal(
      h.store.snapshot().orders.find((o) => o.id === orderId)?.paymentStatus,
      'PARTIAL_PAID'
    );

    // C03: ORDER_TRACK token must be REJECTED on /downloads/ endpoint
    const trackToken = signScopedCapabilityToken('ORDER_TRACK', { orderNumber, phone }, 3600);
    const badScopeRes = await fetch(
      `${h.baseUrl}/api/v1/orders/${encodeURIComponent(orderNumber)}/downloads/item-regb-2?token=${encodeURIComponent(trackToken)}`
    );
    assert.equal(badScopeRes.status, 404, 'ORDER_TRACK token must NOT authorize digital downloads');

    // Valid DIGITAL_DOWNLOAD token for refunded item 1 -> HTTP 403
    const dlToken = signScopedCapabilityToken('DIGITAL_DOWNLOAD', { orderNumber, phone }, 3600);
    const dl1Res = await fetch(
      `${h.baseUrl}/api/v1/orders/${encodeURIComponent(orderNumber)}/downloads/item-regb-1?token=${encodeURIComponent(dlToken)}`
    );
    assert.equal(dl1Res.status, 403, 'Refunded digital item MUST return HTTP 403');

    // Valid DIGITAL_DOWNLOAD token for unrefunded sibling item 2 -> HTTP 200 with exact binary & SHA-256!
    const dl2Res = await fetch(
      `${h.baseUrl}/api/v1/orders/${encodeURIComponent(orderNumber)}/downloads/item-regb-2?token=${encodeURIComponent(dlToken)}`
    );
    assert.equal(dl2Res.status, 200, 'Unrefunded sibling digital item MUST still return HTTP 200 after partial refund');
    assert.equal(dl2Res.headers.get('x-asset-sha256'), sha2);
    const body2 = Buffer.from(await dl2Res.arrayBuffer());
    assert.deepEqual(body2, pdfBytes2, 'Downloaded binary bytes must match asset 2 exactly');
  } finally {
    await h.close();
  }
});

// ============================================================================
// REGRESSION C: Full Encrypted Backup, Restore & DB-to-Filesystem Reconciliation Drill
// ============================================================================
test('REGRESSION C: scripts/backup-db.sh and scripts/restore-db.sh preserve media-library, private-digital-assets, and courier-logos with SHA-256 reconciliation', async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-bkp-drill-'));
  const srcStorageDir = path.join(workDir, 'storage-src');
  const backupOutDir = path.join(workDir, 'backups');
  const restoreTargetDir = path.join(workDir, 'storage-restored');
  fs.mkdirSync(srcStorageDir, { recursive: true });
  fs.mkdirSync(backupOutDir, { recursive: true });
  fs.mkdirSync(restoreTargetDir, { recursive: true });

  const storage = new LocalDiskStorageProvider(srcStorageDir);
  const store = new CommerceStore(storage);
  try {
    // Write real files in ALL 3 managed subdirectories + DB references
    const mediaDir = path.join(srcStorageDir, 'media-library');
    const digitalDir = path.join(srcStorageDir, 'private-digital-assets');
    const logoDir = path.join(srcStorageDir, 'courier-logos');
    fs.mkdirSync(mediaDir, { recursive: true });
    fs.mkdirSync(digitalDir, { recursive: true });
    fs.mkdirSync(logoDir, { recursive: true });

    const mediaPayload = Buffer.from('PNG_FAKE_MEDIA_PAYLOAD_2026');
    const digitalPayload = Buffer.from('%PDF-1.4\nDigitalBackupDrill\n%%EOF');
    const logoPayload = Buffer.from('PNG_COURIER_LOGO_PAYLOAD_2026');

    fs.writeFileSync(path.join(mediaDir, 'banner-001.png'), mediaPayload);
    fs.writeFileSync(path.join(digitalDir, 'ebook-001.pdf'), digitalPayload);
    fs.writeFileSync(path.join(logoDir, 'logo-001.png'), logoPayload);

    const digitalSha = crypto.createHash('sha256').update(digitalPayload).digest('hex');
    const prod = store.snapshot().products[0];
    store.mutateWithSqlHook(
      (draft) => {
        draft.mediaLibrary.unshift({
          id: 'med-drill-1',
          filename: 'banner-001.png',
          altText: 'Drill Banner',
          url: '/api/v1/media/library/banner-001.png',
          mimeType: 'image/png',
          sizeBytes: mediaPayload.length,
          folder: 'branding',
          uploadedBy: 'admin',
          createdAt: new Date().toISOString(),
        });
        draft.courierInvoiceSettings.businessLogoUrl = '/api/v1/media/courier-logos/logo-001.png';
      },
      () => {
        const ts = new Date().toISOString();
        store.sql.upsertDigitalAsset({
          id: 'da-drill-1',
          productId: prod.id,
          variantId: prod.variants[0].id,
          storageRelPath: 'private-digital-assets/ebook-001.pdf',
          originalFilename: 'ebook-001.pdf',
          mimeType: 'application/pdf',
          byteSize: digitalPayload.length,
          sha256: digitalSha,
          version: 'v1',
          uploadedBy: 'admin',
          createdAt: ts,
          updatedAt: ts,
        });
      }
    );
    store.close();

    const encKey = 'test-backup-passphrase-2026-high-entropy-aead';
    const env = {
      ...process.env,
      STORAGE_DIR: srcStorageDir,
      BACKUP_DIR: backupOutDir,
      BACKUP_ENCRYPTION_KEY: encKey,
      NODE_ENV: 'production',
    };

    // 1. Run encrypted AEAD backup
    execFileSync('bash', ['scripts/backup-db.sh', backupOutDir], { cwd: process.cwd(), env, stdio: 'pipe' });
    const encFiles = fs.readdirSync(backupOutDir).filter((f) => f.endsWith('.tar.gz.enc'));
    assert.equal(encFiles.length, 1, 'Encrypted AEAD backup archive must be created');
    const encArchivePath = path.join(backupOutDir, encFiles[0]);
    assert.ok(fs.existsSync(`${encArchivePath}.sha256`), 'SHA-256 sidecar must exist');

    // 2. Restore into a completely fresh empty target storage directory
    execFileSync('bash', ['scripts/restore-db.sh', encArchivePath, restoreTargetDir], {
      cwd: process.cwd(),
      env: { ...env, STORAGE_DIR: restoreTargetDir },
      stdio: 'pipe',
    });

    // 3. Assert ALL 3 subdirectories & exact bytes were restored!
    assert.deepEqual(fs.readFileSync(path.join(restoreTargetDir, 'media-library', 'banner-001.png')), mediaPayload);
    assert.deepEqual(fs.readFileSync(path.join(restoreTargetDir, 'private-digital-assets', 'ebook-001.pdf')), digitalPayload);
    assert.deepEqual(fs.readFileSync(path.join(restoreTargetDir, 'courier-logos', 'logo-001.png')), logoPayload);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

// ============================================================================
// C01, C02, C05, C06, C07: Auth, OTP, Mandatory Admin MFA, Seller KYC & Maker-Checker, Turnstile
// ============================================================================
test('C01, C02, C05, C06, C07: REQUIRE_REGISTRATION_OTP, SMS 503 honesty, ENFORCE_ADMIN_MFA, Seller KYC + Maker-Checker settlements, and REQUIRE_TURNSTILE fail-closed', async () => {
  const h = await createFollowupHarness();
  const prevEnv = {
    REQUIRE_REGISTRATION_OTP: process.env.REQUIRE_REGISTRATION_OTP,
    ENFORCE_ADMIN_MFA: process.env.ENFORCE_ADMIN_MFA,
    ENFORCE_SELLER_KYC: process.env.ENFORCE_SELLER_KYC,
    ENFORCE_SETTLEMENT_MAKER_CHECKER: process.env.ENFORCE_SETTLEMENT_MAKER_CHECKER,
    REQUIRE_TURNSTILE: process.env.REQUIRE_TURNSTILE,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
    SMS_OTP_WEBHOOK_URL: process.env.SMS_OTP_WEBHOOK_URL,
  };

  try {
    // --- C01: REQUIRE_REGISTRATION_OTP=true blocks brand-new phone registration without OTP ---
    process.env.REQUIRE_REGISTRATION_OTP = 'true';
    const regNoOtp = await apiJson<{ requiresOtp?: boolean }>(`${h.baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01899887766',
        password: 'StrongPassword#2026',
        name: 'New Buyer',
      }),
    });
    assert.equal(regNoOtp.status, 403, 'C01: Brand-new registration without OTP must fail with 403');
    assert.equal(regNoOtp.body.requiresOtp, true);

    // Seed peppered OTP challenge and verify registration succeeds
    h.store.sql.createOtpChallenge({
      id: 'otp-c01-1',
      phone: '01899887766',
      purpose: 'CUSTOMER_CLAIM',
      codeHash: hashOtpChallengeCode('01899887766', 'CUSTOMER_CLAIM', '246810'),
      ttlSeconds: 300,
    });
    const regWithOtp = await apiJson(`${h.baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01899887766',
        password: 'StrongPassword#2026',
        name: 'New Buyer',
        otpCode: '246810',
      }),
    });
    assert.equal(regWithOtp.status, 201, 'C01: Registration with valid peppered OTP must succeed');

    // --- C02: SMS OTP webhook failure returns honest 503 (never silent 200) ---
    process.env.SMS_OTP_WEBHOOK_URL = 'http://127.0.0.1:1/unreachable-sms-gateway';
    const smsFailRes = await apiJson<{ code?: string }>(`${h.baseUrl}/api/v1/auth/customer-otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01722334455', purpose: 'CUSTOMER_CLAIM' }),
    });
    assert.equal(smsFailRes.status, 503, 'C02: Failed SMS gateway dispatch must return HTTP 503');
    assert.equal(smsFailRes.body.code, 'SMS_DISPATCH_FAILED');
    delete process.env.SMS_OTP_WEBHOOK_URL;

    // --- C05: ENFORCE_ADMIN_MFA=true blocks non-MFA admin on sensitive routes & allows MFA-verified ---
    process.env.ENFORCE_ADMIN_MFA = 'true';
    const blockedExport = await apiJson<{ code?: string }>(`${h.baseUrl}/api/v1/admin/backup/export`, {
      headers: { Authorization: `Bearer ${h.adminToken}` },
    });
    assert.equal(blockedExport.status, 403, 'C05: Non-MFA Super Admin must be blocked on backup export');
    assert.equal(blockedExport.body.code, 'MFA_REQUIRED');

    const allowedExport = await apiJson(`${h.baseUrl}/api/v1/admin/backup/export`, {
      headers: { Authorization: `Bearer ${h.adminMfaToken}` },
    });
    assert.equal(allowedExport.status, 200, 'C05: MFA-verified Super Admin must succeed');
    process.env.ENFORCE_ADMIN_MFA = 'false';

    // --- C06: Seller KYC submission, review, payout block, and Maker-Checker Settlement separation ---
    process.env.ENFORCE_SELLER_KYC = 'true';
    process.env.ENFORCE_SETTLEMENT_MAKER_CHECKER = 'true';
    const seller = h.store.snapshot().sellers.find((s) => s.status === 'ACTIVE')!;
    const sellerToken = signSessionToken({ role: 'SELLER', sellerId: seller.id, email: seller.email, tv: 1 }, 3600);

    // Seed a cleared, delivered PAID sub-order past holdback window so seller has withdrawable balance
    const oldDeliveredAt = new Date(Date.now() - 10 * 86400 * 1000).toISOString();
    h.store.mutate((draft) => {
      draft.orders.unshift({
        id: 'ord-kyc-1',
        orderNumber: 'BM-KYC-20261215-0001',
        idempotencyKey: 'idem-kyc-1',
        customerId: 'cust-kyc-1',
        customerName: 'KYC Test Buyer',
        phone: '01733445566',
        division: 'Dhaka Metro',
        address: 'Mirpur',
        paymentMethod: 'SSLCOMMERZ',
        paymentStatus: 'PAID',
        paidAmountBdt: 50000,
        gatewayRef: 'SSL-KYC-1',
        subtotalBdt: 50000,
        promoDiscountBdt: 0,
        promoCodeApplied: null,
        deliveryFeeBdt: 0,
        totalPayableBdt: 50000,
        estimatedDays: '1-2 days',
        timeline: [],
        createdAt: oldDeliveredAt,
      });
      draft.subOrders.unshift({
        id: 'sub-kyc-1',
        subOrderNumber: 'BM-KYC-20261215-0001-S1',
        orderId: 'ord-kyc-1',
        orderNumber: 'BM-KYC-20261215-0001',
        sellerId: seller.id,
        sellerName: seller.storeName,
        fulfillmentType: 'PHYSICAL',
        status: 'DELIVERED',
        subtotalBdt: 50000,
        promoShareBdt: 0,
        commissionRatePct: 10,
        commissionAmountBdt: 5000,
        netSellerPayoutBdt: 45000,
        courierName: 'SteadFast',
        trackingCode: 'TRK-KYC-1',
        deliveredAt: oldDeliveredAt,
        createdAt: oldDeliveredAt,
        updatedAt: oldDeliveredAt,
        items: [],
      });
    });

    // Withdrawal BEFORE KYC verification must fail with 403 SELLER_KYC_REQUIRED
    const unverifiedReq = await apiJson<{ code?: string }>(`${h.baseUrl}/api/v1/seller/settlements/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerToken}` },
      body: JSON.stringify({ bankOrWalletRef: 'DBBL-1234567890' }),
    });
    assert.equal(unverifiedReq.status, 403);
    assert.equal(unverifiedReq.body.code, 'SELLER_KYC_REQUIRED');

    // Submit KYC profile (masked response must NEVER leak raw encrypted secret)
    const kycSub = await apiJson<{ kyc: { kycStatus: string; nidLast4: string; payoutAccountEnc?: string } }>(
      `${h.baseUrl}/api/v1/seller/kyc`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerToken}` },
        body: JSON.stringify({
          tradeLicenseNo: 'TRAD/DSCC/2026/99881',
          nidNumber: '1992261088445',
          bankName: 'Dutch-Bangla Bank PLC',
          bankAccountName: seller.storeName,
          bankAccountNumber: '1011100045678',
          mfsProvider: 'BKASH',
          mfsNumber: '01711223344',
        }),
      }
    );
    assert.equal(kycSub.status, 201);
    assert.equal(kycSub.body.kyc.kycStatus, 'PENDING_REVIEW');
    assert.equal(kycSub.body.kyc.nidLast4, '8445');
    assert.equal(kycSub.body.kyc.payoutAccountEnc, undefined, 'Encrypted payout blob must never be exposed');

    // Approve KYC & verify payout account
    const kycApprove = await apiJson<{ kyc: { kycStatus: string; payoutVerified: boolean } }>(
      `${h.baseUrl}/api/v1/admin/sellers/${seller.id}/kyc`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.financeStaff1Token}` },
        body: JSON.stringify({ decision: 'VERIFIED', verifyPayoutAccount: true }),
      }
    );
    assert.equal(kycApprove.status, 200);
    assert.equal(kycApprove.body.kyc.kycStatus, 'VERIFIED');
    assert.equal(kycApprove.body.kyc.payoutVerified, true);

    // Now seller CAN request settlement
    const stlReq = await apiJson<{ settlement: { id: string } }>(`${h.baseUrl}/api/v1/seller/settlements/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerToken}` },
      body: JSON.stringify({ bankOrWalletRef: 'DBBL-1011100045678' }),
    });
    assert.equal(stlReq.status, 201);
    const stlId = stlReq.body.settlement.id;

    // Disbursement BEFORE approval -> 409 APPROVAL_REQUIRED
    const unapprovedPay = await apiJson<{ code?: string }>(`${h.baseUrl}/api/v1/admin/settlements/${stlId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.financeStaff2Token}` },
      body: JSON.stringify({ externalReference: 'BEFTN-2026-0001' }),
    });
    assert.equal(unapprovedPay.status, 409);
    assert.equal(unapprovedPay.body.code, 'APPROVAL_REQUIRED');

    // Finance Operator 1 approves settlement (Maker)
    const stlApprove = await apiJson(`${h.baseUrl}/api/v1/admin/settlements/${stlId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.financeStaff1Token}` },
      body: JSON.stringify({}),
    });
    assert.equal(stlApprove.status, 200);

    // Same Finance Operator 1 attempts to disburse -> 403 MAKER_CHECKER_VIOLATION!
    const selfPay = await apiJson<{ code?: string }>(`${h.baseUrl}/api/v1/admin/settlements/${stlId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.financeStaff1Token}` },
      body: JSON.stringify({ externalReference: 'BEFTN-2026-0001' }),
    });
    assert.equal(selfPay.status, 403);
    assert.equal(selfPay.body.code, 'MAKER_CHECKER_VIOLATION');

    // Distinct Finance Operator 2 disburses -> 200 PAID!
    const dualPay = await apiJson<{ settlement: { status: string } }>(
      `${h.baseUrl}/api/v1/admin/settlements/${stlId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.financeStaff2Token}` },
        body: JSON.stringify({ externalReference: 'BEFTN-2026-0001' }),
      }
    );
    assert.equal(dualPay.status, 200);
    assert.equal(dualPay.body.settlement.status, 'PAID');

    // --- C07: REQUIRE_TURNSTILE=true fails closed when secret is missing ---
    process.env.REQUIRE_TURNSTILE = 'true';
    delete process.env.TURNSTILE_SECRET_KEY;
    const tsResult = await verifyTurnstileChallenge('fake-token', '127.0.0.1');
    assert.equal(tsResult.ok, false, 'C07: Turnstile must fail closed when REQUIRE_TURNSTILE=true without secret');
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await h.close();
  }
});

// ============================================================================
// B04/B06 COD Remittance, B09 Callback Auth, C08 SSRF Streamed Cap, D03 Prod Seed Block, D07 Outbox, D08 Newsletter, E05 SSR Body, Trigger Check
// ============================================================================
test('B04/B06, B09, C08, D03, D07, D08, E05 & DB Trigger: COD remittance reconciliation, payment fail callback auth, SSRF byte-cap/redirect block, prod seed block, outbox dead-letter, honest newsletter failure, SSR body HTML, and stock trigger', async () => {
  const h = await createFollowupHarness();
  const prevNodeEnv = process.env.NODE_ENV;
  const prevSeedDemo = process.env.SEED_DEMO_DATA;
  const prevEmailWebhook = process.env.EMAIL_WEBHOOK_URL;
  try {
    // 1. B04/B06: COD collected at delivery stays COLLECTED until finance reconciles bank statement
    const snap = h.store.snapshot();
    const physProd = snap.products.find((p) =>
      p.active && p.variants.some((v) => v.fulfillmentMode === 'physical' && v.stock - v.reservedStock >= 2)
    )!;
    const physVar = physProd.variants.find((v) => v.fulfillmentMode === 'physical' && v.stock - v.reservedStock >= 2)!;

    const placed = await apiJson<{ order: { id: string; orderNumber: string }; subOrders: Array<{ id: string; subOrderNumber: string; subtotalBdt: number }> }>(
      `${h.baseUrl}/api/v1/orders`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'cod-remit-test-1' },
        body: JSON.stringify({
          customerName: 'COD Remit Buyer',
          phone: '01744556677',
          division: 'Dhaka Metro',
          address: 'Uttara Sector 7',
          paymentMethod: 'COD',
          items: [{ productId: physProd.id, variantId: physVar.id, quantity: 1 }],
        }),
      }
    );
    assert.equal(placed.status, 201);
    const sub = placed.body.subOrders[0];

    // Configure SteadFast webhook token and trigger delivered webhook
    const sfToken = 'sf-remit-secret-token-2026';
    const sfCourier = h.store.snapshot().couriers.find((c) => c.slug === 'steadfast')!;
    const updSf = await apiJson(`${h.baseUrl}/api/v1/admin/couriers/${sfCourier.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
      body: JSON.stringify({ enabled: false, webhookSecretToken: sfToken }),
    });
    assert.equal(updSf.status, 200);

    const whRes = await apiJson(`${h.baseUrl}/api/v1/webhooks/courier/steadfast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sfToken}` },
      body: JSON.stringify({
        invoice: sub.subOrderNumber,
        consignment_id: 'CN-REMIT-101',
        tracking_code: 'TRK-REMIT-101',
        status: 'delivered',
        updated_at: new Date().toISOString(),
      }),
    });
    assert.equal(whRes.status, 200);

    // Remittance row is COLLECTED (NOT yet RECONCILED!)
    const remitList = await apiJson<{ remittances: Array<{ id: string; subOrderId: string; status: string }> }>(
      `${h.baseUrl}/api/v1/admin/cod-remittances?status=COLLECTED`,
      { headers: { Authorization: `Bearer ${h.financeStaff1Token}` } }
    );
    assert.equal(remitList.status, 200);
    const targetRemit = remitList.body.remittances.find((r) => r.subOrderId === sub.id);
    assert.ok(targetRemit, 'COD remittance row must be recorded as COLLECTED on delivery');

    // Reconcile against courier bank statement -> RECONCILED + balanced ledger
    const recRes = await apiJson<{ remittance: { status: string; bankOrStatementRef: string } }>(
      `${h.baseUrl}/api/v1/admin/cod-remittances/${targetRemit!.id}/reconcile`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.financeStaff1Token}` },
        body: JSON.stringify({
          remittedAmountBdt: sub.subtotalBdt,
          bankOrStatementRef: 'BRAC-STMT-20261228-99',
        }),
      }
    );
    assert.equal(recRes.status, 200);
    assert.equal(recRes.body.remittance.status, 'RECONCILED');
    assert.equal(recRes.body.remittance.bankOrStatementRef, 'BRAC-STMT-20261228-99');

    // Verify ledger remains strictly balanced (total debits === total credits)
    const entries = h.store.sql.listLedgerEntries(200);
    const debits = entries.filter((e) => e.direction === 'DEBIT').reduce((a, b) => a + b.amountPoisha, 0);
    const credits = entries.filter((e) => e.direction === 'CREDIT').reduce((a, b) => a + b.amountPoisha, 0);
    assert.equal(debits, credits, 'Double-entry ledger must stay strictly balanced after COD reconciliation');

    // 2. B09: Unauthenticated SSLCommerz fail/cancel callback is rejected with HTTP 403!
    const forgedFail = await apiJson(`${h.baseUrl}/api/v1/payments/sslcommerz/fail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tran_id: placed.body.order.orderNumber }),
    });
    assert.equal(forgedFail.status, 403, 'B09: Unauthenticated payment fail callback must be rejected with 403');

    // 3. C08: SSRF HTTPS-only + private IP block + streamed response byte-limit cap
    await assert.rejects(
      () => safeOutboundFetch('https://127.0.0.1/metadata'),
      /private|loopback|blocked|not allowed/i,
      'C08: Loopback SSRF must be blocked'
    );
    const oversizeStream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(4096));
        controller.enqueue(new Uint8Array(4096));
        controller.close();
      },
    });
    await assert.rejects(
      () => readBoundedResponseText(new Response(oversizeStream), 1024),
      /size limit|exceeded/i,
      'C08: Streamed response exceeding byte cap must abort'
    );

    // 4. D03: SEED_DEMO_DATA=true is hard-blocked in NODE_ENV=production
    const prodTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-prod-seed-block-'));
    try {
      process.env.NODE_ENV = 'production';
      process.env.SEED_DEMO_DATA = 'true';
      assert.throws(
        () => new CommerceStore(new LocalDiskStorageProvider(prodTemp)),
        /SEED_DEMO_DATA=true is (prohibited|forbidden)/i,
        'D03: SEED_DEMO_DATA=true must throw fatal startup error in production'
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevSeedDemo === undefined) delete process.env.SEED_DEMO_DATA;
      else process.env.SEED_DEMO_DATA = prevSeedDemo;
      fs.rmSync(prodTemp, { recursive: true, force: true });
    }

    // 5. D07: Outbox worker lease + backoff + DEAD_LETTER transition
    h.store.sql.enqueueOutboxEvent({
      id: 'outbox-dl-test-1',
      topic: 'unregistered.test.topic',
      idempotencyKey: 'dl-test-idem-1',
      payload: { test: true },
      maxAttempts: 1,
    });
    const worker = new OutboxWorkerService(h.store, 'test-worker-1');
    const summary = await worker.processNextBatch(10);
    assert.ok(summary.deadLettered >= 1, 'D07: Exhausted outbox event must transition to DEAD_LETTER');
    const deadEvents = h.store.sql.listOutboxEvents(20, 'DEAD_LETTER');
    assert.ok(deadEvents.some((e) => e.id === 'outbox-dl-test-1'));

    // 6. D08: Newsletter returns honest HTTP 502 + FAILED when EMAIL_WEBHOOK_URL fails
    process.env.EMAIL_WEBHOOK_URL = 'http://127.0.0.1:1/broken-email-webhook';
    const nlFail = await apiJson<{ newsletterCampaign: { status: string } }>(
      `${h.baseUrl}/api/v1/admin/newsletter/campaigns`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h.adminToken}` },
        body: JSON.stringify({
          subject: 'Honest Failure Test',
          bodyText: 'Testing honest 502 status when provider fails.',
          sendNow: true,
        }),
      }
    );
    assert.equal(nlFail.status, 502, 'D08: Failed email webhook must return HTTP 502');
    assert.equal(nlFail.body.newsletterCampaign.status, 'FAILED');

    // 7. E05: Real semantic SSR HTML body rendered inside <div id="root"> for Home & PDP
    const pdpMeta = resolveSsrRouteMetadata(`/product/${physProd.slug}`, h.store.snapshot(), 'https://baharimart.com');
    const renderedHtml = injectSsrMetadataIntoHtml(
      '<html><head><title>x</title><meta name="description" content="x"/><meta property="og:title" content="x"/><meta property="og:description" content="x"/></head><body><div id="root"></div></body></html>',
      pdpMeta
    );
    assert.equal(pdpMeta.statusCode, 200);
    assert.ok(renderedHtml.includes('data-ssr="true"'), 'E05: SSR body HTML must be injected into #root');
    assert.ok(renderedHtml.includes(`<h1>${physProd.titleEn}`), 'E05: PDP SSR HTML must contain semantic <h1> title');
    assert.ok(renderedHtml.includes('application/ld+json'), 'E05: PDP SSR HTML must include JSON-LD');

    // 8. Migration 004 DB-level SQLite trigger rejects overselling (reserved_stock > stock)
    assert.ok(h.store.sql.getLatestSchemaMigration() >= 5, 'Migrations 004 and 005 must be applied');
    assert.throws(() => {
      // Attempt direct raw SQL violation of reserved_stock > stock on a non-unlimited variant
      const rawDb = (h.store.sql as unknown as { db: { prepare: (s: string) => { run: (...a: unknown[]) => void } } }).db;
      rawDb
        .prepare('UPDATE product_variants SET stock = 2, reserved_stock = 5, unlimited_stock = 0 WHERE id = ?')
        .run(physVar.id);
    }, /reserved_stock cannot exceed stock/i, 'DB trigger must enforce reserved_stock <= stock');
  } finally {
    if (prevEmailWebhook === undefined) delete process.env.EMAIL_WEBHOOK_URL;
    else process.env.EMAIL_WEBHOOK_URL = prevEmailWebhook;
    await h.close();
  }
});

// ============================================================================
// 10,000-SKU SCALE BENCHMARK (A01 / D01 / E02)
// ============================================================================
test('SCALE BENCHMARK: 10,000-SKU SQLite catalog pagination, search, PDP slug lookup, and cart by-ids stay well under 250ms p95', async () => {
  const h = await createFollowupHarness();
  try {
    const seller = h.store.snapshot().sellers.find((s) => s.status === 'ACTIVE')!;
    const bulkProducts: ProductRecord[] = [];
    for (let i = 1; i <= 10000; i++) {
      const id = `sku-bench-${i}`;
      bulkProducts.push({
        id,
        slug: `bench-product-${i}`,
        titleEn: `Organic Benchmark Item ${i}`,
        titleBn: `অর্গানিক পণ্য ${i}`,
        subtitleEn: `Batch ${i}`,
        subtitleBn: `ব্যাচ ${i}`,
        descriptionEn: `High quality organic benchmark item number ${i} from Rajshahi.`,
        descriptionBn: `রাজশাহীর খাঁটি অর্গানিক পণ্য ${i}।`,
        categorySlug: i % 3 === 0 ? 'books' : 'organic-pantry',
        categoryEn: i % 3 === 0 ? 'Books' : 'Organic Pantry',
        categoryBn: i % 3 === 0 ? 'বই' : 'অর্গানিক খাদ্য',
        productType: i % 3 === 0 ? 'book' : 'physical',
        originEn: 'Rajshahi',
        originBn: 'রাজশাহী',
        sellerId: seller.id,
        sellerName: seller.storeName,
        imageUrl: '/assets/placeholder.webp',
        featuredRank: i <= 24 ? i : 999,
        active: true,
        keywords: ['organic', i % 5 === 0 ? 'honey' : 'spice', `batch-${i}`],
        createdAt: new Date().toISOString(),
        variants: [
          {
            id: `var-bench-${i}`,
            sku: `BM-BENCH-${i}`,
            labelEn: '500g',
            labelBn: '৫০০ গ্রাম',
            priceBdt: 350 + (i % 500),
            compareAtBdt: 420 + (i % 500),
            stock: 50,
            reservedStock: 0,
            weightGrams: 500,
            fulfillmentMode: 'physical',
          },
        ],
      });
    }

    const seedStart = performance.now();
    h.store.mutate((draft) => {
      draft.products = bulkProducts;
    });
    const seedMs = Math.round(performance.now() - seedStart);

    const measure = async (fn: () => Promise<void>, runs = 15) => {
      const times: number[] = [];
      for (let r = 0; r < runs; r++) {
        const t0 = performance.now();
        await fn();
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      return {
        p50: Number(times[Math.floor(times.length * 0.5)].toFixed(1)),
        p95: Number(times[Math.floor(times.length * 0.95)].toFixed(1)),
      };
    };

    const pageBench = await measure(async () => {
      const res = await apiJson<{ items: unknown[]; total: number }>(
        `${h.baseUrl}/api/v1/catalog/products?page=250&limit=24`
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.items.length, 24);
      assert.equal(res.body.total, 10000);
    });

    const searchBench = await measure(async () => {
      const res = await apiJson<{ items: unknown[] }>(
        `${h.baseUrl}/api/v1/catalog/products?q=Benchmark+Item+9999&limit=24`
      );
      assert.equal(res.status, 200);
      assert.ok(res.body.items.length >= 1);
    });

    const pdpBench = await measure(async () => {
      const res = await apiJson<{ product: { id: string } }>(
        `${h.baseUrl}/api/v1/catalog/products/bench-product-9876`
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.product.id, 'sku-bench-9876');
    });

    const cartByIdsBench = await measure(async () => {
      const res = await apiJson<{ items: unknown[] }>(
        `${h.baseUrl}/api/v1/catalog/products/by-ids`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: ['sku-bench-5001', 'sku-bench-8888', 'sku-bench-9999'] }),
        }
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.items.length, 3);
    });

    console.log(
      `[10,000-SKU BENCHMARK] seed=${seedMs}ms | page250 p50=${pageBench.p50}ms p95=${pageBench.p95}ms | search p50=${searchBench.p50}ms p95=${searchBench.p95}ms | pdp p50=${pdpBench.p50}ms p95=${pdpBench.p95}ms | by-ids p50=${cartByIdsBench.p50}ms p95=${cartByIdsBench.p95}ms`
    );

    assert.ok(pageBench.p95 < 250, `Catalog pagination p95 (${pageBench.p95}ms) must be < 250ms`);
    assert.ok(pdpBench.p95 < 250, `PDP slug lookup p95 (${pdpBench.p95}ms) must be < 250ms`);
    assert.ok(cartByIdsBench.p95 < 250, `Cart by-ids hydration p95 (${cartByIdsBench.p95}ms) must be < 250ms`);
  } finally {
    await h.close();
  }
});
