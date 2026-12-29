import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_DESTINATIONS,
  getVisibleAdminDestinations,
  hasAnyAdminPermission,
  resolveCanonicalAdminRoute,
} from './adminNavigation';
import { parseAppRoute, type AdminTabRoute } from './router';
import {
  createDefaultBrandingSettings,
  isValidHexColor,
  normalizeBrandingSettings,
  sanitizeBrandAssetUrl,
  sanitizeBrandSocialUrl,
} from './contentAndSystem';

const ALL_ADMIN_TABS: AdminTabRoute[] = [
  'dashboard',
  'analytics',
  'operations',
  'couriers',
  'invoices',
  'fraud-check',
  'products',
  'product-new',
  'categories',
  'brands',
  'tags',
  'attributes',
  'size-guides',
  'pim-hub',
  'migration',
  'customers',
  'reviews',
  'wishlists',
  'comments',
  'forms',
  'vendors',
  'finance',
  'marketing',
  'offers',
  'events',
  'studio',
  'pages',
  'posts',
  'media',
  'seo',
  'topics',
  'projects',
  'branding',
  'settings',
  'access',
  'integrations',
  'cron',
  'profile',
];

test('ADMIN_DESTINATIONS exposes strictly 9 canonical primary destinations', () => {
  assert.equal(ADMIN_DESTINATIONS.length, 9);
  const ids = ADMIN_DESTINATIONS.map((d) => d.id);
  assert.deepEqual(ids, [
    'dashboard',
    'orders',
    'catalog',
    'customers',
    'sellers',
    'finance',
    'marketing',
    'website',
    'settings',
  ]);
});

test('every AdminTabRoute resolves cleanly via resolveCanonicalAdminRoute', () => {
  for (const tab of ALL_ADMIN_TABS) {
    const resolved = resolveCanonicalAdminRoute(tab);
    assert.ok(resolved.destination, `Expected destination for tab ${tab}`);
    assert.ok(resolved.activeSubTab, `Expected activeSubTab for tab ${tab}`);
  }
});

test('legacy /wp-admin aliases parse safely to canonical AdminTabRoute destinations', () => {
  assert.deepEqual(parseAppRoute('/wp-admin/overview'), { kind: 'admin', tab: 'dashboard' });
  assert.deepEqual(parseAppRoute('/wp-admin/catalog'), { kind: 'admin', tab: 'products' });
  assert.deepEqual(parseAppRoute('/wp-admin/returns'), { kind: 'admin', tab: 'operations' });
  assert.deepEqual(parseAppRoute('/wp-admin/incomplete-checkouts'), { kind: 'admin', tab: 'operations' });
  assert.deepEqual(parseAppRoute('/wp-admin/sellers'), { kind: 'admin', tab: 'vendors' });
  assert.deepEqual(parseAppRoute('/wp-admin/website'), { kind: 'admin', tab: 'studio' });
  assert.deepEqual(parseAppRoute('/wp-admin/branding'), { kind: 'admin', tab: 'branding' });
  assert.deepEqual(parseAppRoute('/wp-admin/profile'), { kind: 'admin', tab: 'profile' });
  assert.deepEqual(parseAppRoute('/wp-admin/me'), { kind: 'admin', tab: 'profile' });
  assert.deepEqual(parseAppRoute('/wp-admin/account'), { kind: 'admin', tab: 'profile' });
});

test('permission-aware navigation filters destinations and sub-items accurately', () => {
  const superAdminVisible = getVisibleAdminDestinations(['*']);
  assert.equal(superAdminVisible.length, 9);

  const opsVisible = getVisibleAdminDestinations(['dashboard.view', 'logistics.manage']);
  const opsIds = opsVisible.map((d) => d.id);
  assert.ok(opsIds.includes('dashboard'), 'Dashboard should be visible with dashboard.view');
  assert.ok(opsIds.includes('orders'), 'Orders should be visible with logistics.manage');
  assert.ok(!opsIds.includes('finance'), 'Finance must be hidden without finance permission');
  assert.ok(!opsIds.includes('settings'), 'Settings must be hidden without settings/access permission');

  assert.equal(hasAnyAdminPermission(['commerce.read'], ['finance.manage']), false);
  assert.equal(hasAnyAdminPermission(['commerce.read'], ['commerce.read', 'commerce.write']), true);
  assert.equal(hasAnyAdminPermission(['*'], ['finance.manage']), true);
});

test('BrandingSettings validation strips unsafe SVG/JS URLs and enforces hex tokens', () => {
  assert.equal(isValidHexColor('#14532D'), true);
  assert.equal(isValidHexColor('#fff'), false);
  assert.equal(isValidHexColor('javascript:alert(1)'), false);

  assert.equal(sanitizeBrandAssetUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeBrandAssetUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(sanitizeBrandAssetUrl('https://cdn.example.com/logo.svg'), '');
  assert.equal(sanitizeBrandAssetUrl('/api/v1/public/media/asset-1'), '/api/v1/public/media/asset-1');
  assert.equal(sanitizeBrandAssetUrl('https://cdn.example.com/logo.png'), 'https://cdn.example.com/logo.png');

  assert.equal(sanitizeBrandSocialUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeBrandSocialUrl('https://facebook.com/baharimart'), 'https://facebook.com/baharimart');

  const defaults = createDefaultBrandingSettings();
  const normalized = normalizeBrandingSettings({
    storeNameEn: '  ArtisanMart BD  ',
    primaryColor: 'not-a-hex',
    accentColor: '#B45309',
    primaryLogoUrl: 'https://evil.example/logo.svg',
    faviconUrl: '/api/v1/public/media/fav-1',
    facebookUrl: 'javascript:evil()',
  });

  assert.equal(normalized.storeNameEn, 'ArtisanMart BD');
  assert.equal(normalized.primaryColor, defaults.primaryColor);
  assert.equal(normalized.accentColor, '#B45309');
  assert.equal(normalized.primaryLogoUrl, '');
  assert.equal(normalized.faviconUrl, '/api/v1/public/media/fav-1');
  assert.equal(normalized.facebookUrl, '');
});
