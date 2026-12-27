import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderTax,
  createDefaultRoles,
  createDefaultShippingZones,
  createDefaultTaxRules,
  generateLicenseKeyCode,
  hasPermission,
  resolveShippingZoneFee,
} from './financeAndAccess';

test('resolveShippingZoneFee applies dynamic zone fee and free delivery threshold', () => {
  const zones = createDefaultShippingZones();

  const dhakaSmall = resolveShippingZoneFee('Dhaka Metro', 600, zones);
  assert.equal(dhakaSmall.feeBdt, 60);
  assert.equal(dhakaSmall.freeDeliveryApplied, false);

  const dhakaFree = resolveShippingZoneFee('Dhaka Metro', 1600, zones);
  assert.equal(dhakaFree.feeBdt, 0);
  assert.equal(dhakaFree.freeDeliveryApplied, true);

  const sylhet = resolveShippingZoneFee('Sylhet', 800, zones);
  assert.equal(sylhet.feeBdt, 120);
  assert.equal(sylhet.freeDeliveryApplied, false);
});

test('calculateOrderTax skips exempt book rules and calculates exclusive VAT correctly', () => {
  const rules = createDefaultTaxRules();
  rules.push({
    id: 'tax-5-pct',
    name: 'Physical VAT 5%',
    ratePct: 5,
    appliesTo: 'physical',
    division: 'ALL',
    taxInclusive: false,
    enabled: true,
    createdAt: new Date().toISOString(),
  });

  const tax = calculateOrderTax(
    [
      { productType: 'physical', netAmountBdt: 1000 },
      { productType: 'book', netAmountBdt: 500 },
    ],
    'Dhaka Metro',
    rules
  );
  assert.equal(tax.taxAmountBdt, 50);
  assert.deepEqual(tax.appliedRuleNames, ['Physical VAT 5%']);
});

test('hasPermission enforces wildcard and granular RBAC checks', () => {
  const roles = createDefaultRoles();
  const superAdmin = roles.find((r) => r.id === 'role-super-admin')!;
  const fulfillment = roles.find((r) => r.id === 'role-fulfillment-ops')!;

  assert.equal(hasPermission(superAdmin.permissions, 'access.manage'), true);
  assert.equal(hasPermission(fulfillment.permissions, 'logistics.manage'), true);
  assert.equal(hasPermission(fulfillment.permissions, 'finance.manage'), false);
});

test('generateLicenseKeyCode produces structured non-empty key', () => {
  const key = generateLicenseKeyCode('BM');
  assert.match(key, /^BM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});
