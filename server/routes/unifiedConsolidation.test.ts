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
import { hashPasswordScrypt, signSessionToken } from '../auth/security';
import { normalizeBrandingSettings } from '../../src/shared/contentAndSystem';

// Valid 1x1 transparent PNG
const TINY_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

async function startConsolidationTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baharimart-consolidation-test-'));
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

  app.get('/manifest.webmanifest', (_req, res) => {
    const db = store.snapshot();
    const branding = normalizeBrandingSettings(db.systemSettings?.branding);
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.json({
      name: branding.storeNameEn,
      short_name: branding.storeNameEn.slice(0, 16),
      theme_color: branding.primaryColor,
      background_color: branding.backgroundColor,
    });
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
    permissions: ['*'],
    mfaVerified: true,
    jti: 'jti-super-admin-1',
  });
  store.sql.createUserSession({
    jti: 'jti-super-admin-1',
    actorType: 'ADMIN',
    actorId: 'super-admin',
    mfaVerified: true,
    ip: '127.0.0.1',
    userAgent: 'node-test',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    createdAt: new Date().toISOString(),
  });

  const cleanup = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      store.close();
    } catch {
      // ignore
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  return { baseUrl, store, adminToken, cleanup };
}

test('Centralized Branding updates propagate to public studio, manifest, and reset cleanly', async () => {
  const { baseUrl, adminToken, cleanup } = await startConsolidationTestServer();
  try {
    const putRes = await fetch(`${baseUrl}/api/v1/admin/branding`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        storeNameEn: 'Dhaka Craft House',
        storeNameBn: 'ঢাকা ক্র্যাফট হাউস',
        taglineEn: 'Curated Artisan Goods',
        primaryColor: '#1E3A5F',
        accentColor: '#B45309',
        primaryLogoUrl: 'https://cdn.example.com/invalid.svg',
      }),
    });
    assert.equal(putRes.status, 200);
    const putJson = (await putRes.json()) as {
      branding: { storeNameEn: string; primaryColor: string; primaryLogoUrl: string };
    };
    assert.equal(putJson.branding.storeNameEn, 'Dhaka Craft House');
    assert.equal(putJson.branding.primaryColor, '#1E3A5F');
    assert.equal(putJson.branding.primaryLogoUrl, '', 'SVG logo URL must be stripped');

    // Public studio endpoint propagates canonical branding
    const studioRes = await fetch(`${baseUrl}/api/v1/public/studio`);
    assert.equal(studioRes.status, 200);
    const studioJson = (await studioRes.json()) as {
      branding: { storeNameEn: string; primaryColor: string };
    };
    assert.equal(studioJson.branding.storeNameEn, 'Dhaka Craft House');
    assert.equal(studioJson.branding.primaryColor, '#1E3A5F');

    // Dynamic web manifest reflects canonical branding
    const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200);
    const manifestJson = (await manifestRes.json()) as { name: string; theme_color: string };
    assert.equal(manifestJson.name, 'Dhaka Craft House');
    assert.equal(manifestJson.theme_color, '#1E3A5F');

    // Reset branding restores defaults
    const resetRes = await fetch(`${baseUrl}/api/v1/admin/branding/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(resetRes.status, 200);
    const resetJson = (await resetRes.json()) as { branding: { storeNameEn: string } };
    assert.equal(resetJson.branding.storeNameEn, 'BahariMart');
  } finally {
    await cleanup();
  }
});

test('Personal Profile isolates Staff A vs Staff B, blocks self-escalation, enforces reauth, and blocks cross-session revocation', async () => {
  const { baseUrl, store, cleanup } = await startConsolidationTestServer();
  try {
    const passA = 'StaffAlpha#2026!';
    const passB = 'StaffBeta#2026!';
    const nowIso = new Date().toISOString();

    let restrictedRoleId = 'role-operations';
    let restrictedRolePerms: string[] = ['dashboard.view', 'commerce.read'];
    store.mutate((draft) => {
      const restrictedRole = draft.roles.find((r) => !r.permissions.includes('*'));
      if (restrictedRole) {
        restrictedRoleId = restrictedRole.id;
        restrictedRolePerms = [...restrictedRole.permissions];
      } else {
        draft.roles.push({
          id: restrictedRoleId,
          name: 'Operations Staff',
          description: 'Restricted ops role',
          permissions: ['dashboard.view', 'commerce.read'],
          isSystem: false,
          createdAt: nowIso,
        });
      }
      draft.staffUsers.push(
        {
          id: 'staff-alpha',
          name: 'Alpha Manager',
          email: 'alpha@baharimart.com',
          phone: '01711000001',
          roleId: restrictedRoleId,
          status: 'ACTIVE',
          lastLoginAt: null,
          createdAt: nowIso,
        },
        {
          id: 'staff-beta',
          name: 'Beta Support',
          email: 'beta@baharimart.com',
          phone: '01711000002',
          roleId: restrictedRoleId,
          status: 'ACTIVE',
          lastLoginAt: null,
          createdAt: nowIso,
        }
      );
      draft.staffCredentials.push(
        {
          staffId: 'staff-alpha',
          email: 'alpha@baharimart.com',
          passwordHash: hashPasswordScrypt(passA),
        },
        {
          staffId: 'staff-beta',
          email: 'beta@baharimart.com',
          passwordHash: hashPasswordScrypt(passB),
        }
      );
    });

    const tokenA = signSessionToken({
      role: 'ADMIN',
      staffId: 'staff-alpha',
      staffName: 'Alpha Manager',
      roleId: restrictedRoleId,
      email: 'alpha@baharimart.com',
      permissions: restrictedRolePerms,
      jti: 'jti-staff-a-1',
    });
    const tokenB = signSessionToken({
      role: 'ADMIN',
      staffId: 'staff-beta',
      staffName: 'Beta Support',
      roleId: restrictedRoleId,
      email: 'beta@baharimart.com',
      permissions: restrictedRolePerms,
      jti: 'jti-staff-b-1',
    });

    store.sql.createUserSession({
      jti: 'jti-staff-a-1',
      actorType: 'STAFF',
      actorId: 'staff-alpha',
      mfaVerified: false,
      ip: '127.0.0.1',
      userAgent: 'agent-a',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      createdAt: nowIso,
    });
    store.sql.createUserSession({
      jti: 'jti-staff-b-1',
      actorType: 'STAFF',
      actorId: 'staff-beta',
      mfaVerified: false,
      ip: '127.0.0.1',
      userAgent: 'agent-b',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      createdAt: nowIso,
    });

    // Staff A attempting to inject roleId/permissions escalation MUST be rejected (strict Zod schema)
    const escalatedA = await fetch(`${baseUrl}/api/v1/admin/me/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        displayName: 'Alpha Escalated',
        roleId: 'role-super-admin',
        permissions: ['*'],
      }),
    });
    assert.equal(escalatedA.status, 400, 'Mass-assignment escalation fields must be rejected with 400');

    // Clean personal profile update succeeds and preserves original role permissions
    const updateA = await fetch(`${baseUrl}/api/v1/admin/me/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        displayName: 'Alpha Renamed',
        phone: '01799887766',
        locale: 'en',
      }),
    });
    assert.equal(updateA.status, 200);
    const updateAJson = (await updateA.json()) as {
      profile: { actorId: string; displayName: string; permissions: string[] };
    };
    assert.equal(updateAJson.profile.actorId, 'staff-alpha');
    assert.equal(updateAJson.profile.displayName, 'Alpha Renamed');
    assert.deepEqual(
      updateAJson.profile.permissions,
      restrictedRolePerms,
      'Original restricted staff permissions must remain unchanged'
    );
    assert.ok(!updateAJson.profile.permissions.includes('*'), 'Staff must not hold wildcard permission');

    // Staff B profile remains completely untouched
    const getB = await fetch(`${baseUrl}/api/v1/admin/me/profile`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(getB.status, 200);
    const getBJson = (await getB.json()) as { profile: { displayName: string } };
    assert.equal(getBJson.profile.displayName, 'Beta Support');

    // Staff A cannot revoke Staff B's session
    const crossRevoke = await fetch(`${baseUrl}/api/v1/admin/me/sessions/jti-staff-b-1`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(crossRevoke.status, 404, 'Cross-actor session revocation must fail');

    // Password change rejects wrong current password
    const badPass = await fetch(`${baseUrl}/api/v1/admin/me/password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        currentPassword: 'WrongPassword123!',
        newPassword: 'NewStrongPassword#2026',
      }),
    });
    assert.equal(badPass.status, 401);

    // Password change succeeds with valid current password
    const goodPass = await fetch(`${baseUrl}/api/v1/admin/me/password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        currentPassword: passA,
        newPassword: 'NewStrongPassword#2026',
      }),
    });
    assert.equal(goodPass.status, 200);
  } finally {
    await cleanup();
  }
});

test('Central Media Reference Protection returns 409 Conflict when asset is attached to avatar, then 200 once detached', async () => {
  const { baseUrl, adminToken, cleanup } = await startConsolidationTestServer();
  try {
    const avatarRes = await fetch(`${baseUrl}/api/v1/admin/me/avatar`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        fileName: 'admin-avatar.png',
        dataBase64: TINY_PNG_BASE64,
      }),
    });
    assert.equal(avatarRes.status, 201);
    const avatarJson = (await avatarRes.json()) as {
      profile: { avatarMediaId: string | null; avatarUrl: string };
    };
    assert.ok(avatarJson.profile.avatarMediaId, 'Avatar should link to a media asset ID');
    const mediaId = avatarJson.profile.avatarMediaId!;

    // Attempting to delete referenced media asset MUST return 409 Conflict
    const conflictRes = await fetch(`${baseUrl}/api/v1/admin/media/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(conflictRes.status, 409);
    const conflictJson = (await conflictRes.json()) as {
      error: string;
      references: Array<{ entityType: string; entityId: string }>;
    };
    assert.ok(Array.isArray(conflictJson.references) && conflictJson.references.length >= 1);
    assert.equal(conflictJson.references[0].entityType, 'ADMIN_PROFILE');

    // Detach avatar via DELETE /admin/me/avatar
    const detachRes = await fetch(`${baseUrl}/api/v1/admin/me/avatar`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(detachRes.status, 200);

    // Now deleting the unreferenced media asset succeeds with 200
    const deleteRes = await fetch(`${baseUrl}/api/v1/admin/media/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(deleteRes.status, 200);
  } finally {
    await cleanup();
  }
});

test('Unified Product Editor PUT preserves multi-variant inventory and blocks removal of reserved variants', async () => {
  const { baseUrl, store, adminToken, cleanup } = await startConsolidationTestServer();
  try {
    const db = store.snapshot();
    const product = db.products.find((p) => p.variants.length >= 2) || db.products[0];
    assert.ok(product, 'Seed catalog must contain at least one product');

    store.mutate((draft) => {
      const target = draft.products.find((p) => p.id === product.id)!;
      if (target.variants.length < 2) {
        target.variants.push({
          ...target.variants[0],
          id: `${target.id}-var-2`,
          sku: `${target.variants[0].sku}-V2`,
          labelEn: 'Large Pack',
          labelBn: 'বড় প্যাক',
          stock: 15,
          reservedStock: 2,
        });
      } else {
        target.variants[1].stock = Math.max(10, target.variants[1].stock);
        target.variants[1].reservedStock = 2;
      }
    });

    const refreshed = store.snapshot().products.find((p) => p.id === product.id)!;
    const v0 = refreshed.variants[0];
    const v1 = refreshed.variants[1];

    // Trying to drop v1 (which has reservedStock = 2) MUST be blocked with 409
    const dropRes = await fetch(`${baseUrl}/api/v1/admin/products/${encodeURIComponent(product.id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        titleEn: refreshed.titleEn,
        variants: [{ id: v0.id, sku: v0.sku, labelEn: v0.labelEn, priceBdt: v0.priceBdt, stock: v0.stock }],
      }),
    });
    assert.equal(dropRes.status, 409, 'Deleting variant with reservedStock > 0 must be blocked');

    // Updating both variants preserves IDs, SKUs, and reservedStock while adding a 3rd variant
    const updateRes = await fetch(`${baseUrl}/api/v1/admin/products/${encodeURIComponent(product.id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        titleEn: `${refreshed.titleEn} (Unified)`,
        variants: [
          { id: v0.id, sku: v0.sku, labelEn: v0.labelEn, priceBdt: v0.priceBdt + 10, stock: v0.stock },
          { id: v1.id, sku: v1.sku, labelEn: v1.labelEn, priceBdt: v1.priceBdt + 20, stock: v1.stock },
          { sku: `${v0.sku}-NEW3`, labelEn: 'Gift Box', labelBn: 'গিফট বক্স', priceBdt: 990, stock: 12 },
        ],
      }),
    });
    assert.equal(updateRes.status, 200);
    const updatedJson = (await updateRes.json()) as { product: typeof refreshed };
    assert.equal(updatedJson.product.variants.length, 3);
    assert.equal(updatedJson.product.variants[0].id, v0.id);
    assert.equal(updatedJson.product.variants[1].id, v1.id);
    assert.equal(updatedJson.product.variants[1].reservedStock, 2, 'reservedStock must be preserved');
    assert.equal(updatedJson.product.variants[2].sku, `${v0.sku}-NEW3`);
  } finally {
    await cleanup();
  }
});

test('Server-backed Admin Global Search and Idempotent Consolidation Migration work end-to-end', async () => {
  const { baseUrl, store, adminToken, cleanup } = await startConsolidationTestServer();
  try {
    const firstProduct = store.snapshot().products[0];
    assert.ok(firstProduct);

    const searchRes = await fetch(
      `${baseUrl}/api/v1/admin/search?q=${encodeURIComponent(firstProduct.variants[0].sku)}`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as {
      products: Array<{ id: string; sku: string }>;
    };
    assert.ok(
      searchJson.products.some((p) => p.id === firstProduct.id),
      'Global search must find product by SKU'
    );

    const dryRes = await fetch(`${baseUrl}/api/v1/admin/consolidation/migrate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ dryRun: true }),
    });
    assert.equal(dryRes.status, 200);
    const dryJson = (await dryRes.json()) as {
      dryRun: boolean;
      summary: { attributes: { legacyTotal: number; migrated: number } };
    };
    assert.equal(dryJson.dryRun, true);
    assert.equal(typeof dryJson.summary.attributes.legacyTotal, 'number');

    const commitRes = await fetch(`${baseUrl}/api/v1/admin/consolidation/migrate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ dryRun: false }),
    });
    assert.equal(commitRes.status, 200);

    const repeatRes = await fetch(`${baseUrl}/api/v1/admin/consolidation/migrate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ dryRun: false }),
    });
    assert.equal(repeatRes.status, 200);
    const repeatJson = (await repeatRes.json()) as {
      summary: { attributes: { migrated: number }; promotions: { migrated: number }; redirects: { migrated: number } };
    };
    assert.equal(repeatJson.summary.attributes.migrated, 0, 'Repeated migration must be idempotent');
    assert.equal(repeatJson.summary.promotions.migrated, 0, 'Repeated migration must be idempotent');
    assert.equal(repeatJson.summary.redirects.migrated, 0, 'Repeated migration must be idempotent');
  } finally {
    await cleanup();
  }
});

