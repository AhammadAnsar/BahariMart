import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { decryptSecret } from '../security/crypto';
import { setDnsLookupForTesting } from '../security/ssrf';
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
import { signSessionToken } from '../auth/security';
import {
  generateLlmsTxt,
  generateRobotsTxt,
  generateSitemapXml,
  resolveRedirectRule,
} from '../../src/shared/seoAndMarketing';
import { TOPICS } from '../../src/shared/router';

async function startUnifiedTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-unified-test-'));
  const storage = new LocalDiskStorageProvider(tmpDir);
  const store = new CommerceStore(storage);
  const cache = new MemoryLruCacheProvider(150);
  const search = new BilingualCatalogSearchProvider();
  const payment = new BdPaymentGatewayProvider();
  const logistics = new BdCourierLogisticsProvider();
  const queue = new PersistentJobQueueProvider(
    () => store.snapshot().jobs,
    (nextJobs) => {
      store.mutate((draft) => {
        draft.jobs = nextJobs;
      });
    }
  );
  const notifications = new OutboxNotificationProvider(queue);

  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/sitemap.xml', (req, res) => {
    const db = store.snapshot();
    const baseUrl = db.seoConfig.canonicalBaseUrl || `${req.protocol}://${req.get('host')}`;
    const topicSlugs = db.topics.length > 0 ? db.topics.map((t) => t.slug) : TOPICS.map((t) => t.slug);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(generateSitemapXml(baseUrl, db.products, db.posts, db.pages, topicSlugs));
  });

  app.get('/robots.txt', (req, res) => {
    const db = store.snapshot();
    const baseUrl = db.seoConfig.canonicalBaseUrl || `${req.protocol}://${req.get('host')}`;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(generateRobotsTxt(baseUrl, db.seoConfig));
  });

  app.get('/llms.txt', (req, res) => {
    const db = store.snapshot();
    const baseUrl = db.seoConfig.canonicalBaseUrl || `${req.protocol}://${req.get('host')}`;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(generateLlmsTxt(baseUrl, db.products, db.posts, db.pages, db.seoConfig));
  });

  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) {
      next();
      return;
    }
    const db = store.snapshot();
    const match = resolveRedirectRule(req.path, db.redirections);
    if (match) {
      store.mutate((draft) => {
        const target = draft.redirections.find((r) => r.id === match.id);
        if (target) target.hits += 1;
      });
      res.redirect(match.statusCode, match.targetPath);
      return;
    }
    next();
  });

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
  const adminToken = signSessionToken({
    role: 'ADMIN',
    staffName: 'Super Admin',
    roleId: 'role-super-admin',
    permissions: ['*'],
    email: 'admin@baharimart.com',
  });

  return {
    baseUrl,
    adminToken,
    store,
    cleanup: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('Finance & Shipping Zones dynamically drive checkout quotes, public studio gateways, transactions & licenses', async () => {
  const { baseUrl, adminToken, store, cleanup } = await startUnifiedTestServer();
  const headers = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  try {
    // 1. Add custom shipping zone for Sylhet Express & 5% VAT rule on physical items
    const zoneRes = await fetch(`${baseUrl}/api/v1/admin/shipping-zones`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Sylhet Express Zone',
        regions: ['Sylhet'],
        baseFeeBdt: 95,
        freeOverBdt: 5000,
        estimatedDays: '2 days',
        codAllowed: true,
        active: true,
      }),
    });
    assert.equal(zoneRes.status, 201);

    const taxRes = await fetch(`${baseUrl}/api/v1/admin/tax-rules`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'BD Standard VAT 5%',
        ratePct: 5,
        appliesTo: 'physical',
        division: 'Sylhet',
        taxInclusive: false,
        enabled: true,
      }),
    });
    assert.equal(taxRes.status, 201);

    // 2. Disable COD temporarily and verify /public/studio omits COD
    const gwDisable = await fetch(`${baseUrl}/api/v1/admin/payment-gateways/COD`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(gwDisable.status, 200);

    const studioPubRes = await fetch(`${baseUrl}/api/v1/public/studio`);
    assert.equal(studioPubRes.status, 200);
    const studioPub = (await studioPubRes.json()) as {
      paymentGateways: Array<{ id: string }>;
      shippingZones: Array<{ name: string }>;
    };
    assert.ok(!studioPub.paymentGateways.some((g) => g.id === 'COD'));
    assert.ok(studioPub.shippingZones.some((z) => z.name === 'Sylhet Express Zone'));

    // Re-enable COD for checkout test
    await fetch(`${baseUrl}/api/v1/admin/payment-gateways/COD`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ enabled: true }),
    });

    // 3. Checkout quote on physical item in Sylhet picks up 95 BDT fee and > 0 tax
    const db = store.snapshot();
    const physicalProd = db.products.find((p) => p.productType === 'physical' && p.variants[0]?.stock > 2);
    assert.ok(physicalProd);
    const quoteRes = await fetch(`${baseUrl}/api/v1/checkout/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: physicalProd.id, variantId: physicalProd.variants[0].id, quantity: 1 }],
        division: 'Sylhet',
      }),
    });
    assert.equal(quoteRes.status, 200);
    const quote = (await quoteRes.json()) as {
      deliveryFeeBdt: number;
      shippingZoneName: string;
      taxAmountBdt: number;
    };
    assert.equal(quote.deliveryFeeBdt, 95);
    assert.equal(quote.shippingZoneName, 'Sylhet Express Zone');
    assert.ok(quote.taxAmountBdt > 0);

    // 4. Create a digital product & verify unconfigured online gateway (BKASH) is blocked (CRIT-01), while COD on physical works
    const createDigRes = await fetch(`${baseUrl}/api/v1/admin/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        productType: 'digital',
        titleEn: 'Bangladesh Tax Filing Templates Pack',
        titleBn: 'ট্যাক্স ফাইলিং টেমপ্লেট প্যাক',
        categorySlug: 'documents-forms',
        priceBdt: 450,
        stock: 99,
        fileFormat: 'ZIP',
        downloadFileName: 'bd-tax-pack.zip',
      }),
    });
    assert.equal(createDigRes.status, 201);
    const { product: digitalProd } = (await createDigRes.json()) as {
      product: { id: string; variants: Array<{ id: string }> };
    };

    const unconfiguredBkashRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: digitalProd.id, variantId: digitalProd.variants[0].id, quantity: 1 }],
        customerName: 'Nusrat Jahan',
        phone: '01711223344',
        email: 'nusrat@example.com',
        paymentMethod: 'BKASH',
      }),
    });
    assert.equal(unconfiguredBkashRes.status, 400);

    // Physical order via COD succeeds and records PENDING financial ledger transaction
    const codOrderRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: physicalProd.id, variantId: physicalProd.variants[0].id, quantity: 1 }],
        customerName: 'Nusrat Jahan',
        phone: '01711223344',
        email: 'nusrat@example.com',
        division: 'Sylhet',
        address: 'Zindabazar Main Road, Sylhet',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(codOrderRes.status, 201);
    const afterSnap = store.snapshot();
    assert.ok(afterSnap.transactions.some((tx) => tx.gatewayMethod === 'COD' && tx.status === 'PENDING'));
  } finally {
    await cleanup();
  }
});

