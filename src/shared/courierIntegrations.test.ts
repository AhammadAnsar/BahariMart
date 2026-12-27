import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCourierWebhookPath,
  buildCourierWebhookUrl,
  buildDefaultCourierInvoiceSettings,
  buildInitialBangladeshCouriers,
  mapSteadfastWebhookStatusToFulfillment,
  maskSecretValue,
  sanitizeCourierForClient,
  validateCourierInvoiceSettingsInput,
  validateCourierUpdateRequirements,
  validateOutboundCourierUrl,
} from './courierIntegrations';

test('buildInitialBangladeshCouriers seeds SteadFast first plus top 5 BD couriers', () => {
  const couriers = buildInitialBangladeshCouriers('2026-12-13T10:00:00.000Z');
  assert.equal(couriers.length, 6);
  assert.equal(couriers[0].slug, 'steadfast');
  assert.equal(couriers[0].name, 'SteadFast Courier');
  assert.deepEqual(
    couriers.map((c) => c.providerType),
    ['steadfast', 'pathao', 'redx', 'paperfly', 'ecourier', 'sundarban']
  );
  assert.equal(couriers[0].sendCustomerNotes, true);
  assert.equal(couriers[0].lastSignalReceivedAt, null);
});

test('buildDefaultCourierInvoiceSettings matches BahariMart defaults', () => {
  const settings = buildDefaultCourierInvoiceSettings('2026-12-13T10:00:00.000Z');
  assert.equal(settings.businessName, 'BahariMart');
  assert.equal(settings.businessAddress, 'Boxgonj Bazar, Nangalkot, Cumilla');
  assert.equal(settings.businessEmail, 'baharimart.sales@gmail.com');
  assert.equal(settings.businessNumber, '01970447979');
  assert.equal(settings.businessLogoUrl, null);
});

test('buildCourierWebhookUrl uses exact SteadFast wp-json path and standard slug path for others', () => {
  assert.equal(
    buildCourierWebhookPath({ slug: 'steadfast', providerType: 'steadfast' }),
    '/wp-json/stdf-api/v1/webhook'
  );
  assert.equal(
    buildCourierWebhookUrl('https://baharimart.com/', {
      slug: 'steadfast',
      providerType: 'steadfast',
    }),
    'https://baharimart.com/wp-json/stdf-api/v1/webhook'
  );
  assert.equal(
    buildCourierWebhookUrl('https://baharimart.com', {
      slug: 'pathao',
      providerType: 'pathao',
    }),
    'https://baharimart.com/api/v1/webhooks/courier/pathao'
  );
});

test('maskSecretValue hides raw credentials while preserving suffix hint', () => {
  assert.equal(maskSecretValue(''), '');
  assert.equal(maskSecretValue('12345'), '••••••••');
  assert.equal(maskSecretValue('stdf_live_secret_9876'), 'stdf••••••••9876');
  assert.ok(!maskSecretValue('stdf_live_secret_9876').includes('live_secret'));
});

test('sanitizeCourierForClient strips raw secrets and honors env overrides', () => {
  const [steadfast] = buildInitialBangladeshCouriers('2026-12-13T10:00:00.000Z');
  steadfast.credentials.apiKey = 'stored_api_key_1111';
  steadfast.credentials.secretKey = 'stored_secret_key_2222';
  steadfast.credentials.webhookSecretToken = 'wh_token_3333';

  const sanitized = sanitizeCourierForClient(steadfast, {
    apiKey: 'env_api_key_9999',
  });

  assert.equal(sanitized.hasApiKey, true);
  assert.equal(sanitized.apiKeyEnvManaged, true);
  assert.equal(sanitized.apiKeyMasked, 'env_••••••••9999');
  assert.equal(sanitized.hasSecretKey, true);
  assert.equal(sanitized.secretKeyEnvManaged, false);
  assert.equal(sanitized.secretKeyMasked, 'stor••••••••2222');
  assert.equal(sanitized.hasWebhookSecretToken, true);
  assert.equal(sanitized.webhookSecretTokenMasked, 'wh_t••••••••3333');
  assert.equal('credentials' in sanitized, false);
});

