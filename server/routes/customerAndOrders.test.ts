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
import { createApiRouter, resolveConfiguredEnvAdminPasscode } from './api';
import { resolveAuditLogLevel } from '../security/logger';

async function startIsolatedServer() {
  process.env.ALLOW_DEV_OTP_PREVIEW = '1';
  process.env.DISABLE_RATE_LIMIT_FOR_TEST = '1';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-cust-ord-test-'));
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

test('Vendor-scoped Order IDs, Admin Order Detail actions, and Customer Dashboard auth & isolation', async () => {
  const { baseUrl, store, cleanup } = await startIsolatedServer();
  try {
    // 1. Verify seeded order uses BM<VC>-YYMM001 format
    const snap0 = store.snapshot();
    const seeded = snap0.orders.find((o) => o.id === 'ord-seed-1001');
    assert.ok(seeded);
    assert.equal(seeded.orderNumber, 'BMDN-2612001');
    assert.equal(seeded.phone, '01715889900');

    // 2. Claim admin passcode
    const claimRes = await fetch(`${baseUrl}/api/v1/auth/admin-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'OrderAdmin2026!' }),
    });
    assert.equal(claimRes.status, 201);
    const { token: adminToken } = (await claimRes.json()) as { token: string };

    // 3. Place a new checkout order for a stocked physical product -> generates BM<VC>-YYMM###
    const physProd = snap0.products.find(
      (p) =>
        p.active &&
        p.productType !== 'digital' &&
        p.variants.some((v) => !v.unlimitedStock && v.stock - v.reservedStock >= 5)
    );
    assert.ok(physProd);
    const physVar = physProd.variants.find(
      (v) => !v.unlimitedStock && v.stock - v.reservedStock >= 5
    )!;
    const { deriveVendorShortCode } = await import('../../src/shared/orderIdFormat');
    const expectedPrefix = `BM${deriveVendorShortCode(physProd.sellerName)}-`;
    const initialReserved = physVar.reservedStock;

    const placeRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Farhana Akter',
        phone: '01911223344',
        email: 'farhana@example.com',
        division: 'Dhaka Metro',
        address: 'House 12, Road 4, Uttara Sector 7',
        paymentMethod: 'COD',
        items: [{ productId: physProd.id, variantId: physVar.id, quantity: 2 }],
      }),
    });
    assert.equal(placeRes.status, 201);
    const placed = (await placeRes.json()) as {
      order: { id: string; orderNumber: string; totalPayableBdt: number; customerId: string };
    };
    assert.ok(
      placed.order.orderNumber.startsWith(expectedPrefix),
      `Expected ${placed.order.orderNumber} to start with ${expectedPrefix}`
    );
    assert.match(placed.order.orderNumber, /^BM[A-Z]{2}-\d{4}\d{3,}$/);
    assert.match(placed.order.customerId, /^cust-[a-f0-9]+$/);

    // Place a second order for the same vendor in the same month -> sequence increments by +1
    const placeRes2 = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Tanvir Ahmed',
        phone: '01811223355',
        division: 'Chattogram',
        address: 'Agrabad C/A',
        paymentMethod: 'COD',
        items: [{ productId: physProd.id, variantId: physVar.id, quantity: 1 }],
      }),
    });
    assert.equal(placeRes2.status, 201);
    const placed2 = (await placeRes2.json()) as { order: { orderNumber: string } };
    const seq1 = Number(placed.order.orderNumber.slice(-3));
    const seq2 = Number(placed2.order.orderNumber.slice(-3));
    assert.equal(seq2, seq1 + 1);

    // 4. Admin Order Detail: Collect Partial Payment, add notes & timeline comment, then Restock
    const partialAmount = Math.min(500, Math.max(100, placed.order.totalPayableBdt - 100));
    const patchPartial = await fetch(`${baseUrl}/api/v1/admin/orders/${placed.order.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        paidAmountBdt: partialAmount,
        paymentMethod: 'BKASH',
        adminNotes: 'Customer sent advance via bKash',
        billingAddress: 'Corporate Office, Gulshan 2',
      }),
    });
    assert.equal(patchPartial.status, 200);
    const partialData = (await patchPartial.json()) as {
      order: { paymentStatus: string; paidAmountBdt: number; adminNotes: string; billingAddress: string };
    };
    assert.equal(partialData.order.paymentStatus, 'PARTIAL_PAID');
    assert.equal(partialData.order.paidAmountBdt, partialAmount);
    assert.equal(partialData.order.adminNotes, 'Customer sent advance via bKash');
    assert.equal(partialData.order.billingAddress, 'Corporate Office, Gulshan 2');

    // Post timeline comment
    const commentRes = await fetch(
      `${baseUrl}/api/v1/admin/orders/${placed.order.id}/timeline`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ note: 'Called customer to confirm delivery slot' }),
      }
    );
    assert.equal(commentRes.status, 201);

    // Restock order -> cancels and releases 2 reserved units back to available stock
    const reservedBeforeRestock = store
      .snapshot()
      .products.find((p) => p.id === physProd.id)!
      .variants.find((v) => v.id === physVar.id)!.reservedStock;
    assert.equal(reservedBeforeRestock, initialReserved + 3);

    const restockRes = await fetch(`${baseUrl}/api/v1/admin/orders/${placed.order.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ restock: true }),
    });
    assert.equal(restockRes.status, 200);
    const reservedAfterRestock = store
      .snapshot()
      .products.find((p) => p.id === physProd.id)!
      .variants.find((v) => v.id === physVar.id)!.reservedStock;
    assert.equal(reservedAfterRestock, initialReserved + 1);

    // 5. Customer Dashboard Activation & Authentication (OTP required to claim existing phone record — CRIT-02)
    const noOtpReg = await fetch(`${baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01911223344',
        password: 'MySecurePassword2026',
      }),
    });
    assert.equal(noOtpReg.status, 403);

    const otpReq = await fetch(`${baseUrl}/api/v1/auth/customer-otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01911223344' }),
    });
    assert.equal(otpReq.status, 200);
    const { devOtpCode } = (await otpReq.json()) as { devOtpCode?: string };
    assert.ok(devOtpCode);

    const regRes = await fetch(`${baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01911223344',
        password: 'MySecurePassword2026',
        otpCode: devOtpCode,
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = (await regRes.json()) as {
      token: string;
      customer: { customerCode: string; name: string };
    };
    assert.equal(regData.customer.customerCode, '01911223344');
    assert.equal(regData.customer.name, 'Farhana Akter');

    // Re-registering same phone with already-active password must return 409
    const dupReg = await fetch(`${baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01911223344',
        password: 'AnotherPassword2026',
      }),
    });
    assert.equal(dupReg.status, 409);

    // Customer login with Mobile + Password
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/customer-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01911223344',
        password: 'MySecurePassword2026',
      }),
    });
    assert.equal(loginRes.status, 200);
    const { token: custToken } = (await loginRes.json()) as { token: string };

    // Customer dashboard returns strictly their own order + invoice
    const meRes = await fetch(`${baseUrl}/api/v1/customer/me`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(meRes.status, 200);
    const me = (await meRes.json()) as {
      customer: { customerCode: string };
      orders: Array<{ orderNumber: string; invoice: { invoiceNumber: string } }>;
    };
    assert.equal(me.customer.customerCode, '01911223344');
    assert.equal(me.orders.length, 1);
    assert.equal(me.orders[0].orderNumber, placed.order.orderNumber);
    assert.ok(me.orders[0].invoice.invoiceNumber.startsWith('INV-'));

    // Cross-customer isolation: Farhana cannot submit a return on Tanvir's order
    const crossRet = await fetch(
      `${baseUrl}/api/v1/customer/orders/${encodeURIComponent(placed2.order.orderNumber)}/return`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${custToken}`,
        },
        body: JSON.stringify({ reason: 'Unauthorized attempt' }),
      }
    );
    assert.equal(crossRet.status, 404);

    // Customer profile update & password change
    const profRes = await fetch(`${baseUrl}/api/v1/customer/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${custToken}`,
      },
      body: JSON.stringify({
        name: 'Farhana Akter Chowdhury',
        division: 'Dhaka Metro',
        address: 'House 20, Road 9, Uttara Sector 7',
      }),
    });
    assert.equal(profRes.status, 200);

    const passRes = await fetch(`${baseUrl}/api/v1/customer/password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${custToken}`,
      },
      body: JSON.stringify({
        currentPassword: 'MySecurePassword2026',
        newPassword: 'UpdatedPassword2026!',
      }),
    });
    assert.equal(passRes.status, 200);

    // Old password rejected, new password succeeds
    const oldLogin = await fetch(`${baseUrl}/api/v1/auth/customer-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01911223344', password: 'MySecurePassword2026' }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${baseUrl}/api/v1/auth/customer-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01911223344', password: 'UpdatedPassword2026!' }),
    });
    assert.equal(newLogin.status, 200);
  } finally {
    await cleanup();
  }
});

test('GET /api/v1/checkout/customer-lookup requires authenticated customer session and returns only own profile (CRIT-03)', async () => {
  const { baseUrl, store, cleanup } = await startIsolatedServer();
  try {
    // 1. Unauthenticated PII lookup must fail closed with 401
    const unauthRes = await fetch(`${baseUrl}/api/v1/checkout/customer-lookup?phone=01715889900`);
    assert.equal(unauthRes.status, 401);
    assert.equal(unauthRes.headers.get('cache-control'), 'no-store');

    // 2. Register a fresh customer account and authenticate
    const regRes = await fetch(`${baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01622334455',
        password: 'NusratSecurePassword2026!',
        name: 'Nusrat Jahan',
        email: 'nusrat@example.com',
        division: 'Chattogram',
      }),
    });
    assert.equal(regRes.status, 201);
    const { token: custToken } = (await regRes.json()) as { token: string };

    // 3. Authenticated customer cannot query someone else's phone (returns found: false)
    const otherRes = await fetch(`${baseUrl}/api/v1/checkout/customer-lookup?phone=01715889900`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(otherRes.status, 200);
    const otherBody = (await otherRes.json()) as { found: boolean; profile?: unknown };
    assert.equal(otherBody.found, false);
    assert.equal(otherBody.profile, undefined);

    // 4. New order persists structured bdAddress and returns it on own authenticated lookup
    const snap = store.snapshot();
    const product = snap.products.find((p) => p.variants[0]?.fulfillmentMode !== 'digital')!;
    const variant = product.variants[0];
    const customBdAddress = {
      divisionId: '2',
      divisionName: 'Chattogram',
      divisionNameBn: 'চট্টগ্রাম',
      districtId: '15',
      districtName: 'Chattogram',
      districtNameBn: 'চট্টগ্রাম',
      upazilaId: 'cc-ccc',
      upazilaName: 'Chattogram City Corporation',
      upazilaNameBn: 'চট্টগ্রাম সিটি কর্পোরেশন',
      upazilaKind: 'city_corp' as const,
      unionId: 'th-panchlaish',
      unionName: 'Panchlaish',
      unionNameBn: 'পাঁচলাইশ',
      postOffice: 'Panchlaish - 4203',
      village: 'Nasirabad Housing',
      houseName: 'House 7, Road 3',
      landmark: 'Opposite GEC Circle',
    };

    const orderRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${custToken}`,
      },
      body: JSON.stringify({
        items: [{ productId: product.id, variantId: variant.id, quantity: 1 }],
        customerName: 'Nusrat Jahan',
        phone: '01622334455',
        email: 'nusrat@example.com',
        division: 'Chattogram',
        address: 'House 7, Road 3, Nasirabad Housing, Panchlaish, Chattogram',
        bdAddress: customBdAddress,
        paymentMethod: 'COD',
        idempotencyKey: 'autofill-persist-test-1',
      }),
    });
    assert.equal(orderRes.status, 201);

    const lookupSaved = await fetch(`${baseUrl}/api/v1/checkout/customer-lookup?phone=01622334455`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(lookupSaved.status, 200);
    const savedBody = (await lookupSaved.json()) as {
      found: boolean;
      profile: Record<string, unknown> & {
        firstName: string;
        lastName: string;
        email: string;
        bdAddress?: typeof customBdAddress;
      };
    };
    assert.equal(savedBody.found, true);
    assert.equal(savedBody.profile.firstName, 'Nusrat');
    assert.equal(savedBody.profile.lastName, 'Jahan');
    assert.equal(savedBody.profile.email, 'nusrat@example.com');
    assert.equal(savedBody.profile.bdAddress?.houseName, 'House 7, Road 3');
    assert.equal(savedBody.profile.bdAddress?.postOffice, 'Panchlaish - 4203');
    assert.equal('passwordHash' in savedBody.profile, false);
    assert.equal('hasPassword' in savedBody.profile, false);
  } finally {
    await cleanup();
  }
});

test('Admin product create & update persist pageLayout=landing and sanitize landingConfig', async () => {
  const { baseUrl, cleanup } = await startIsolatedServer();
  try {
    const claimRes = await fetch(`${baseUrl}/api/v1/auth/admin-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'LandingAdmin2026!' }),
    });
    assert.equal(claimRes.status, 201);
    const { token: adminToken } = (await claimRes.json()) as { token: string };

    // Create product with Sales Landing Page layout + unsafe URL mixed in
    const createRes = await fetch(`${baseUrl}/api/v1/admin/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        productType: 'physical',
        titleEn: 'UV Insect Killer Pro 40W',
        titleBn: 'UV মশা ও পোকামাকড় নিধন মেশিন ৪০ ওয়াট',
        categorySlug: 'electronics-care',
        priceBdt: 1850,
        stock: 20,
        pageLayout: 'landing',
        landingConfig: {
          headlineBn: 'মশার যন্ত্রণা থেকে স্থায়ী মুক্তি',
          videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
          galleryImages: ['https://cdn.example.com/uv-1.jpg', 'javascript:alert(1)'],
          whatsappNumber: '01970447979',
        },
      }),
    });
    assert.equal(createRes.status, 201);
    const createdBody = (await createRes.json()) as {
      product: {
        id: string;
        pageLayout?: string;
        landingConfig?: {
          headlineBn?: string;
          videoUrl?: string;
          galleryImages?: string[];
          whatsappNumber?: string;
        };
      };
    };
    assert.equal(createdBody.product.pageLayout, 'landing');
    assert.equal(createdBody.product.landingConfig?.headlineBn, 'মশার যন্ত্রণা থেকে স্থায়ী মুক্তি');
    assert.deepEqual(createdBody.product.landingConfig?.galleryImages, [
      'https://cdn.example.com/uv-1.jpg',
    ]);

    // Update product back to standard layout and verify persistence
    const updateRes = await fetch(`${baseUrl}/api/v1/admin/products/${createdBody.product.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        pageLayout: 'standard',
        landingConfig: null,
      }),
    });
    assert.equal(updateRes.status, 200);
    const updatedBody = (await updateRes.json()) as {
      product: { pageLayout?: string; landingConfig?: unknown };
    };
    assert.equal(updatedBody.product.pageLayout, 'standard');
    assert.equal(updatedBody.product.landingConfig, undefined);
  } finally {
    await cleanup();
  }
});

