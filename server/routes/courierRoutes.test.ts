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
import { createCourierWebhookHandler } from './courierRoutes';
import { signSessionToken } from '../auth/security';

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-courier-test-'));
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
    }
  );
  const notifications = new OutboxNotificationProvider(queue);

  const app = express();
  app.use(express.json({ limit: '5mb' }));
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
  const adminToken = signSessionToken({
    role: 'ADMIN',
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

test('Courier API enforces admin auth, masks secrets, handles logo upload, dispatch, and SteadFast webhook', async () => {
  const { baseUrl, adminToken, store, cleanup } = await startTestServer();
  try {
    // 1. Unauthenticated admin courier read must fail with 401
    const unauthRes = await fetch(`${baseUrl}/api/v1/admin/couriers`);
    assert.equal(unauthRes.status, 401);

    // 2. Authenticated admin read returns SteadFast + 5 Bangladesh couriers & BahariMart invoice settings
    const listRes = await fetch(`${baseUrl}/api/v1/admin/couriers`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listRes.status, 200);
    const listData = (await listRes.json()) as {
      couriers: Array<{ id: string; slug: string; hasApiKey: boolean }>;
      invoiceSettings: { businessName: string; businessNumber: string };
    };
    assert.equal(listData.couriers.length, 6);
    assert.equal(listData.couriers[0].slug, 'steadfast');
    assert.equal(listData.invoiceSettings.businessName, 'BahariMart');
    assert.equal(listData.invoiceSettings.businessNumber, '01970447979');

    // 3. Enabling SteadFast without keys fails with 400
    const badEnable = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(badEnable.status, 400);

    // 4. Saving API Key + Secret Key masks them in responses (never leaked verbatim)
    const rawApiKey = 'stdf_live_api_key_abc1234';
    const rawSecretKey = 'stdf_live_secret_xyz9876';
    const saveRes = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        enabled: false,
        sendCustomerNotes: true,
        apiKey: rawApiKey,
        secretKey: rawSecretKey,
      }),
    });
    assert.equal(saveRes.status, 200);
    const saveText = await saveRes.text();
    assert.ok(!saveText.includes(rawApiKey), 'Raw API key must never appear in response');
    assert.ok(!saveText.includes(rawSecretKey), 'Raw Secret key must never appear in response');

    // 5. Generate Webhook Secret Token and verify SteadFast /wp-json/stdf-api/v1/webhook auth + order status sync
    const rotRes = await fetch(
      `${baseUrl}/api/v1/admin/couriers/courier-steadfast/rotate-webhook-token`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    );
    assert.equal(rotRes.status, 200);
    const { generatedWebhookSecretToken } = (await rotRes.json()) as {
      generatedWebhookSecretToken: string;
    };
    assert.ok(generatedWebhookSecretToken.startsWith('stdf_wh_'));

    // Unauthorized webhook must return 401
    const badWebhook = await fetch(`${baseUrl}/wp-json/stdf-api/v1/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wrong_token' },
      body: JSON.stringify({ consignment_id: '991122', status: 'delivered' }),
    });
    assert.equal(badWebhook.status, 401);

    // Dispatch a fresh unbooked order in sandbox mode, then deliver via webhook
    const prod = store.snapshot().products.find((p) => p.active && p.variants[0].stock > 2)!;
    const ordCreate = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: prod.id, variantId: prod.variants[0].id, quantity: 1 }],
        customerName: 'Courier Dispatch Tester',
        phone: '01788112233',
        division: 'Dhaka Metro',
        address: 'House 15, Mirpur DOHS',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(ordCreate.status, 201);
    const { order: sampleOrder } = (await ordCreate.json()) as {
      order: { id: string; orderNumber: string };
    };
    assert.ok(sampleOrder);
    const dispatchRes = await fetch(
      `${baseUrl}/api/v1/admin/couriers/courier-steadfast/dispatch`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ orderId: sampleOrder.id, note: 'Call on arrival' }),
      }
    );
    assert.equal(dispatchRes.status, 201);
    const { dispatch } = (await dispatchRes.json()) as {
      dispatch: { consignmentId: string; trackingCode: string };
    };

    const goodWebhook = await fetch(`${baseUrl}/wp-json/stdf-api/v1/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${generatedWebhookSecretToken}`,
      },
      body: JSON.stringify({
        consignment_id: dispatch.consignmentId,
        invoice: sampleOrder.orderNumber,
        tracking_code: dispatch.trackingCode,
        status: 'delivered',
        tracking_message: 'Parcel delivered by SteadFast rider',
      }),
    });
    assert.equal(goodWebhook.status, 200);
    const whData = (await goodWebhook.json()) as { syncedOrders: string[] };
    assert.deepEqual(whData.syncedOrders, [sampleOrder.orderNumber]);

    const updatedSteadfast = store.snapshot().couriers.find((c) => c.slug === 'steadfast')!;
    assert.ok(updatedSteadfast.lastSignalReceivedAt);
    assert.equal(updatedSteadfast.lastSignalStatus, 'delivered');

    // 6. Logo upload rejects SVG/HTML payload and accepts valid PNG magic bytes
    const svgReject = await fetch(`${baseUrl}/api/v1/admin/courier-invoice-logo`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: 'evil.svg',
        dataBase64: Buffer.from('<svg onload=alert(1)></svg>').toString('base64'),
      }),
    });
    assert.equal(svgReject.status, 400);

    // 1x1 transparent PNG
    const validPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const pngOk = await fetch(`${baseUrl}/api/v1/admin/courier-invoice-logo`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: 'baharimart-logo.png',
        dataBase64: `data:image/png;base64,${validPngBase64}`,
      }),
    });
    assert.equal(pngOk.status, 201);
    const { invoiceSettings } = (await pngOk.json()) as {
      invoiceSettings: { businessLogoUrl: string };
    };
    assert.ok(invoiceSettings.businessLogoUrl.startsWith('/api/v1/media/courier-logos/'));

    const logoFetch = await fetch(`${baseUrl}${invoiceSettings.businessLogoUrl}`);
    assert.equal(logoFetch.status, 200);
    assert.equal(logoFetch.headers.get('content-type'), 'image/png');
    assert.equal(logoFetch.headers.get('x-content-type-options'), 'nosniff');

    // 7. Add custom Bangladesh courier & reject SSRF private URL
    const ssrfReject = await fetch(`${baseUrl}/api/v1/admin/couriers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Internal Probe',
        providerType: 'custom',
        apiBaseUrl: 'https://169.254.169.254/latest/meta-data',
      }),
    });
    assert.equal(ssrfReject.status, 400);

    const addCustom = await fetch(`${baseUrl}/api/v1/admin/couriers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'SA Paribahan',
        providerType: 'custom',
        apiBaseUrl: 'https://api.saparibahan.com.bd/v1',
      }),
    });
    assert.equal(addCustom.status, 201);
  } finally {
    await cleanup();
  }
});

test('Courier Dashboard API enforces auth and supports balance, single/bulk parcels, status check, returns, payments, zones, and pickups', async () => {
  const { baseUrl, adminToken, cleanup } = await startTestServer();
  try {
    // 1. Unauthenticated access to balance & parcel booking must return 401
    const unauthBalance = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast/balance`);
    assert.equal(unauthBalance.status, 401);
    const unauthParcel = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast/parcels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoice: 'INV-UNAUTH' }),
    });
    assert.equal(unauthParcel.status, 401);

    const authHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    };

    // 2. Check Balance in sandbox mode (no live keys configured yet)
    const balRes = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast/balance`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(balRes.status, 200);
    const balData = (await balRes.json()) as { ok: boolean; mode: string; balanceBdt: number };
    assert.equal(balData.ok, true);
    assert.equal(balData.mode, 'sandbox');
    assert.equal(typeof balData.balanceBdt, 'number');

    // 3. Single parcel validation rejects invalid BD phone number
    const badParcel = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast/parcels`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        invoice: 'INV-BAD-1',
        recipientName: 'Rakib',
        recipientPhone: '12345',
        recipientAddress: 'Mirpur 10, Dhaka',
        codAmountBdt: 850,
      }),
    });
    assert.equal(badParcel.status, 400);

    // 4. Create valid single parcel (POST /parcels)
    const singleRes = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast/parcels`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        invoice: '261120-9001',
        recipientName: 'Mohammad Rakib',
        recipientPhone: '+8801712345678',
        recipientAddress: 'Mirpur Technical Training Center, Dhaka 1216',
        codAmountBdt: 1450,
        note: 'Deliver before 6 PM',
        itemDescription: 'Cotton Panjabi',
        deliveryType: 0,
      }),
    });
    assert.equal(singleRes.status, 201);
    const { dispatch } = (await singleRes.json()) as {
      dispatch: {
        id: string;
        consignmentId: string;
        trackingCode: string;
        recipientPhone: string;
        deliveryChargeBdt: number;
      };
    };
    assert.equal(dispatch.recipientPhone, '01712345678');
    assert.ok(dispatch.deliveryChargeBdt > 0);

    // 5. Bulk parcel booking (POST /parcels/bulk)
    const bulkRes = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast/parcels/bulk`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        items: [
          {
            invoice: '261120-9002',
            recipientName: 'Jariya Agro',
            recipientPhone: '01819876543',
            recipientAddress: 'Nimsar, Burichang, Cumilla 3500',
            codAmountBdt: 5200,
          },
          {
            invoice: '261120-9003',
            recipientName: 'Rifat Hasan',
            recipientPhone: '01911223344',
            recipientAddress: '2 No Gate, Nasirabad, Chattogram',
            codAmountBdt: 2650,
          },
        ],
      }),
    });
    assert.equal(bulkRes.status, 201);
    const bulkData = (await bulkRes.json()) as { count: number };
    assert.equal(bulkData.count, 2);

    // 6. Status lookup by Consignment ID (POST /status-check)
    const statusRes = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast/status-check`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ by: 'cid', value: dispatch.consignmentId }),
    });
    assert.equal(statusRes.status, 200);
    const statusData = (await statusRes.json()) as { ok: boolean; deliveryStatus: string };
    assert.equal(statusData.ok, true);
    assert.equal(statusData.deliveryStatus, 'in_review');

    // 7. Update consignment status + settlement (PATCH /dispatches/:id)
    const patchRes = await fetch(`${baseUrl}/api/v1/admin/couriers/dispatches/${dispatch.id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        status: 'delivered',
        settlementStatus: 'cleared',
        note: 'Confirmed delivered and settled',
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as {
      dispatch: { status: string; settlementStatus: string };
    };
    assert.equal(patched.dispatch.status, 'delivered');
    assert.equal(patched.dispatch.settlementStatus, 'cleared');

    // 8. Create Return Request + Sync Return Requests
    const retRes = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast/return-requests`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        consignmentId: dispatch.consignmentId,
        reason: 'Customer requested size exchange',
      }),
    });
    assert.equal(retRes.status, 201);
    const retSync = await fetch(
      `${baseUrl}/api/v1/admin/couriers/courier-steadfast/return-requests/sync`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    );
    assert.equal(retSync.status, 200);

    // 9. Payments Reconciliation Sync
    const payRes = await fetch(`${baseUrl}/api/v1/admin/couriers/courier-steadfast/payments/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(payRes.status, 200);
    const payData = (await payRes.json()) as { payments: Array<{ id: string }> };
    assert.ok(Array.isArray(payData.payments));

    // 10. Police Stations / Coverage Zones directory
    const zonesRes = await fetch(
      `${baseUrl}/api/v1/admin/couriers/courier-steadfast/police-stations`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    );
    assert.equal(zonesRes.status, 200);
    const zonesData = (await zonesRes.json()) as { stations: Array<{ district: string }> };
    assert.ok(zonesData.stations.length >= 10);

    // 11. Create & Update Pickup Request
    const pickupRes = await fetch(
      `${baseUrl}/api/v1/admin/couriers/courier-steadfast/pickup-requests`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          pickupAddress: 'Boxgonj Bazar, Nangalkot, Cumilla',
          contactName: 'BahariMart Dispatch',
          contactPhone: '01970447979',
          estimatedParcels: 18,
          preferredSlot: 'Today · 3:00 PM – 6:00 PM',
        }),
      }
    );
    assert.equal(pickupRes.status, 201);
    const { pickupRequest } = (await pickupRes.json()) as { pickupRequest: { id: string } };
    const pickupPatch = await fetch(
      `${baseUrl}/api/v1/admin/couriers/pickup-requests/${pickupRequest.id}`,
      {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ status: 'picked_up' }),
      }
    );
    assert.equal(pickupPatch.status, 200);
  } finally {
    await cleanup();
  }
});