test('Storefront Studio supports isolated Draft saves, Publish to live storefront, and Version Restore', async () => {
  const { baseUrl, adminToken, cleanup } = await startUnifiedTestServer();
  const headers = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  try {
    // Capture initial live primary color
    const initialPub = (await (await fetch(`${baseUrl}/api/v1/public/studio`)).json()) as {
      studio: { colors: { primary: string }; header: { promoTextEn: string } };
    };
    const originalPromo = initialPub.studio.header.promoTextEn;

    // 1. Save draft update -> must NOT change published storefront yet
    const draftRes = await fetch(`${baseUrl}/api/v1/admin/studio/draft`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        colors: { primary: '#0F172A' },
        header: { promoTextEn: 'Eid Flash Promo Draft' },
      }),
    });
    assert.equal(draftRes.status, 200);

    const midPub = (await (await fetch(`${baseUrl}/api/v1/public/studio`)).json()) as {
      studio: { header: { promoTextEn: string } };
    };
    assert.equal(midPub.studio.header.promoTextEn, originalPromo);

    // 2. Publish draft -> live /public/studio updates immediately & creates version snapshot
    const pubRes = await fetch(`${baseUrl}/api/v1/admin/studio/publish`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ label: 'Eid Flash Release' }),
    });
    assert.equal(pubRes.status, 200);
    const pubState = (await pubRes.json()) as {
      studioState: {
        published: { header: { promoTextEn: string }; colors: { primary: string } };
        versions: Array<{ id: string; label: string }>;
      };
    };
    assert.equal(pubState.studioState.published.header.promoTextEn, 'Eid Flash Promo Draft');
    assert.equal(pubState.studioState.published.colors.primary, '#0F172A');
    assert.ok(pubState.studioState.versions.length >= 2);

    const liveAfterPub = (await (await fetch(`${baseUrl}/api/v1/public/studio`)).json()) as {
      studio: { header: { promoTextEn: string } };
    };
    assert.equal(liveAfterPub.studio.header.promoTextEn, 'Eid Flash Promo Draft');

    // 3. Restore previous snapshot into draft without overwriting live published storefront
    const previousVersion = pubState.studioState.versions[1];
    const restoreRes = await fetch(`${baseUrl}/api/v1/admin/studio/restore`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ versionId: previousVersion.id }),
    });
    assert.equal(restoreRes.status, 200);
    const restored = (await restoreRes.json()) as {
      studioState: {
        draft: { header: { promoTextEn: string } };
        published: { header: { promoTextEn: string } };
      };
    };
    assert.equal(restored.studioState.draft.header.promoTextEn, originalPromo);
    assert.equal(restored.studioState.published.header.promoTextEn, 'Eid Flash Promo Draft');
  } finally {
    await cleanup();
  }
});