test('validateOutboundCourierUrl enforces SSRF allowlist and blocks private/IP targets', () => {
  const okSteadfast = validateOutboundCourierUrl('https://portal.packzy.com/api/v1/', 'steadfast');
  assert.equal(okSteadfast.valid, true);
  if (okSteadfast.valid) {
    assert.equal(okSteadfast.normalizedUrl, 'https://portal.packzy.com/api/v1');
  }

  assert.equal(
    validateOutboundCourierUrl('http://portal.packzy.com/api/v1', 'steadfast').valid,
    false
  );
  assert.equal(
    validateOutboundCourierUrl('https://evil.example.com/api/v1', 'steadfast').valid,
    false
  );
  assert.equal(
    validateOutboundCourierUrl('https://169.254.169.254/latest/meta-data', 'custom').valid,
    false
  );
  assert.equal(
    validateOutboundCourierUrl('https://127.0.0.1/api', 'custom').valid,
    false
  );
  assert.equal(
    validateOutboundCourierUrl('https://localhost/api', 'custom').valid,
    false
  );
  assert.equal(
    validateOutboundCourierUrl('https://api.mybdcourier.com.bd/v1', 'custom').valid,
    true
  );
});

test('mapSteadfastWebhookStatusToFulfillment maps courier events to SubOrder statuses', () => {
  assert.equal(mapSteadfastWebhookStatusToFulfillment('delivered'), 'DELIVERED');
  assert.equal(mapSteadfastWebhookStatusToFulfillment('partial_delivered'), 'DELIVERED');
  assert.equal(mapSteadfastWebhookStatusToFulfillment('in_review'), 'SHIPPED');
  assert.equal(mapSteadfastWebhookStatusToFulfillment('pending'), 'PACKED');
  assert.equal(mapSteadfastWebhookStatusToFulfillment('cancelled'), 'CANCELLED');
  assert.equal(mapSteadfastWebhookStatusToFulfillment('unknown'), null);
});

test('validateCourierUpdateRequirements requires API & Secret keys when enabling SteadFast', () => {
  const blocked = validateCourierUpdateRequirements({
    providerType: 'steadfast',
    enabled: true,
    hasEffectiveApiKey: false,
    hasEffectiveSecretKey: false,
  });
  assert.equal(blocked.valid, false);
  if (!blocked.valid) {
    assert.ok(blocked.fieldErrors.apiKey);
    assert.ok(blocked.fieldErrors.secretKey);
  }

  const allowedDisabled = validateCourierUpdateRequirements({
    providerType: 'steadfast',
    enabled: false,
    hasEffectiveApiKey: false,
    hasEffectiveSecretKey: false,
  });
  assert.equal(allowedDisabled.valid, true);
});

test('validateCourierInvoiceSettingsInput catches missing or invalid business fields', () => {
  const valid = validateCourierInvoiceSettingsInput({
    businessName: 'BahariMart',
    businessAddress: 'Boxgonj Bazar, Nangalkot, Cumilla',
    businessEmail: 'baharimart.sales@gmail.com',
    businessNumber: '01970447979',
  });
  assert.equal(valid.valid, true);

  const invalid = validateCourierInvoiceSettingsInput({
    businessName: '',
    businessAddress: 'BD',
    businessEmail: 'bad-email',
    businessNumber: '123',
  });
  assert.equal(invalid.valid, false);
  if (!invalid.valid) {
    assert.ok(invalid.fieldErrors.businessName);
    assert.ok(invalid.fieldErrors.businessAddress);
    assert.ok(invalid.fieldErrors.businessEmail);
    assert.ok(invalid.fieldErrors.businessNumber);
  }
});