test('Order list Send to Courier endpoint normalizes BD phone, prevents duplicate active bookings, and allows force re-dispatch', async () => {
  const { baseUrl, adminToken, store, cleanup } = await startTestServer();
  try {
    const authHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    };
    const prod = store.snapshot().products.find((p) => p.active && p.variants[0].stock > 2)!;
    const ordCreate = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: prod.id, variantId: prod.variants[0].id, quantity: 1 }],
        customerName: 'Send To Courier Tester',
        phone: '01788112244',
        division: 'Dhaka Metro',
        address: 'House 22, Uttara Sector 11',
        paymentMethod: 'COD',
      }),
    });
    assert.equal(ordCreate.status, 201);
    const { order: targetOrder } = (await ordCreate.json()) as {
      order: { id: string; orderNumber: string };
    };
    assert.ok(targetOrder);

    // 1. Initial Send to Courier creates numeric SteadFast consignment & updates sub-orders to SHIPPED
    const firstRes = await fetch(
      `${baseUrl}/api/v1/admin/couriers/courier-steadfast/dispatch`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ orderId: targetOrder.id }),
      }
    );
    assert.equal(firstRes.status, 201);
    const firstData = (await firstRes.json()) as {
      dispatch: {
        consignmentId: string;
        recipientPhone: string;
        deliveryChargeBdt: number;
        itemDescription?: string;
        status: string;
      };
    };
    assert.match(firstData.dispatch.consignmentId, /^32\d{7}$/);
    assert.match(firstData.dispatch.recipientPhone, /^01\d{9}$/);
    assert.ok(firstData.dispatch.deliveryChargeBdt > 0);
    assert.ok(firstData.dispatch.itemDescription && firstData.dispatch.itemDescription.length > 0);

    // 2. Second Send to Courier without force returns 409 duplicate guard
    const dupRes = await fetch(
      `${baseUrl}/api/v1/admin/couriers/courier-steadfast/dispatch`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ orderId: targetOrder.id }),
      }
    );
    assert.equal(dupRes.status, 409);

    // 3. Re-send with force: true succeeds and allocates a new consignment
    const forceRes = await fetch(
      `${baseUrl}/api/v1/admin/couriers/courier-steadfast/dispatch`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ orderId: targetOrder.id, force: true }),
      }
    );
    assert.equal(forceRes.status, 201);
    const forceData = (await forceRes.json()) as {
      dispatch: { consignmentId: string };
    };
    assert.notEqual(forceData.dispatch.consignmentId, firstData.dispatch.consignmentId);
  } finally {
    await cleanup();
  }
});