test('Audit log severity routing keeps dev auth failures at info while preserving production warn severity', () => {
  assert.equal(resolveAuditLogLevel('SUCCESS', 'development'), 'info');
  assert.equal(resolveAuditLogLevel('SUCCESS', 'production'), 'info');
  assert.equal(resolveAuditLogLevel('FAILURE', 'development'), 'info');
  assert.equal(resolveAuditLogLevel('DENIED', 'development'), 'info');
  assert.equal(resolveAuditLogLevel('FAILURE', 'production'), 'warn');
  assert.equal(resolveAuditLogLevel('DENIED', 'production'), 'warn');
});

test('resolveConfiguredEnvAdminPasscode ignores unset sentinel placeholders while preserving real secrets', () => {
  assert.equal(resolveConfiguredEnvAdminPasscode(undefined), null);
  assert.equal(resolveConfiguredEnvAdminPasscode(''), null);
  assert.equal(resolveConfiguredEnvAdminPasscode('0'), null);
  assert.equal(resolveConfiguredEnvAdminPasscode('"0"'), null);
  assert.equal(resolveConfiguredEnvAdminPasscode('false'), null);
  assert.equal(resolveConfiguredEnvAdminPasscode('none'), null);
  assert.equal(resolveConfiguredEnvAdminPasscode('placeholder'), null);
  const valid = resolveConfiguredEnvAdminPasscode('"StrongAdminPass#2026"');
  assert.ok(valid);
  assert.equal(valid.unquoted, 'StrongAdminPass#2026');
});

