import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultSystemSettings,
  HELP_ARTICLES,
  validateBackupSnapshot,
} from './contentAndSystem';

test('validateBackupSnapshot validates required collections and rejects malformed input', () => {
  const bad = validateBackupSnapshot({ hello: 'world' });
  assert.equal(bad.valid, false);

  const good = validateBackupSnapshot({
    version: 1,
    data: {
      products: [{ id: 'p1' }],
      sellers: [{ id: 's1' }],
      orders: [{ id: 'o1' }, { id: 'o2' }],
      customers: [{ id: 'c1' }],
    },
  });
  assert.equal(good.valid, true);
  assert.deepEqual(good.summary, { products: 1, orders: 2, customers: 1, sellers: 1 });
});

test('system settings & help KB provide valid defaults', () => {
  const sys = createDefaultSystemSettings();
  assert.equal(sys.general.currencyCode, 'BDT');
  assert.equal(sys.maintenance.enabled, false);
  assert.ok(HELP_ARTICLES.length >= 3);
});
