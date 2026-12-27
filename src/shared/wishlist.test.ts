import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatMobileDiscountBadge,
  isWishlistedId,
  normalizeWishlistIds,
  parseStoredWishlist,
  toggleWishlistId,
} from './wishlist';

test('normalizeWishlistIds deduplicates and ignores invalid entries', () => {
  assert.deepEqual(
    normalizeWishlistIds(['prod-1', '', '  ', 123, 'prod-2', 'prod-1', null]),
    ['prod-1', 'prod-2']
  );
  assert.deepEqual(normalizeWishlistIds('not-an-array'), []);
});

test('toggleWishlistId prepends new IDs and removes existing IDs', () => {
  const added = toggleWishlistId(['p1'], 'p2');
  assert.deepEqual(added, ['p2', 'p1']);
  assert.equal(isWishlistedId(added, 'p2'), true);

  const removed = toggleWishlistId(added, 'p1');
  assert.deepEqual(removed, ['p2']);
  assert.equal(isWishlistedId(removed, 'p1'), false);
});

test('parseStoredWishlist handles malformed JSON safely', () => {
  assert.deepEqual(parseStoredWishlist(null), []);
  assert.deepEqual(parseStoredWishlist('{bad json'), []);
  assert.deepEqual(parseStoredWishlist('["a","b","a"]'), ['a', 'b']);
});

test('formatMobileDiscountBadge formats clean bilingual percentage tags', () => {
  assert.equal(formatMobileDiscountBadge(136, 172, 'en'), '21% OFF');
  assert.equal(formatMobileDiscountBadge(136, 172, 'bn'), '২১% ছাড়');
  assert.equal(formatMobileDiscountBadge(200, 200, 'en'), null);
  assert.equal(formatMobileDiscountBadge(200, undefined, 'bn'), null);
});
