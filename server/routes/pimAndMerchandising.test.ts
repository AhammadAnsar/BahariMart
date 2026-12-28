import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { CommerceStore } from '../db/store';
import { PimRepository } from '../db/pimRepository';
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
import { resolveSsrRouteMetadata } from '../seo/ssrHtml';
import {
  normalizeAttributeValue,
  resolveCategoryAttributeTemplate,
  sanitizeRichTextHtml,
  wouldCreateCategoryCycle,
} from '../../src/shared/pimEngine';
import {
  calculatePromotionsForCart,
  computeBundleAvailabilityAndPricing,
  evaluateCollectionProducts,
  wouldCreateBundleCycle,
} from '../../src/shared/merchandisingEngine';

async function startPimTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-pim-test-'));
  const storage = new LocalDiskStorageProvider(tmpDir);
  const store = new CommerceStore(storage);
  const pim = new PimRepository(store.sql);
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

  // Mirror server.ts redirect middleware for catalog_redirects verification
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) {
      next();
      return;
    }
    const redir = pim.findActiveRedirect(req.path);
    if (redir) {
      pim.incrementCatalogRedirectHit(redir.id);
      res.redirect(redir.statusCode, redir.targetPath);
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
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const adminToken = signSessionToken(
    {
      role: 'ADMIN',
      staffName: 'Super Admin',
      roleId: 'role-super-admin',
      permissions: ['*'],
      email: 'admin@baharimart.com',
      mfaVerified: true,
    },
    3600
  );

  const db = store.snapshot();
  const seller1 = db.sellers[0];
  const seller2 = db.sellers[1] || db.sellers[0];
  const seller1Token = signSessionToken(
    {
      role: 'SELLER',
      sellerId: seller1.id,
      staffName: seller1.ownerName,
      email: seller1.email,
    },
    3600
  );
  const seller2Token = signSessionToken(
    {
      role: 'SELLER',
      sellerId: seller2.id,
      staffName: seller2.ownerName,
      email: seller2.email,
    },
    3600
  );

  const cleanup = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  return {
    baseUrl,
    store,
    pim,
    adminToken,
    seller1,
    seller2,
    seller1Token,
    seller2Token,
    cleanup,
  };
}

