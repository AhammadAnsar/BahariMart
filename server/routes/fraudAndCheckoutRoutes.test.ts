import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
import { createApiRouter } from './api';

async function startTestApp() {
  process.env.DISABLE_RATE_LIMIT_FOR_TEST = '1';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-hs-'));
  const storage = new LocalDiskStorageProvider(tmpDir);
  const store = new CommerceStore(storage);
  const cache = new MemoryLruCacheProvider(100);
  const search = new BilingualCatalogSearchProvider();
  const payment = new BdPaymentGatewayProvider();
  const logistics = new BdCourierLogisticsProvider();
  const queue = new PersistentJobQueueProvider(
    () => store.snapshot().jobs,
    (nextJobs) => {
      store.mutate((draft) => {
        draft.jobs = nextJobs;
      });
    },
    async () => {},
    {
      claimPending: (n) => store.claimPendingJobsAtomically(n),
      finalize: (id, status, err) => store.finalizeJobStatus(id, status, err),
    }
  );
  const notifications = new OutboxNotificationProvider(queue);

  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use(
    '/api/v1',
    createApiRouter({
      store,
      storage,
      cache,
      search,
      payment,
      logistics,
      notifications,
      queue,
    })
  );

  const server = await new Promise<import('http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const cleanup = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  try {
    // Claim first-run admin passcode to get a real signed session token
    const claimRes = await fetch(`${baseUrl}/api/v1/auth/admin-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'TestAdminPass#2026' }),
    });
    assert.equal(claimRes.status, 201);
    const { token: adminToken } = (await claimRes.json()) as { token: string };

    return { baseUrl, store, adminToken, cleanup };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

test('HelloSquare parity flow: incomplete checkout capture, risk preview (no PII), blocklist COD block, and conversion', async () => {
  const { baseUrl, store, adminToken, cleanup } = await startTestApp();
  try {
    const sampleProduct = store.snapshot().products[0];
    assert.ok(sampleProduct, 'seeded catalog should have at least one product');
    const sampleVariant = sampleProduct.variants[0];

    // 1. Public bundles endpoint returns active seeded bundles
    const bundlesRes = await fetch(`${baseUrl}/api/v1/public/bundles`);
    assert.equal(bundlesRes.status, 200);
    const bundlesData = (await bundlesRes.json()) as { bundles: Array<{ id: string }> };
    assert.ok(Array.isArray(bundlesData.bundles) && bundlesData.bundles.length >= 1);

    // 2. Public incomplete checkout capture
    const phone = '01711889900';
    const incRes = await fetch(`${baseUrl}/api/v1/checkout/incomplete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        customerName: 'Nadia Rahman',
        division: 'Dhaka',
        district: 'Dhaka',
        thana: 'Dhanmondi',
        address: 'Road 7A, Dhanmondi',
        items: [{ productId: sampleProduct.id, variantId: sampleVariant.id, quantity: 1 }],
      }),
    });
    assert.equal(incRes.status, 200);
    const incJson = (await incRes.json()) as { recorded: boolean; id: string | null };
    assert.equal(incJson.recorded, true);
    assert.ok(incJson.id);

    // 3. Public risk preview does not expose raw PII or score, allows COD initially
    const previewRes = await fetch(
      `${baseUrl}/api/v1/checkout/risk-preview?phone=${encodeURIComponent(phone)}&subtotalBdt=1200`
    );
    assert.equal(previewRes.status, 200);
    const preview = (await previewRes.json()) as Record<string, unknown>;
    assert.equal(preview.codAllowed, true);
    assert.equal('score' in preview, false, 'risk preview must not leak numeric risk score');
    assert.equal('courierBreakdown' in preview, false, 'risk preview must not leak courier history');

    // 4. Unauthenticated admin fraud check is rejected (fail-closed RBAC)
    const unauthFraud = await fetch(`${baseUrl}/api/v1/admin/fraud/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    assert.equal(unauthFraud.status, 401);

    // 5. Admin blocks the phone -> risk check & COD checkout both block COD
    const blockRes = await fetch(`${baseUrl}/api/v1/admin/fraud/block`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ phone, reason: 'Fake COD returns' }),
    });
    assert.equal(blockRes.status, 201);

    const checkRes = await fetch(`${baseUrl}/api/v1/admin/fraud/check`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ phone, subtotalBdt: 1200 }),
    });
    assert.equal(checkRes.status, 200);
    const checkJson = (await checkRes.json()) as {
      results: Array<{ isBlocked: boolean; codAllowed: boolean; score: number }>;
    };
    assert.equal(checkJson.results[0].isBlocked, true);
    assert.equal(checkJson.results[0].codAllowed, false);
    assert.equal(checkJson.results[0].score, 95);

    // COD order attempt on blocklisted phone must be rejected with COD policy error
    const blockedOrderRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Nadia Rahman',
        phone,
        division: 'Dhaka Metro',
        address: 'House 12, Road 7A, Dhanmondi, Dhaka',
        paymentMethod: 'COD',
        items: [{ productId: sampleProduct.id, variantId: sampleVariant.id, quantity: 1 }],
      }),
    });
    assert.equal(blockedOrderRes.status, 400);
    const blockedErr = (await blockedOrderRes.json()) as { error: string };
    assert.match(blockedErr.error, /Cash on Delivery is unavailable/i);

    // 6. Admin unblocks & trusts phone -> COD order succeeds and auto-converts incomplete checkout
    await fetch(`${baseUrl}/api/v1/admin/fraud/block/${encodeURIComponent(phone)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await fetch(`${baseUrl}/api/v1/admin/fraud/trust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ phone, note: 'Verified VIP' }),
    });

    const okOrderRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Nadia Rahman',
        phone,
        division: 'Dhaka Metro',
        address: 'House 12, Road 7A, Dhanmondi, Dhaka',
        paymentMethod: 'COD',
        items: [{ productId: sampleProduct.id, variantId: sampleVariant.id, quantity: 1 }],
      }),
    });
    assert.equal(okOrderRes.status, 201);
    const createdOrder = (await okOrderRes.json()) as { order: { orderNumber: string } };

    const incRecord = store
      .snapshot()
      .incompleteCheckouts.find((c) => c.id === incJson.id);
    assert.equal(incRecord?.status, 'CONVERTED');
    assert.equal(incRecord?.convertedOrderNumber, createdOrder.order.orderNumber);
  } finally {
    await cleanup();
  }
});