test('Customer failed login returns generic 401 and OTP password reset restores access', async () => {
  const { baseUrl, cleanup } = await startIsolatedServer();
  try {
    // 1. Unregistered customer login attempt returns generic 401 (anti-enumeration)
    const badLogin = await fetch(`${baseUrl}/api/v1/auth/customer-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01711223344',
        password: 'WrongPassword2026',
      }),
    });
    assert.equal(badLogin.status, 401);
    const badBody = (await badLogin.json()) as { error?: string };
    assert.equal(badBody.error, 'Invalid mobile number or password.');

    // 2. Register fresh account cleanly, then complete PASSWORD_RESET OTP flow
    const regRes = await fetch(`${baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01711223344',
        name: 'Arafat Rahman',
        password: 'InitialPassword2026',
      }),
    });
    assert.equal(regRes.status, 201);

    const resetOtpRes = await fetch(`${baseUrl}/api/v1/auth/customer-otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01711223344', purpose: 'PASSWORD_RESET' }),
    });
    assert.equal(resetOtpRes.status, 200);
    const { devOtpCode } = (await resetOtpRes.json()) as { devOtpCode?: string };
    assert.ok(devOtpCode);

    const resetRes = await fetch(`${baseUrl}/api/v1/auth/customer-password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01711223344',
        otpCode: devOtpCode,
        newPassword: 'UpdatedPassword2026!',
      }),
    });
    assert.equal(resetRes.status, 200);

    // 3. Old password fails, new password succeeds
    const oldPwLogin = await fetch(`${baseUrl}/api/v1/auth/customer-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01711223344',
        password: 'InitialPassword2026',
      }),
    });
    assert.equal(oldPwLogin.status, 401);

    const newPwLogin = await fetch(`${baseUrl}/api/v1/auth/customer-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01711223344',
        password: 'UpdatedPassword2026!',
      }),
    });
    assert.equal(newPwLogin.status, 200);
  } finally {
    await cleanup();
  }
});