test('Newly created 0-product categories appear immediately in GET /api/v1/catalog/categories and disappear when deleted', async () => {
  const { baseUrl, adminToken, cleanup } = await startConsolidationTestServer();
  try {
    const createRes = await fetch(`${baseUrl}/api/v1/admin/categories`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        nameEn: 'Organic Spices',
        nameBn: 'খাঁটি মসলা',
        slug: 'organic-spices',
        imageUrl: 'https://example.com/spices.jpg',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { category: { id: string; slug: string } };
    assert.equal(created.category.slug, 'organic-spices');

    const publicRes = await fetch(`${baseUrl}/api/v1/catalog/categories`);
    assert.equal(publicRes.status, 200);
    const publicJson = (await publicRes.json()) as {
      categories: Array<{
        id: string;
        slug: string;
        nameEn: string;
        nameBn: string;
        count: number;
        imageUrl: string | null;
      }>;
    };
    const found = publicJson.categories.find((c) => c.slug === 'organic-spices');
    assert.ok(found, 'Newly created 0-product category must appear in public /api/v1/catalog/categories');
    assert.equal(found.nameEn, 'Organic Spices');
    assert.equal(found.nameBn, 'খাঁটি মসলা');
    assert.equal(found.count, 0);
    assert.equal(found.imageUrl, 'https://example.com/spices.jpg');

    const delRes = await fetch(`${baseUrl}/api/v1/admin/categories/${encodeURIComponent(created.category.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delRes.status, 200);

    const afterDelRes = await fetch(`${baseUrl}/api/v1/catalog/categories`);
    const afterDelJson = (await afterDelRes.json()) as { categories: Array<{ slug: string }> };
    assert.ok(
      !afterDelJson.categories.some((c) => c.slug === 'organic-spices'),
      'Deleted category must no longer appear in public /api/v1/catalog/categories'
    );
  } finally {
    await cleanup();
  }
});

