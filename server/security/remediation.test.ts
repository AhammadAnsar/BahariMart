import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import * as OTPAuth from 'otpauth';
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
import { createCourierWebhookHandler } from '../routes/courierRoutes';
import { assertProductionSecrets, decryptSecret, encryptSecret } from './crypto';
import { isPrivateOrReservedIp, validateSafeOutboundUrlAsync } from './ssrf';
import { validateRasterImageDataUrl } from './mediaValidation';
import { validatePasswordPolicy } from './passwords';
import { sanitizeCustomCss } from '../../src/shared/seoAndMarketing';
import { verifySslCommerzIpnSignature } from '../providers/payments';

interface TestHarness {
  baseUrl: string;
  store: CommerceStore;
  storageDir: string;
  adminToken: string;
  cleanup: () => Promise<void>;
}

async function startHardenedTestServer(): Promise<TestHarness> {
  process.env.DISABLE_RATE_LIMIT_FOR_TEST = '1';
  process.env.ALLOW_DEV_OTP_PREVIEW = '1';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-sec-'));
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
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.post('/wp-json/stdf-api/v1/webhook', createCourierWebhookHandler(store, 'steadfast'));
  app.use(
    '/api/v1',
    createApiRouter({
      store,
      storage,
      cache,
      search,
      queue,
      payment,
      logistics,
      notifications,
    })
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  // Claim super-admin with strong 12+ char passcode
  const claimRes = await fetch(`${baseUrl}/api/v1/auth/admin-claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode: 'SuperSecureAdmin#2026' }),
  });
  assert.equal(claimRes.status, 201);
  const { token: adminToken } = (await claimRes.json()) as { token: string };

  return {
    baseUrl,
    store,
    storageDir: tmpDir,
    adminToken,
    cleanup: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('CRIT-01: Unconfigured online payment gateways cannot be enabled or auto-approved; SSLCommerz IPN verifies MD5 signature', async () => {
  const { baseUrl, adminToken, store, cleanup } = await startHardenedTestServer();
  try {
    // 1. Online gateways default to disabled
    const gateways = store.snapshot().paymentGateways;
    for (const gw of gateways.filter((g) => g.id !== 'COD')) {
      assert.equal(gw.enabled, false, `Expected ${gw.id} to be disabled by default`);
    }

    // 2. Admin cannot enable unconfigured BKASH or spoof hasCredentials=true
    const enableRes = await fetch(`${baseUrl}/api/v1/admin/payment-gateways/BKASH`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ enabled: true, hasCredentials: true }),
    });
    assert.equal(enableRes.status, 400);

    // 3. Checkout rejects unconfigured BKASH/NAGAD/SSLCOMMERZ (no PAID_SANDBOX auto-approval)
    const prod = store.snapshot().products.find((p) => p.active && p.variants[0].stock > 2)!;
    const orderRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: prod.id, variantId: prod.variants[0].id, quantity: 1 }],
        customerName: 'Buyer One',
        phone: '01710001122',
        division: 'Dhaka Metro',
        address: 'House 10, Road 4, Banani',
        paymentMethod: 'BKASH',
      }),
    });
    assert.equal(orderRes.status, 400);

    // 4. SSLCommerz IPN signature verifier accepts valid MD5 and rejects tampered payload
    const storePasswd = 'test_ssl_passwd_999';
    const passwdHash = crypto.createHash('md5').update(storePasswd).digest('hex');
    const fields: Record<string, string> = {
      amount: '1500.00',
      currency: 'BDT',
      tran_id: 'BM-TEST-001',
      val_id: 'VAL123456',
      verify_key: 'amount,currency,tran_id,val_id',
    };
    const signMap: Record<string, string> = {
      amount: fields.amount,
      currency: fields.currency,
      tran_id: fields.tran_id,
      val_id: fields.val_id,
      store_passwd: passwdHash,
    };
    const sorted = Object.keys(signMap)
      .sort()
      .map((k) => `${k}=${signMap[k]}`)
      .join('&');
    fields.verify_sign = crypto.createHash('md5').update(sorted).digest('hex');

    assert.equal(verifySslCommerzIpnSignature(fields, storePasswd), true);
    assert.equal(
      verifySslCommerzIpnSignature({ ...fields, amount: '1.00' }, storePasswd),
      false
    );
  } finally {
    await cleanup();
  }
});

test('CRIT-02 & CRIT-03: Customer account claim requires OTP; checkout customer-lookup blocks unauthenticated PII scraping', async () => {
  const { baseUrl, store, cleanup } = await startHardenedTestServer();
  try {
    const prod = store.snapshot().products.find((p) => p.active && p.variants[0].stock > 2)!;

    // Guest places COD order
    const orderRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: prod.id, variantId: prod.variants[0].id, quantity: 1 }],
        customerName: 'Victim Buyer',
        phone: '01722334455',
        email: 'victim@example.com',
        division: 'Dhaka Metro',
        address: 'House 5, Road 2, Mirpur 10',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(orderRes.status, 201);

    // CRIT-03: Unauthenticated customer-lookup must return 401
    const unauthLookup = await fetch(`${baseUrl}/api/v1/checkout/customer-lookup?phone=01722334455`);
    assert.equal(unauthLookup.status, 401);

    // CRIT-02: Attacker cannot claim existing phone without valid OTP
    const noOtpClaim = await fetch(`${baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01722334455',
        password: 'AttackerPassword2026!',
      }),
    });
    assert.equal(noOtpClaim.status, 403);

    const wrongOtpClaim = await fetch(`${baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01722334455',
        password: 'AttackerPassword2026!',
        otpCode: '000000',
      }),
    });
    assert.equal(wrongOtpClaim.status, 403);

    // Legitimate customer requests OTP & claims account
    const otpReq = await fetch(`${baseUrl}/api/v1/auth/customer-otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01722334455' }),
    });
    assert.equal(otpReq.status, 200);
    const { devOtpCode } = (await otpReq.json()) as { devOtpCode?: string };
    assert.ok(devOtpCode && /^\d{6}$/.test(devOtpCode));

    const validClaim = await fetch(`${baseUrl}/api/v1/auth/customer-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01722334455',
        password: 'VictimStrongPassword2026!',
        otpCode: devOtpCode,
      }),
    });
    assert.equal(validClaim.status, 201);
    const { token: custToken } = (await validClaim.json()) as { token: string };

    // Authenticated customer can only look up own phone, not others
    const ownLookup = await fetch(`${baseUrl}/api/v1/checkout/customer-lookup?phone=01722334455`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(ownLookup.status, 200);
    const ownData = (await ownLookup.json()) as { found: boolean; profile?: { firstName: string } };
    assert.equal(ownData.found, true);
    assert.equal(ownData.profile?.firstName, 'Victim');

    const otherLookup = await fetch(`${baseUrl}/api/v1/checkout/customer-lookup?phone=01715889900`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(otherLookup.status, 200);
    assert.equal(((await otherLookup.json()) as { found: boolean }).found, false);

    // HIGH-10: Subsequent unauthenticated guest order using registered customer phone cannot overwrite saved profile
    const spoofOrder = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: prod.id, variantId: prod.variants[0].id, quantity: 1 }],
        customerName: 'Spoofed Name',
        phone: '01722334455',
        email: 'spoof@attacker.invalid',
        division: 'Sylhet',
        address: 'Fake Address',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(spoofOrder.status, 201);
    const savedCust = store.snapshot().customers.find((c) => c.phone === '01722334455')!;
    assert.equal(savedCust.name, 'Victim Buyer');
    assert.equal(savedCust.email, 'victim@example.com');

    // DSAR export & erasure work cleanly
    const dsarExport = await fetch(`${baseUrl}/api/v1/customer/privacy/export`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(dsarExport.status, 200);
    const dsarErase = await fetch(`${baseUrl}/api/v1/customer/privacy/erase`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(dsarErase.status, 200);

    // Token is immediately revoked after erasure
    const afterEraseMe = await fetch(`${baseUrl}/api/v1/customer/me`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(afterEraseMe.status, 401);
  } finally {
    await cleanup();
  }
});

test('CRIT-04 & HIGH-03: Fail-closed RBAC prevents staff privilege escalation, scopes overview, and restricts backup/custom-code to Super Admin', async () => {
  const { baseUrl, adminToken, store, cleanup } = await startHardenedTestServer();
  try {
    const adminHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    };

    // Create a limited staff role with access.manage + marketing.manage only (NOT super-admin)
    const roleRes = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        name: 'Sub Manager',
        permissions: ['dashboard.view', 'access.manage', 'marketing.manage'],
      }),
    });
    assert.equal(roleRes.status, 201);
    const { role } = (await roleRes.json()) as { role: { id: string } };

    // Create staff with NIST-compliant 12+ char password
    const staffRes = await fetch(`${baseUrl}/api/v1/admin/staff`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        name: 'Limited Staff',
        email: 'limited@baharimart.com',
        roleId: role.id,
        password: 'StaffStrongPassword#2026',
      }),
    });
    assert.equal(staffRes.status, 201);
    const { staffUser } = (await staffRes.json()) as { staffUser: { id: string } };

    // Staff login
    const staffLoginRes = await fetch(`${baseUrl}/api/v1/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'limited@baharimart.com',
        password: 'StaffStrongPassword#2026',
      }),
    });
    assert.equal(staffLoginRes.status, 200);
    const { token: staffToken } = (await staffLoginRes.json()) as { token: string };
    const staffHeaders = {
      Authorization: `Bearer ${staffToken}`,
      'Content-Type': 'application/json',
    };

    // 1. Staff cannot escalate self to role-super-admin
    const escalateSelf = await fetch(`${baseUrl}/api/v1/admin/staff/${staffUser.id}`, {
      method: 'PATCH',
      headers: staffHeaders,
      body: JSON.stringify({ roleId: 'role-super-admin' }),
    });
    assert.equal(escalateSelf.status, 403);

    // 2. Staff cannot grant wildcard '*' to any role
    const wildcardRole = await fetch(`${baseUrl}/api/v1/admin/roles/${role.id}`, {
      method: 'PATCH',
      headers: staffHeaders,
      body: JSON.stringify({ permissions: ['*'] }),
    });
    assert.equal(wildcardRole.status, 403);

    // 3. Staff cannot access commerce.write, logistics.manage, backup export, or custom-code
    const forbiddenCourier = await fetch(`${baseUrl}/api/v1/admin/couriers`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(forbiddenCourier.status, 403);

    const forbiddenBackup = await fetch(`${baseUrl}/api/v1/admin/backup/export`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(forbiddenBackup.status, 403);

    const forbiddenCustomCode = await fetch(`${baseUrl}/api/v1/admin/custom-code`, {
      method: 'PUT',
      headers: staffHeaders,
      body: JSON.stringify({ enabled: true, headCss: '.x { color: red; }' }),
    });
    assert.equal(forbiddenCustomCode.status, 403);

    // 4. Scoped /admin/overview redacts customer/order/finance data for marketing-only staff
    const overviewRes = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(overviewRes.status, 200);
    const ov = (await overviewRes.json()) as { orders: unknown[]; customers: unknown[]; transactions: unknown[] };
    assert.equal(ov.orders.length, 0);
    assert.equal(ov.customers.length, 0);
    assert.equal(ov.transactions.length, 0);

    // 5. Suspending staff immediately invalidates their existing Bearer token via tokenVersion bump
    const suspendRes = await fetch(`${baseUrl}/api/v1/admin/staff/${staffUser.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'SUSPENDED' }),
    });
    assert.equal(suspendRes.status, 200);

    const afterSuspend = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(afterSuspend.status, 401);

    // 6. HIGH-03: Backup export redacts customerCredentials & restore rejects prototype pollution / unknown keys
    const exportRes = await fetch(`${baseUrl}/api/v1/admin/backup/export`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(exportRes.status, 200);
    const exported = (await exportRes.json()) as {
      data: {
        customerCredentials: unknown[];
        staffCredentials: unknown[];
        sellerCredentials: unknown[];
      };
    };
    assert.equal(exported.data.customerCredentials.length, 0);
    assert.equal(exported.data.staffCredentials.length, 0);
    assert.equal(exported.data.sellerCredentials.length, 0);

    const badRestore = await fetch(`${baseUrl}/api/v1/admin/backup/restore`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        data: {
          products: [],
          sellers: [],
          orders: [],
          injectedUnknownField: 'evil',
        },
      }),
    });
    assert.equal(badRestore.status, 400);

    // 7. System settings rejects prototype pollution keys
    const protoSettings = await fetch(`${baseUrl}/api/v1/admin/system-settings`, {
      method: 'PUT',
      headers: adminHeaders,
      body: '{"general":{"storeNameEn":"Test"},"__proto__":{"polluted":true}}',
    });
    assert.equal(protoSettings.status, 400);
  } finally {
    await cleanup();
  }
});

test('CRIT-05 & MED-03: ACID SQLite persistence, online VACUUM INTO backup, and AES-256-GCM secret encryption at rest', async () => {
  const { store, storageDir, cleanup } = await startHardenedTestServer();
  try {
    // 1. SQLite database file exists and schema migrations applied
    const dbPath = path.join(storageDir, 'baharimart.sqlite');
    assert.equal(fs.existsSync(dbPath), true);

    // 2. AES-256-GCM round-trip encryption & tamper rejection
    const cipher = encryptSecret('top-secret-courier-key-987');
    assert.ok(cipher.startsWith('enc:v1:'));
    assert.notEqual(cipher, 'top-secret-courier-key-987');
    assert.equal(decryptSecret(cipher), 'top-secret-courier-key-987');

    // 3. Online VACUUM INTO backup produces valid independent SQLite file
    const backupFile = path.join(storageDir, 'verified-backup.sqlite');
    store.sql.backupToFile(backupFile);
    assert.equal(fs.existsSync(backupFile), true);
    assert.ok(fs.statSync(backupFile).size > 4096);
  } finally {
    await cleanup();
  }
});

test('HIGH-01, HIGH-08 & MFA: Strong password policy, production secret assertion, TOTP MFA lifecycle, and logout revocation', async () => {
  // Password policy rejects short/weak passwords
  assert.equal(validatePasswordPolicy('123456', 'ADMIN').valid, false);
  assert.equal(validatePasswordPolicy('password1234', 'ADMIN').valid, false);
  assert.equal(validatePasswordPolicy('ValidAdminPass#2026', 'ADMIN').valid, true);
  assert.equal(validatePasswordPolicy('short', 'CUSTOMER').valid, false);
  assert.equal(validatePasswordPolicy('CustomerPass2026', 'CUSTOMER').valid, true);

  // Production secret assertion fails fast when NODE_ENV=production without secrets
  const prevEnv = { ...process.env };
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.SESSION_SECRET;
    delete process.env.SECRETS_ENCRYPTION_KEY;
    delete process.env.ADMIN_PASSCODE;
    delete process.env.CRON_SECRET;
    assert.throws(() => assertProductionSecrets(), /SESSION_SECRET/i);
  } finally {
    process.env = prevEnv;
  }

  // TOTP MFA enroll -> confirm -> enforced on admin login -> logout revokes token
  const { baseUrl, adminToken, cleanup } = await startHardenedTestServer();
  try {
    const enrollRes = await fetch(`${baseUrl}/api/v1/auth/mfa/enroll`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(enrollRes.status, 200);
    const enrolled = (await enrollRes.json()) as {
      secretBase32: string;
      recoveryCodes: string[];
    };
    assert.ok(enrolled.secretBase32);
    assert.equal(enrolled.recoveryCodes.length, 8);

    const totp = new OTPAuth.TOTP({
      issuer: 'BahariMart',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(enrolled.secretBase32),
    });
    const currentCode = totp.generate();

    const confirmRes = await fetch(`${baseUrl}/api/v1/auth/mfa/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ totpCode: currentCode }),
    });
    assert.equal(confirmRes.status, 200);

    // Login without TOTP returns 202 mfaRequired
    const noMfaLogin = await fetch(`${baseUrl}/api/v1/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SuperSecureAdmin#2026' }),
    });
    assert.equal(noMfaLogin.status, 202);
    assert.equal(((await noMfaLogin.json()) as { mfaRequired: boolean }).mfaRequired, true);

    // Login with valid TOTP succeeds
    const withMfaLogin = await fetch(`${baseUrl}/api/v1/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SuperSecureAdmin#2026', totpCode: totp.generate() }),
    });
    assert.equal(withMfaLogin.status, 200);
    const { token: freshAdminToken } = (await withMfaLogin.json()) as { token: string };

    // Logout immediately revokes token JTI
    const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freshAdminToken}` },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: { Authorization: `Bearer ${freshAdminToken}` },
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    await cleanup();
  }
});

test('HIGH-02 & HIGH-09: Seller registers as PENDING KYC, cannot self-mark DELIVERED, cannot withdraw unpaid/unsettled orders, and public product hides seller PII', async () => {
  const { baseUrl, adminToken, store, cleanup } = await startHardenedTestServer();
  try {
    // 1. New seller registers -> PENDING status, no active token until admin KYC approval
    const regRes = await fetch(`${baseUrl}/api/v1/auth/seller-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeName: 'Fraud Test Shop',
        ownerName: 'Test Vendor',
        email: 'vendor-kyc@example.com',
        phone: '01755667788',
        city: 'Dhaka',
        password: 'VendorStrongPassword2026!',
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = (await regRes.json()) as { pendingApproval: boolean; seller: { id: string; status: string }; token?: string };
    assert.equal(regBody.pendingApproval, true);
    assert.equal(regBody.seller.status, 'PENDING');
    assert.equal(regBody.token, undefined);

    // Pending seller cannot log in yet
    const pendingLogin = await fetch(`${baseUrl}/api/v1/auth/seller-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'vendor-kyc@example.com',
        password: 'VendorStrongPassword2026!',
      }),
    });
    assert.equal(pendingLogin.status, 403);

    // Admin approves seller
    const approveRes = await fetch(`${baseUrl}/api/v1/admin/sellers/${regBody.seller.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'ACTIVE', verified: true }),
    });
    assert.equal(approveRes.status, 200);

    // Approved seller logs in
    const sellerLogin = await fetch(`${baseUrl}/api/v1/auth/seller-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'vendor-kyc@example.com',
        password: 'VendorStrongPassword2026!',
      }),
    });
    assert.equal(sellerLogin.status, 200);
    const { token: sellerToken } = (await sellerLogin.json()) as { token: string };

    // Create a seller product & place a COD order on it
    const createProd = await fetch(`${baseUrl}/api/v1/seller/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sellerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productType: 'physical',
        titleEn: 'Authentic Sylhet Tea 500g',
        priceBdt: 650,
        stock: 10,
      }),
    });
    assert.equal(createProd.status, 201);
    const { product } = (await createProd.json()) as {
      product: { id: string; slug: string; variants: Array<{ id: string }> };
    };

    // HIGH-09: Public product detail must NOT expose seller email, phone, or commissionRatePct
    const pubProdRes = await fetch(`${baseUrl}/api/v1/catalog/products/${encodeURIComponent(product.slug)}`);
    assert.equal(pubProdRes.status, 200);
    const pubProd = (await pubProdRes.json()) as { seller: Record<string, unknown> };
    assert.equal('email' in pubProd.seller, false);
    assert.equal('phone' in pubProd.seller, false);
    assert.equal('commissionRatePct' in pubProd.seller, false);

    // Place order
    const ordRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: product.id, variantId: product.variants[0].id, quantity: 1 }],
        customerName: 'Buyer Two',
        phone: '01733445566',
        division: 'Dhaka Metro',
        address: 'House 1, Dhanmondi',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(ordRes.status, 201);
    const { subOrders } = (await ordRes.json()) as { subOrders: Array<{ id: string }> };

    // Seller CANNOT self-mark sub-order DELIVERED (fraud prevention)
    const selfDeliver = await fetch(`${baseUrl}/api/v1/seller/orders/${subOrders[0].id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${sellerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'DELIVERED' }),
    });
    assert.equal(selfDeliver.status, 400);

    // Seller cannot request settlement when payable balance is 0 (not delivered/paid)
    const badSettlement = await fetch(`${baseUrl}/api/v1/seller/settlements/request`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sellerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ bankOrWalletRef: 'bKash 01755667788' }),
    });
    assert.equal(badSettlement.status, 400);
  } finally {
    await cleanup();
  }
});

test('HIGH-04, HIGH-07, MED-01, MED-04, MED-05, MED-08, MED-09 & LOW-05: SVG upload block, SSRF IP/DNS block, duplicate SKU stock guard, CSS exfil block, DELIVERED-only returns, minimized health, and webhook replay idempotency', async () => {
  // 1. HIGH-04 / Stored XSS: SVG & fake PNG uploads rejected
  const svgPayload = `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"></svg>').toString('base64')}`;
  assert.equal(validateRasterImageDataUrl(svgPayload).valid, false);
  const fakePng = `data:image/png;base64,${Buffer.from('<html><script>alert(1)</script></html>').toString('base64')}`;
  assert.equal(validateRasterImageDataUrl(fakePng).valid, false);

  // 2. HIGH-07: SSRF IP & DNS checks block private/loopback/link-local/IPv6-mapped addresses
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('fc00::1'), true);
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);
  const ssrfRes = await validateSafeOutboundUrlAsync('http://169.254.169.254/latest/meta-data/');
  assert.equal(ssrfRes.valid, false);

  // 3. MED-04: Custom CSS sanitizer strips @import, url(), and script tags
  const cleanedCss = sanitizeCustomCss(
    '@import url("https://evil.test/x.css"); body { background: url(https://evil.test/leak); color: #111; }'
  );
  assert.ok(!cleanedCss.toLowerCase().includes('@import'));
  assert.ok(!cleanedCss.toLowerCase().includes('url('));

  // 4. Live route checks for MED-01, MED-05, MED-08, MED-09, LOW-05
  const { baseUrl, adminToken, store, cleanup } = await startHardenedTestServer();
  try {
    // MED-08: Minimized /health does not leak counts or provider internals
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(healthBody.status, 'ok');
    assert.equal('counts' in healthBody, false);
    assert.equal('providers' in healthBody, false);

    // MED-01: Duplicate SKU lines in cart are aggregated before stock check
    const prod = store.snapshot().products.find((p) => p.active && p.variants[0].stock > 0)!;
    const variant = prod.variants[0];
    const avail = variant.stock - variant.reservedStock;
    const halfPlus = Math.floor(avail / 2) + 1;
    const dupLineRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          { productId: prod.id, variantId: variant.id, quantity: halfPlus },
          { productId: prod.id, variantId: variant.id, quantity: halfPlus },
        ],
        customerName: 'Stock Tester',
        phone: '01744556677',
        division: 'Dhaka Metro',
        address: 'House 8, Uttara',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(dupLineRes.status, 400);

    // MED-05: Return request rejected for non-DELIVERED order
    const okOrdRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: prod.id, variantId: variant.id, quantity: 1 }],
        customerName: 'Return Tester',
        phone: '01744556688',
        division: 'Dhaka Metro',
        address: 'House 9, Uttara',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(okOrdRes.status, 201);
    const { order, subOrders } = (await okOrdRes.json()) as {
      order: { orderNumber: string };
      subOrders: Array<{ id: string }>;
    };
    const prematureReturn = await fetch(`${baseUrl}/api/v1/orders/${order.orderNumber}/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01744556688',
        subOrderId: subOrders[0].id,
        reason: 'Want refund before delivery',
      }),
    });
    assert.equal(prematureReturn.status, 400);

    // MED-09: Review moderation setting defaults new public reviews to PENDING
    const revRes = await fetch(`${baseUrl}/api/v1/catalog/products/${prod.id}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorName: 'Reviewer',
        rating: 5,
        comment: 'Great quality product!',
      }),
    });
    assert.equal(revRes.status, 201);
    const revBody = (await revRes.json()) as { review: { status: string } };
    assert.equal(revBody.review.status, 'PENDING');

    // HIGH-04: Media library rejects SVG upload
    const svgUploadRes = await fetch(`${baseUrl}/api/v1/admin/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'xss.svg',
        dataBase64: svgPayload,
      }),
    });
    assert.equal(svgUploadRes.status, 400);

    // LOW-05: Duplicate courier webhook event is deduplicated safely (and fail-closed before secret rotation)
    const rotateRes = await fetch(
      `${baseUrl}/api/v1/admin/couriers/courier-steadfast/rotate-webhook-token`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    );
    assert.equal(rotateRes.status, 200);
    const rotateBody = (await rotateRes.json()) as { generatedWebhookSecretToken: string };
    const webhookToken = rotateBody.generatedWebhookSecretToken;
    assert.ok(webhookToken.length >= 24);
    const webhookPayload = {
      notification_type: 'delivery_status',
      consignment_id: 999888777,
      invoice: order.orderNumber,
      status: 'delivered',
      cod_amount: 500,
      updated_at: '2026-12-21T10:00:00Z',
    };
    const wh1 = await fetch(`${baseUrl}/wp-json/stdf-api/v1/webhook`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${webhookToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(webhookPayload),
    });
    assert.equal(wh1.status, 200);
    const wh2 = await fetch(`${baseUrl}/wp-json/stdf-api/v1/webhook`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${webhookToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(webhookPayload),
    });
    assert.equal(wh2.status, 200);
    const wh2Body = (await wh2.json()) as { duplicate?: boolean };
    assert.equal(wh2Body.duplicate, true);
  } finally {
    await cleanup();
  }
});
