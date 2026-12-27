import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import type { AddressInfo } from 'node:net';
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
import { signWebhookPayload } from '../providers/webhooks';
import { createApiRouter } from './api';

async function startIsolatedServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-prod-test-'));
  const storage = new LocalDiskStorageProvider(tmpDir);
  const store = new CommerceStore(storage);
  const cache = new MemoryLruCacheProvider(100);
  const search = new BilingualCatalogSearchProvider();
  const payment = new BdPaymentGatewayProvider();
  const logistics = new BdCourierLogisticsProvider();
  const queue = new PersistentJobQueueProvider(
    () => store.snapshot().jobs,
    (jobs) => {
      store.mutate((draft) => {
        draft.jobs = jobs;
      });
    }
  );
  const notifications = new OutboxNotificationProvider(queue);

  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1',
    createApiRouter({ store, cache, search, storage, payment, logistics, queue, notifications })
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    store,
    cleanup: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          fs.rmSync(tmpDir, { recursive: true, force: true });
          resolve();
        });
      }),
  };
}

test('Production readiness: seller demo bypass removed, admin password provisioning, comments, payment bounds & stock lifecycle', async () => {
  const { baseUrl, store, cleanup } = await startIsolatedServer();
  try {
    // 1. Unauthenticated /auth/seller-demo bypass MUST be gone (404)
    const demoRes = await fetch(`${baseUrl}/api/v1/auth/seller-demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sellerId: 'seller-dhaka-naturals' }),
    });
    assert.equal(demoRes.status, 404);

    // 2. Claim Admin Passcode & provision password for seeded seller
    const claimRes = await fetch(`${baseUrl}/api/v1/auth/admin-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'ProdAdmin2026!' }),
    });
    assert.equal(claimRes.status, 201);
    const { token: adminToken } = (await claimRes.json()) as { token: string };

    const pwdRes = await fetch(
      `${baseUrl}/api/v1/admin/sellers/seller-dhaka-naturals/password`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ password: 'VendorSecure2026!' }),
      }
    );
    assert.equal(pwdRes.status, 200);

    // Seller can now authenticate with real email + password
    const sellerLoginRes = await fetch(`${baseUrl}/api/v1/auth/seller-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'dhaka.naturals@baharimart.com',
        password: 'VendorSecure2026!',
      }),
    });
    assert.equal(sellerLoginRes.status, 200);
    const sellerLoginData = (await sellerLoginRes.json()) as { token: string; seller: { id: string } };
    assert.ok(sellerLoginData.token);
    assert.equal(sellerLoginData.seller.id, 'seller-dhaka-naturals');

    // Wrong password rejected
    const badLogin = await fetch(`${baseUrl}/api/v1/auth/seller-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'dhaka.naturals@baharimart.com',
        password: 'WrongPassword99',
      }),
    });
    assert.equal(badLogin.status, 401);

    // Short password registration rejected (<8 chars)
    const shortReg = await fetch(`${baseUrl}/api/v1/auth/seller-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeName: 'Short Pass Store',
        ownerName: 'Test Owner',
        email: 'short@test.com',
        phone: '01712345678',
        city: 'Dhaka',
        password: '123456',
      }),
    });
    assert.equal(shortReg.status, 400);

    // 3. Public Q&A / Comments persistence, moderation & official reply (email stripped on GET)
    const firstProd = store.snapshot().products.find((p) => p.productType === 'physical' && p.variants[0]);
    assert.ok(firstProd, 'Expected at least one physical product in catalog');
    const firstVariant = firstProd.variants[0];

    const submitCmtRes = await fetch(`${baseUrl}/api/v1/public/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: 'product',
        targetId: firstProd.id,
        authorName: 'Rafiq Hasan',
        authorEmail: 'rafiq.private@example.com',
        content: 'Is this batch freshly harvested this season?',
      }),
    });
    assert.equal(submitCmtRes.status, 201);
    const { comment: createdCmt } = (await submitCmtRes.json()) as {
      comment: { id: string; status: string };
    };

    // Approve + reply via Admin
    const approveRes = await fetch(`${baseUrl}/api/v1/admin/comments/${createdCmt.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        status: 'APPROVED',
        replyText: 'Yes, packed fresh this week with sealed food-grade jar.',
      }),
    });
    assert.equal(approveRes.status, 200);

    const getCmtRes = await fetch(
      `${baseUrl}/api/v1/public/comments?targetType=product&targetId=${encodeURIComponent(firstProd.id)}`
    );
    assert.equal(getCmtRes.status, 200);
    const getCmtData = (await getCmtRes.json()) as {
      comments: Array<Record<string, unknown>>;
    };
    const foundCmt = getCmtData.comments.find((c) => c.id === createdCmt.id);
    assert.ok(foundCmt);
    assert.equal(foundCmt.replyText, 'Yes, packed fresh this week with sealed food-grade jar.');
    assert.equal('authorEmail' in foundCmt, false, 'Public comments must never leak authorEmail');

    // 4. Payment gateway bounds enforcement & surcharge fee recording
    store.mutate((draft) => {
      const nagad = draft.paymentGateways.find((g) => g.id === 'NAGAD');
      if (nagad) {
        nagad.minOrderBdt = 50000;
      }
      const bkash = draft.paymentGateways.find((g) => g.id === 'BKASH');
      if (bkash) {
        bkash.surchargePct = 2;
      }
    });

    const rejectedMinOrder = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: firstProd.id, variantId: firstVariant.id, quantity: 1 }],
        customerName: 'Nadia Islam',
        phone: '01711223344',
        division: 'Dhaka Metro',
        address: 'House 12, Dhanmondi, Dhaka',
        paymentMethod: 'NAGAD',
        idempotencyKey: 'idem-min-order-check',
      }),
    });
    assert.equal(rejectedMinOrder.status, 400);

    const rejectedUnconfiguredBkash = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: firstProd.id, variantId: firstVariant.id, quantity: 1 }],
        customerName: 'Nadia Islam',
        phone: '01711223344',
        division: 'Dhaka Metro',
        address: 'House 12, Dhanmondi, Dhaka',
        paymentMethod: 'BKASH',
        idempotencyKey: 'idem-unconfigured-bkash',
      }),
    });
    assert.equal(rejectedUnconfiguredBkash.status, 400);

    // 5. Inventory reservation + cancellation release lifecycle (COD)
    const stockBefore = store
      .snapshot()
      .products.find((p) => p.id === firstProd.id)!
      .variants.find((v) => v.id === firstVariant.id)!;
    const initialStock = stockBefore.stock;
    const initialReserved = stockBefore.reservedStock;

    const createOrderRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: firstProd.id, variantId: firstVariant.id, quantity: 2 }],
        customerName: 'Nadia Islam',
        phone: '01711223344',
        division: 'Dhaka Metro',
        address: 'House 12, Dhanmondi, Dhaka',
        paymentMethod: 'COD',
        idempotencyKey: 'idem-lifecycle-01',
      }),
    });
    assert.equal(createOrderRes.status, 201);
    const { order } = (await createOrderRes.json()) as {
      order: { id: string; orderNumber: string; totalPayableBdt: number; paymentStatus: string };
    };
    assert.equal(order.paymentStatus, 'PENDING_COD');

    // Check financial transaction was recorded as PENDING for COD
    const tx = store.snapshot().transactions.find((t) => t.orderId === order.id);
    assert.ok(tx);
    assert.equal(tx.status, 'PENDING');

    // Check reservedStock increased by 2
    const afterPlace = store
      .snapshot()
      .products.find((p) => p.id === firstProd.id)!
      .variants.find((v) => v.id === firstVariant.id)!;
    assert.equal(afterPlace.reservedStock, initialReserved + 2);

    // Check order.created webhook job was enqueued
    const whJob = store.snapshot().jobs.find((j) => j.idempotencyKey === `wh:created:${order.orderNumber}`);
    assert.ok(whJob);
    assert.equal(whJob.type, 'DISPATCH_WEBHOOK');

    // Cancel order via Admin -> reservedStock must release back to initialReserved
    const cancelRes = await fetch(`${baseUrl}/api/v1/admin/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    assert.equal(cancelRes.status, 200);

    const afterCancel = store
      .snapshot()
      .products.find((p) => p.id === firstProd.id)!
      .variants.find((v) => v.id === firstVariant.id)!;
    assert.equal(afterCancel.stock, initialStock);
    assert.equal(afterCancel.reservedStock, initialReserved);

    // 6. Webhook HMAC signature check
    const sig = signWebhookPayload('{"hello":"world"}', 'test-secret');
    assert.ok(sig.startsWith('sha256=') && sig.length === 71);
  } finally {
    await cleanup();
  }
});