test('Content, Comments, Projects, Forms, Marketing, SEO Redirections, and Telemetry endpoints work end-to-end', async () => {
  const { baseUrl, adminToken, store, cleanup } = await startUnifiedTestServer();
  const headers = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  try {
    // 1. Media upload validates safe image and rejects unsafe URLs
    const badMedia = await fetch(`${baseUrl}/api/v1/admin/media`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ url: 'javascript:alert(1)' }),
    });
    assert.equal(badMedia.status, 400);

    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const okMedia = await fetch(`${baseUrl}/api/v1/admin/media`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        filename: 'studio-hero.png',
        dataBase64: `data:image/png;base64,${pngBase64}`,
        altText: 'Studio hero asset',
        folder: 'editorial',
      }),
    });
    assert.equal(okMedia.status, 201);
    const { mediaAsset } = (await okMedia.json()) as { mediaAsset: { url: string } };
    const mediaFetch = await fetch(`${baseUrl}${mediaAsset.url}`);
    assert.equal(mediaFetch.status, 200);

    // 2. Public comment + Admin moderation
    const prodId = store.snapshot().products[0].id;
    const cmtRes = await fetch(`${baseUrl}/api/v1/public/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: 'product',
        targetId: prodId,
        authorName: 'Tariq Mahmud',
        authorEmail: 'tariq@example.com',
        content: 'Authentic product with crisp packaging!',
      }),
    });
    assert.equal(cmtRes.status, 201);
    const { comment } = (await cmtRes.json()) as { comment: { id: string } };

    const modRes = await fetch(`${baseUrl}/api/v1/admin/comments/${comment.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'APPROVED', replyText: 'Thank you for shopping with BahariMart!' }),
    });
    assert.equal(modRes.status, 200);

    // 3. Project CRUD
    const projRes = await fetch(`${baseUrl}/api/v1/admin/projects`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        titleEn: 'Dhaka Book Fair Collection 2026',
        titleBn: 'বইমেলা সংগ্রহ ২০২৬',
        clientName: 'BahariMart Editorial',
        category: 'Campaign Showcase',
        featured: true,
      }),
    });
    assert.equal(projRes.status, 201);

    // 4. Custom Form creation + Public submission validation + Status update
    const formRes = await fetch(`${baseUrl}/api/v1/admin/forms`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        titleEn: 'Corporate Bulk Inquiry',
        slug: 'corporate-bulk-inquiry',
        fields: [
          { label: 'Company', name: 'company', type: 'text', required: true },
          { label: 'Phone', name: 'phone', type: 'phone', required: true },
        ],
      }),
    });
    assert.equal(formRes.status, 201);

    const badSub = await fetch(`${baseUrl}/api/v1/public/forms/corporate-bulk-inquiry/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ company: 'Acme BD' }),
    });
    assert.equal(badSub.status, 400);

    const okSub = await fetch(`${baseUrl}/api/v1/public/forms/corporate-bulk-inquiry/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ company: 'Acme BD', phone: '01712345678' }),
    });
    assert.equal(okSub.status, 201);
    const { submission } = (await okSub.json()) as { submission: { id: string } };
    const markReviewed = await fetch(`${baseUrl}/api/v1/admin/form-submissions/${submission.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'REVIEWED' }),
    });
    assert.equal(markReviewed.status, 200);

    // 5. Marketing, Campaigns, Newsletter & Merchant Feed XML
    const campRes = await fetch(`${baseUrl}/api/v1/admin/campaigns`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Winter Dates Meta Campaign',
        channel: 'FACEBOOK',
        budgetBdt: 8500,
      }),
    });
    assert.equal(campRes.status, 201);

    const nlSubRes = await fetch(`${baseUrl}/api/v1/public/newsletter/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reader@baharimart.com', name: 'Anisur' }),
    });
    assert.equal(nlSubRes.status, 201);

    const nlSendRes = await fetch(`${baseUrl}/api/v1/admin/newsletter/campaigns`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        subject: 'New Rajshahi Harvest Arrival',
        bodyText: 'Fresh organic mango molasses and cold-pressed mustard oil just arrived.',
        sendNow: true,
      }),
    });
    assert.equal(nlSendRes.status, 201);

    const feedRes = await fetch(`${baseUrl}/api/v1/public/merchant-feed.xml`);
    assert.equal(feedRes.status, 200);
    const feedXml = await feedRes.text();
    assert.ok(feedXml.includes('<rss') && feedXml.includes('<g:price>'));

    // 6. SEO Endpoints (sitemap, robots, llms), SEO Audit & Live Redirections
    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    assert.ok((await sitemapRes.text()).includes('<urlset'));

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.ok((await robotsRes.text()).includes('Sitemap:'));

    const llmsRes = await fetch(`${baseUrl}/llms.txt`);
    assert.equal(llmsRes.status, 200);
    assert.ok((await llmsRes.text()).includes('# BahariMart'));

    const auditRes = await fetch(`${baseUrl}/api/v1/admin/seo/audit`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as { audit: { score: number; checkedCount: number } };
    assert.ok(auditJson.audit.checkedCount > 0);
    assert.ok(auditJson.audit.score > 0);

    const redRes = await fetch(`${baseUrl}/api/v1/admin/redirections`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sourcePath: '/legacy-honey', targetPath: '/topic/pantry', statusCode: 301 }),
    });
    assert.equal(redRes.status, 201);

    const redCheck = await fetch(`${baseUrl}/legacy-honey`, { redirect: 'manual' });
    assert.equal(redCheck.status, 301);
    assert.ok((redCheck.headers.get('location') || '').endsWith('/topic/pantry'));

    // 7. Telemetry tracking updates store analytics
    const telRes = await fetch(`${baseUrl}/api/v1/public/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType: 'search', searchQuery: 'sundarban honey' }),
    });
    assert.equal(telRes.status, 200);
    assert.ok(store.snapshot().telemetryStats.topSearchQueries.some((q) => q.query === 'sundarban honey'));
  } finally {
    await cleanup();
  }
});

test('RBAC Roles & Staff Login enforce granular permissions, Webhooks reject SSRF, and Backup Export/Restore works safely', async () => {
  const { baseUrl, adminToken, store, cleanup } = await startUnifiedTestServer();
  const headers = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  try {
    // 1. Create a restricted Marketing-only role and staff user
    const roleRes = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Campaign Specialist',
        description: 'Can manage marketing campaigns only',
        permissions: ['dashboard.view', 'marketing.manage'],
      }),
    });
    assert.equal(roleRes.status, 201);
    const { role } = (await roleRes.json()) as { role: { id: string } };

    const staffRes = await fetch(`${baseUrl}/api/v1/admin/staff`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Farhana Akter',
        email: 'farhana@baharimart.com',
        phone: '01812345678',
        roleId: role.id,
        password: 'StrongPassword99!',
      }),
    });
    assert.equal(staffRes.status, 201);

    // 2. Staff sign-in returns scoped permissions token
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'farhana@baharimart.com', password: 'StrongPassword99!' }),
    });
    assert.equal(loginRes.status, 200);
    const staffAuth = (await loginRes.json()) as { token: string; permissions: string[] };
    assert.deepEqual(staffAuth.permissions, ['dashboard.view', 'marketing.manage']);

    // Allowed endpoint succeeds (marketing.manage)
    const allowedRes = await fetch(`${baseUrl}/api/v1/admin/campaigns`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Staff Campaign', channel: 'INSTAGRAM', budgetBdt: 3000 }),
    });
    assert.equal(allowedRes.status, 201);

    // Forbidden endpoint rejects with 403 (missing finance.manage)
    const forbiddenRes = await fetch(`${baseUrl}/api/v1/admin/tax-rules`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unauthorized Tax', ratePct: 10 }),
    });
    assert.equal(forbiddenRes.status, 403);

    // 3. Outbound webhook SSRF guard rejects private hosts and accepts HTTPS public endpoints (hermetic DNS)
    setDnsLookupForTesting(async (host) => {
      if (host === 'example.com') return [{ address: '93.184.216.34', family: 4 }];
      if (host === 'internal.corp') return [{ address: '10.0.0.5', family: 4 }];
      throw new Error('NXDOMAIN');
    });
    const badWh = await fetch(`${baseUrl}/api/v1/admin/webhooks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Local Probe', url: 'http://127.0.0.1:8080/hook' }),
    });
    assert.equal(badWh.status, 400);

    const badDnsWh = await fetch(`${baseUrl}/api/v1/admin/webhooks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'DNS Rebind Probe', url: 'https://internal.corp/hook' }),
    });
    assert.equal(badDnsWh.status, 400);

    const okWh = await fetch(`${baseUrl}/api/v1/admin/webhooks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'ERP Order Sync',
        url: 'https://example.com/baharimart',
        events: ['order.created'],
      }),
    });
    assert.equal(okWh.status, 201);

    // 4. Custom CSS sanitizes XSS injection vectors & saves safely
    const cssRes = await fetch(`${baseUrl}/api/v1/admin/custom-code`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        enabled: true,
        headCss: '.hero { color: #1E3A5F; } </style><script>alert(1)</script>',
        footerNoteText: 'Verified Bangladesh Craft Store',
      }),
    });
    assert.equal(cssRes.status, 200);
    const { customCode } = (await cssRes.json()) as { customCode: { headCss: string } };
    assert.ok(!customCode.headCss.toLowerCase().includes('<script'));

    // 5. Save SteadFast API key, purge cache, export backup (redacts secrets), and restore (preserves credentials)
    await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ apiKey: 'stdf_secret_backup_check', secretKey: 'stdf_sk_backup_check' }),
    });

    const purgeRes = await fetch(`${baseUrl}/api/v1/admin/cache/purge`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(purgeRes.status, 200);

    const exportRes = await fetch(`${baseUrl}/api/v1/admin/backup/export`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(exportRes.status, 200);
    const backup = (await exportRes.json()) as {
      data: {
        staffCredentials: unknown[];
        products: unknown[];
        couriers: Array<{ slug: string; credentials: { apiKey: string; secretKey: string } }>;
      };
    };
    assert.equal(backup.data.staffCredentials.length, 0);
    assert.ok(backup.data.products.length > 0);
    const exportedSteadfast = backup.data.couriers.find((c) => c.slug === 'steadfast');
    assert.equal(exportedSteadfast?.credentials.apiKey, '');
    assert.equal(exportedSteadfast?.credentials.secretKey, '');

    const restoreRes = await fetch(`${baseUrl}/api/v1/admin/backup/restore`, {
      method: 'POST',
      headers,
      body: JSON.stringify(backup),
    });
    assert.equal(restoreRes.status, 200);
    assert.ok(store.snapshot().staffCredentials.length >= 1, 'Restoring backup must not wipe server credential hashes');
    const restoredSteadfast = store.snapshot().couriers.find((c) => c.slug === 'steadfast');
    assert.ok(restoredSteadfast?.credentials.apiKey.startsWith('enc:v1:'));
    assert.equal(decryptSecret(restoredSteadfast!.credentials.apiKey), 'stdf_secret_backup_check');
  } finally {
    setDnsLookupForTesting(null);
    await cleanup();
  }
});