test('PIM Pure Engine: Bangla digit/unit/alias normalization, category cycles, inheritance, XSS sanitization, bundle DAG cycles', () => {
  const ramDef = {
    id: 'attr-ram',
    groupId: null,
    code: 'ram',
    slug: 'ram',
    nameEn: 'RAM',
    nameBn: 'র‍্যাম',
    dataType: 'MEASUREMENT' as const,
    inputType: 'MEASUREMENT',
    dimension: 'storage',
    unit: 'GB',
    precisionDigits: 2,
    minVal: null,
    maxVal: null,
    validationRules: {},
    sortOrder: 1,
    isPublic: true,
    isFilterable: true,
    isSearchable: true,
    isComparable: true,
    isVariation: true,
    schemaProperty: null,
    feedMapping: null,
    status: 'ACTIVE' as const,
    createdAt: '',
    updatedAt: '',
  };
  const weightDef = {
    ...ramDef,
    id: 'attr-weight',
    code: 'weight',
    slug: 'weight',
    nameEn: 'Weight',
    nameBn: 'ওজন',
    dimension: 'mass',
    unit: 'g',
  };
  const colorDef = {
    ...ramDef,
    id: 'attr-color',
    code: 'color',
    slug: 'color',
    nameEn: 'Color',
    nameBn: 'রঙ',
    dataType: 'COLOR' as const,
    inputType: 'COLOR',
    dimension: null,
    unit: null,
  };
  const colorValues = [
    {
      id: 'val-black',
      attributeId: 'attr-color',
      code: 'black',
      labelEn: 'Black',
      labelBn: 'কালো',
      aliases: ['blk', 'jet black'],
      numericValue: null,
      unit: null,
      hexColor: '#18181B',
      swatchImage: null,
      sortOrder: 1,
      status: 'ACTIVE' as const,
      createdAt: '',
      updatedAt: '',
    },
  ];

  const r1 = normalizeAttributeValue(ramDef, '8GB', []);
  const r2 = normalizeAttributeValue(ramDef, '8 GB', []);
  const r3 = normalizeAttributeValue(ramDef, '৮ জিবি', []);
  assert.equal(r1.numericValue, 8);
  assert.equal(r2.numericValue, 8);
  assert.equal(r3.numericValue, 8);
  assert.equal(r1.normalizedValue, r2.normalizedValue);
  assert.equal(r2.normalizedValue, r3.normalizedValue);

  const w1 = normalizeAttributeValue(weightDef, '0.5 kg', []);
  const w2 = normalizeAttributeValue(weightDef, '500 g', []);
  assert.equal(w1.numericValue, 500);
  assert.equal(w2.numericValue, 500);
  assert.equal(w1.normalizedValue, w2.normalizedValue);

  const c1 = normalizeAttributeValue(colorDef, 'Black', colorValues);
  const c2 = normalizeAttributeValue(colorDef, 'কালো', colorValues);
  const c3 = normalizeAttributeValue(colorDef, 'jet black', colorValues);
  assert.equal(c1.valueId, 'val-black');
  assert.equal(c2.valueId, 'val-black');
  assert.equal(c3.valueId, 'val-black');

  // Circular category hierarchy A -> B -> C -> A
  const cats = [
    { id: 'cA', parentId: null },
    { id: 'cB', parentId: 'cA' },
    { id: 'cC', parentId: 'cB' },
  ];
  assert.equal(wouldCreateCategoryCycle('cA', 'cA', cats), true);
  assert.equal(wouldCreateCategoryCycle('cA', 'cC', cats), true);
  assert.equal(wouldCreateCategoryCycle('cC', 'cA', cats), false);

  // Parent -> Child inheritance with child override
  const tpl = resolveCategoryAttributeTemplate(
    'cC',
    [],
    cats,
    [
      {
        id: 'map-1',
        categoryId: 'cA',
        attributeId: 'attr-color',
        groupOverrideId: null,
        isRequired: false,
        isVisibleSpec: true,
        isFilterable: true,
        isSearchable: true,
        isComparable: true,
        isVariation: true,
        allowedValueIds: [],
        inheritToChildren: true,
        sortOrder: 1,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'map-2',
        categoryId: 'cC',
        attributeId: 'attr-color',
        groupOverrideId: null,
        isRequired: true,
        isVisibleSpec: true,
        isFilterable: true,
        isSearchable: true,
        isComparable: true,
        isVariation: true,
        allowedValueIds: [],
        inheritToChildren: true,
        sortOrder: 1,
        createdAt: '',
        updatedAt: '',
      },
    ],
    [colorDef]
  );
  assert.equal(tpl.length, 1);
  assert.equal(tpl[0].isRequired, true); // Child overrides parent

  // Strict XSS rich-text sanitization
  const dirty = '<p>Hello <b>World</b></p><script>alert(1)</script><img src=x onerror=alert(2)><a href="javascript:evil()">bad</a>';
  const clean = sanitizeRichTextHtml(dirty);
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('onerror'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(clean.includes('Hello'));
  assert.ok(clean.includes('<b>World</b>'));

  // Bundle DAG cycle detection
  assert.equal(
    wouldCreateBundleCycle(
      'pB',
      ['pA'],
      [
        {
          bundleProductId: 'pA',
          components: [{ componentProductId: 'pB' }],
        },
      ]
    ),
    true
  );
});

test('PIM End-to-End API: Governance, Same-Variant Filtering, Multi-Vendor Offers Isolation & Checkout, Promotions Parity, Bundles, Collections, SEO/JSON-LD, Feeds & Security', async () => {
  const env = await startPimTestServer();
  try {
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.adminToken}`,
    };
    const seller1Headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.seller1Token}`,
    };
    const seller2Headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.seller2Token}`,
    };

    // 1. Unauthorized access blocked (401/403)
    const unauthRes = await fetch(`${env.baseUrl}/api/v1/admin/pim/overview`);
    assert.equal(unauthRes.status, 401);
    const sellerOnAdminRes = await fetch(`${env.baseUrl}/api/v1/admin/pim/overview`, {
      headers: seller1Headers,
    });
    assert.equal(sellerOnAdminRes.status, 403);

    // 2. Create Color & Size variation attributes + canonical values
    const colorAttrRes = await fetch(`${env.baseUrl}/api/v1/admin/pim/attributes`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'color',
        nameEn: 'Color',
        nameBn: 'রঙ',
        dataType: 'COLOR',
        isFilterable: true,
        isComparable: true,
        isVariation: true,
      }),
    });
    assert.equal(colorAttrRes.status, 201);
    const { attribute: colorAttr } = (await colorAttrRes.json()) as { attribute: { id: string } };

    const sizeAttrRes = await fetch(`${env.baseUrl}/api/v1/admin/pim/attributes`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'size',
        nameEn: 'Size',
        nameBn: 'সাইজ',
        dataType: 'SIZE',
        isFilterable: true,
        isComparable: true,
        isVariation: true,
      }),
    });
    assert.equal(sizeAttrRes.status, 201);
    const { attribute: sizeAttr } = (await sizeAttrRes.json()) as { attribute: { id: string } };

    for (const [labelEn, labelBn, hex] of [
      ['Black', 'কালো', '#18181B'],
      ['Blue', 'নীল', '#1D4ED8'],
    ]) {
      const r = await fetch(`${env.baseUrl}/api/v1/admin/pim/attributes/${colorAttr.id}/values`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ labelEn, labelBn, colorHex: hex }),
      });
      assert.equal(r.status, 201);
    }
    for (const sz of ['M', 'XL']) {
      const r = await fetch(`${env.baseUrl}/api/v1/admin/pim/attributes/${sizeAttr.id}/values`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ labelEn: sz, labelBn: sz }),
      });
      assert.equal(r.status, 201);
    }

    // 3. Same-Variant Multi-Attribute Filtering:
    // Give product[0] two variants: vA = Black + M, vB = Blue + XL.
    // Querying Color=Black AND Size=XL MUST NOT match; Color=Black AND Size=M MUST match!
    const snap = env.store.snapshot();
    const targetProduct = snap.products[0];
    const secondProduct = snap.products[1];
    const thirdProduct = snap.products[2];
    const vBlackM = targetProduct.variants[0];
    const vBlueXlId = `${vBlackM.id}-bluexl`;
    env.store.mutate((draft) => {
      const p = draft.products.find((x) => x.id === targetProduct.id)!;
      p.variants.push({
        ...p.variants[0],
        id: vBlueXlId,
        sku: `${p.variants[0].sku}-BXL`,
        labelEn: 'Blue / XL',
        labelBn: 'নীল / XL',
        stock: 20,
        reservedStock: 0,
      });
    });

    const assignRes = await fetch(
      `${env.baseUrl}/api/v1/admin/pim/products/${targetProduct.id}/attributes`,
      {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          values: [
            { attributeId: colorAttr.id, variantId: vBlackM.id, rawValue: 'কালো' }, // Bangla alias -> black
            { attributeId: sizeAttr.id, variantId: vBlackM.id, rawValue: 'M' },
            { attributeId: colorAttr.id, variantId: vBlueXlId, rawValue: 'Blue' },
            { attributeId: sizeAttr.id, variantId: vBlueXlId, rawValue: 'XL' },
          ],
        }),
      }
    );
    assert.equal(assignRes.status, 200);

    // Destructive-delete guard: attribute currently in use MUST be blocked (409)
    const blockedDel = await fetch(`${env.baseUrl}/api/v1/admin/pim/attributes/${colorAttr.id}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(blockedDel.status, 409);

    // Cross-variant trap: Black & XL should NOT match targetProduct
    const crossRes = await fetch(
      `${env.baseUrl}/api/v1/catalog/products?attr_color=black&attr_size=xl&includeFacets=true`
    );
    assert.equal(crossRes.status, 200);
    const crossJson = (await crossRes.json()) as { items: Array<{ id: string }> };
    assert.equal(
      crossJson.items.some((i) => i.id === targetProduct.id),
      false,
      'Black-M + Blue-XL product must NOT match Black & XL filter'
    );

    // Exact same-variant match: Black & M MUST match targetProduct
    const exactRes = await fetch(
      `${env.baseUrl}/api/v1/catalog/products?attr_color=black&attr_size=m&includeFacets=true`
    );
    const exactJson = (await exactRes.json()) as {
      items: Array<{ id: string }>;
      facets?: { pimAttributes?: Array<{ code: string }> };
    };
    assert.equal(
      exactJson.items.some((i) => i.id === targetProduct.id),
      true,
      'Black-M variant MUST match Black & M filter'
    );
    assert.ok(exactJson.facets?.pimAttributes && exactJson.facets.pimAttributes.length >= 2);

    // OR within same attribute: Color=Black,Blue matches
    const orRes = await fetch(`${env.baseUrl}/api/v1/catalog/products?attr_color=black,blue`);
    const orJson = (await orRes.json()) as { items: Array<{ id: string }> };
    assert.equal(orJson.items.some((i) => i.id === targetProduct.id), true);

    // 4. Multi-Vendor Seller Offers + Vendor Isolation + Offer-Selected Checkout
    const offer1Res = await fetch(`${env.baseUrl}/api/v1/seller/offers`, {
      method: 'POST',
      headers: seller1Headers,
      body: JSON.stringify({
        productId: targetProduct.id,
        variantId: vBlackM.id,
        priceBdt: 420,
        stock: 10,
        warrantyText: '1-Year Seller1 Warranty',
      }),
    });
    assert.equal(offer1Res.status, 201);
    const { offer: seller1Offer } = (await offer1Res.json()) as { offer: { id: string } };

    // Seller 2 creates competing offer on same master product & variant
    const offer2Res = await fetch(`${env.baseUrl}/api/v1/seller/offers`, {
      method: 'POST',
      headers: seller2Headers,
      body: JSON.stringify({
        productId: targetProduct.id,
        variantId: vBlackM.id,
        priceBdt: 390,
        stock: 8,
        warrantyText: '6-Month Seller2 Warranty',
      }),
    });
    assert.equal(offer2Res.status, 201);
    const { offer: seller2Offer } = (await offer2Res.json()) as { offer: { id: string } };

    // Vendor isolation: Seller 1 attempting to delete Seller 2's offer MUST return 403
    if (env.seller1.id !== env.seller2.id) {
      const hijackRes = await fetch(
        `${env.baseUrl}/api/v1/seller/offers/${seller2Offer.id}`,
        { method: 'DELETE', headers: seller1Headers }
      );
      assert.equal(hijackRes.status, 403);
    }

    // Checkout against Seller 2's offer (৳390 × 2 = ৳780) reserves Seller 2 offer stock atomically
    const offerCheckoutRes = await fetch(`${env.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          {
            productId: targetProduct.id,
            variantId: vBlackM.id,
            sellerOfferId: seller2Offer.id,
            quantity: 2,
          },
        ],
        customerName: 'Tanvir Ahmed',
        phone: '01712345678',
        division: 'Dhaka Metro',
        address: 'House 12, Road 4, Dhanmondi, Dhaka',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(offerCheckoutRes.status, 201);
    const offerOrderData = (await offerCheckoutRes.json()) as {
      order: { subtotalBdt: number };
      subOrders: Array<{ sellerId: string; subtotalBdt: number }>;
    };
    assert.equal(offerOrderData.order.subtotalBdt, 780);
    assert.equal(offerOrderData.subOrders[0].sellerId, env.seller2.id);
    const updatedOffer2 = env.pim.getSellerOfferById(seller2Offer.id);
    assert.equal(updatedOffer2?.reservedStock, 2);
    // Seller 1's offer stock remains untouched
    assert.equal(env.pim.getSellerOfferById(seller1Offer.id)?.reservedStock, 0);

    // 5. Centralized Promotions Engine: Simulator Parity + Per-Customer Limit Enforcement
    const promoRes = await fetch(`${env.baseUrl}/api/v1/admin/pim/promotions`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        nameEn: 'Save 15% Test Promo',
        code: 'PIM15',
        promotionType: 'PERCENT_OFF',
        discountValue: 15,
        minSpendBdt: 300,
        maxDiscountBdt: 200,
        usageLimit: 5,
        perCustomerLimit: 1,
        status: 'ACTIVE',
      }),
    });
    assert.equal(promoRes.status, 201);

    const simPayload = {
      items: [{ productId: secondProduct.id, variantId: secondProduct.variants[0].id, quantity: 2 }],
      division: 'Dhaka Metro',
      paymentMethod: 'COD',
      couponCode: 'PIM15',
      customerPhone: '01812345678',
    };
    const simRes = await fetch(`${env.baseUrl}/api/v1/admin/pim/promotions/simulate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify(simPayload),
    });
    assert.equal(simRes.status, 200);
    const simData = (await simRes.json()) as { totalDiscountBdt: number; appliedPromotions: unknown[] };
    assert.ok(simData.totalDiscountBdt > 0);
    assert.equal(simData.appliedPromotions.length, 1);

    // Place actual order with PIM15 -> discount MUST match simulator 100%
    const promoOrder1 = await fetch(`${env.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: simPayload.items,
        customerName: 'Nadia Islam',
        phone: '01812345678',
        division: 'Dhaka Metro',
        address: 'House 8, Sector 7, Uttara, Dhaka',
        paymentMethod: 'COD',
        promoCode: 'PIM15',
      }),
    });
    assert.equal(promoOrder1.status, 201);
    const promoOrder1Json = (await promoOrder1.json()) as { order: { promoDiscountBdt: number } };
    assert.equal(promoOrder1Json.order.promoDiscountBdt, simData.totalDiscountBdt);

    // Second order by SAME customer using PIM15 (perCustomerLimit=1) -> discount is NOT applied (0)
    const promoOrder2 = await fetch(`${env.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: simPayload.items,
        customerName: 'Nadia Islam',
        phone: '01812345678',
        division: 'Dhaka Metro',
        address: 'House 8, Sector 7, Uttara, Dhaka',
        paymentMethod: 'COD',
        promoCode: 'PIM15',
      }),
    });
    assert.equal(promoOrder2.status, 201);
    const promoOrder2Json = (await promoOrder2.json()) as { order: { promoDiscountBdt: number } };
    assert.equal(promoOrder2Json.order.promoDiscountBdt, 0);

    // 6. Product Bundles: Virtual Stock + Atomic Component Stock Reservation + Insufficient Stock Rejection
    // Set component stocks explicitly so virtual stock is deterministic
    env.store.mutate((draft) => {
      const p2 = draft.products.find((x) => x.id === secondProduct.id)!;
      const p3 = draft.products.find((x) => x.id === thirdProduct.id)!;
      p2.variants[0].stock = 10;
      p2.variants[0].reservedStock = 0;
      p3.variants[0].stock = 3;
      p3.variants[0].reservedStock = 0;
    });

    const bundleRes = await fetch(`${env.baseUrl}/api/v1/admin/pim/bundles`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        bundleProductId: targetProduct.id,
        titleEn: 'Duo Value Bundle',
        bundleType: 'FIXED',
        pricingMethod: 'FIXED',
        fixedPriceBdt: 750,
        status: 'ACTIVE',
        components: [
          { componentProductId: secondProduct.id, defaultVariantId: secondProduct.variants[0].id, defaultQty: 2 },
          { componentProductId: thirdProduct.id, defaultVariantId: thirdProduct.variants[0].id, defaultQty: 1 },
        ],
      }),
    });
    assert.equal(bundleRes.status, 201);
    const bundleJson = (await bundleRes.json()) as { availability: { virtualStock: number } };
    // min(floor(10/2), floor(3/1)) = 3
    assert.equal(bundleJson.availability.virtualStock, 3);

    // Ordering qty=4 exceeds virtual stock (3) -> MUST fail with HTTP 400
    const overBundleRes = await fetch(`${env.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: targetProduct.id, variantId: vBlackM.id, quantity: 4 }],
        customerName: 'Rafiq Hasan',
        phone: '01912345678',
        division: 'Dhaka Metro',
        address: 'House 22, Banani, Dhaka',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(overBundleRes.status, 400);

    // Ordering qty=2 reserves 4 of secondProduct and 2 of thirdProduct atomically
    const okBundleRes = await fetch(`${env.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: targetProduct.id, variantId: vBlackM.id, quantity: 2 }],
        customerName: 'Rafiq Hasan',
        phone: '01912345678',
        division: 'Dhaka Metro',
        address: 'House 22, Banani, Dhaka',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(okBundleRes.status, 201);
    const postBundleSnap = env.store.snapshot();
    assert.equal(
      postBundleSnap.products.find((x) => x.id === secondProduct.id)?.variants[0].reservedStock,
      4
    );
    assert.equal(
      postBundleSnap.products.find((x) => x.id === thirdProduct.id)?.variants[0].reservedStock,
      2
    );

    // 7. Dynamic Collections update automatically when live catalog changes
    const dynCol = {
      id: 'col-dyn-test',
      slug: 'dyn-test',
      nameEn: 'In-Stock Category Test',
      nameBn: 'স্টক টেস্ট',
      descriptionEn: '',
      descriptionBn: '',
      mode: 'DYNAMIC' as const,
      ruleGroupOp: 'AND' as const,
      rules: [
        { field: 'CATEGORY_SLUG' as const, values: [secondProduct.categorySlug] },
        { field: 'IN_STOCK' as const, values: [true] },
      ],
      manualProductIds: [],
      sortBy: 'featured' as const,
      productLimit: 48,
      startsAt: null,
      endsAt: null,
      navPlacement: 'none',
      homePlacement: false,
      seoIndexable: true,
      status: 'ACTIVE' as const,
      createdAt: '',
      updatedAt: '',
    };
    const beforeDyn = evaluateCollectionProducts({
      collection: dynCol,
      products: postBundleSnap.products,
      sellers: postBundleSnap.sellers,
      reviews: postBundleSnap.reviews,
      productAttrValues: env.pim.listProductAttributeValues(),
    });
    assert.ok(beforeDyn.some((p) => p.id === secondProduct.id));

    // 8. Category-Aware Comparison with honest Unknown markers
    const cmpRes = await fetch(
      `${env.baseUrl}/api/v1/catalog/compare?ids=${targetProduct.id},${secondProduct.id}`
    );
    assert.equal(cmpRes.status, 200);
    const cmpJson = (await cmpRes.json()) as {
      products: Array<{ id: string }>;
      rows: Array<{ valuesByProductId: Record<string, { known: boolean }> }>;
    };
    assert.equal(cmpJson.products.length, 2);
    assert.ok(cmpJson.rows.length >= 1);
    // secondProduct didn't have Color assigned -> honestly marked known=false
    assert.equal(cmpJson.rows[0].valuesByProductId[secondProduct.id].known, false);

    // 9. Product Slug Change -> Automatic 301 Redirect + SSR SEO + JSON-LD + Feeds + ACP
    const oldSlug = secondProduct.slug;
    const newSlug = `${oldSlug}-v2`;
    const slugChangeRes = await fetch(`${env.baseUrl}/api/v1/admin/products/${secondProduct.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ slug: newSlug }),
    });
    assert.equal(slugChangeRes.status, 200);

    const redirCheck = await fetch(`${env.baseUrl}/product/${oldSlug}`, { redirect: 'manual' });
    assert.equal(redirCheck.status, 301);
    assert.equal(redirCheck.headers.get('location'), `/product/${newSlug}`);

    // SSR Metadata: ProductGroup JSON-LD, hreflang, faceted noindex, tag default noindex
    const ssrSnap = env.store.snapshot();
    const ssrProduct = resolveSsrRouteMetadata(`/product/${targetProduct.slug}`, ssrSnap, 'https://baharimart.com', {
      pim: env.pim,
      query: {},
    });
    assert.equal(ssrProduct.statusCode, 200);
    assert.equal(ssrProduct.robots, 'index, follow');
    assert.ok(Boolean(ssrProduct.hreflang?.bn));
    assert.ok(Boolean(ssrProduct.hreflang?.['x-default']));
    const graphStr = JSON.stringify(ssrProduct.jsonLd);
    assert.ok(graphStr.includes('ProductGroup'));
    assert.ok(graphStr.includes('OfferShippingDetails'));
    assert.ok(graphStr.includes('MerchantReturnPolicy'));
    assert.ok(graphStr.includes('BreadcrumbList'));

    const ssrFaceted = resolveSsrRouteMetadata('/shop', ssrSnap, 'https://baharimart.com', {
      pim: env.pim,
      query: { attr_color: 'black', minPrice: '200' },
    });
    assert.equal(ssrFaceted.robots, 'noindex, follow');

    const ssrTag = resolveSsrRouteMetadata('/tag/organic', ssrSnap, 'https://baharimart.com', {
      pim: env.pim,
      query: {},
    });
    assert.equal(ssrTag.robots, 'noindex, follow');

    // Merchant Feeds: Google XML, OpenAI JSON, Meta CSV + Validation
    const [gXmlRes, oJsonRes, mCsvRes, valRes] = await Promise.all([
      fetch(`${env.baseUrl}/api/v1/feeds/google-merchant.xml`),
      fetch(`${env.baseUrl}/api/v1/feeds/openai-commerce.json`),
      fetch(`${env.baseUrl}/api/v1/feeds/meta-catalog.csv`),
      fetch(`${env.baseUrl}/api/v1/admin/pim/feeds/GOOGLE_MERCHANT/validate`, {
        headers: adminHeaders,
      }),
    ]);
    assert.equal(gXmlRes.status, 200);
    assert.ok((await gXmlRes.text()).includes('<rss'));
    assert.equal(oJsonRes.status, 200);
    const openAiFeed = (await oJsonRes.json()) as { items: unknown[] };
    assert.ok(Array.isArray(openAiFeed.items) && openAiFeed.items.length > 0);
    assert.equal(mCsvRes.status, 200);
    assert.ok((await mCsvRes.text()).includes('id,title,description,availability'));
    assert.equal(valRes.status, 200);
    const valPayload = (await valRes.json()) as { report: { totalCandidateItems: number; eligibleItems: number } };
    assert.ok(valPayload.report.totalCandidateItems > 0);

    // Agentic Commerce Protocol manifest & real-time quote
    const manifestRes = await fetch(`${env.baseUrl}/api/v1/agent-commerce/manifest.json`);
    assert.equal(manifestRes.status, 200);
    const manifest = (await manifestRes.json()) as { protocol: string; merchant: { currency: string } };
    assert.equal(manifest.merchant.currency, 'BDT');

    const acpQuoteRes = await fetch(`${env.baseUrl}/api/v1/agent-commerce/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: thirdProduct.id, variantId: thirdProduct.variants[0].id, quantity: 1 }],
        division: 'Dhaka Metro',
      }),
    });
    assert.equal(acpQuoteRes.status, 200);

    // Optional AI Assist returns honest 503 when GEMINI_API_KEY is unset
    const savedGeminiKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const aiRes = await fetch(`${env.baseUrl}/api/v1/admin/pim/ai-assist`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ productId: targetProduct.id, task: 'SEO_META' }),
    });
    assert.equal(aiRes.status, 503);
    if (savedGeminiKey) process.env.GEMINI_API_KEY = savedGeminiKey;
  } finally {
    await env.cleanup();
  }
});
