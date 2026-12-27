import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultStudioState,
  publishStudioDraft,
  restoreStudioVersion,
  sanitizeStudioConfig,
} from './storefrontStudio';

test('publishStudioDraft promotes draft to published and records version history', () => {
  const initial = createDefaultStudioState();
  initial.draft.colors.primary = '#0F172A';
  initial.draft.header.promoTextEn = 'Updated Promo';

  const next = publishStudioDraft(initial, 'Admin', 'Hero Refresh');
  assert.equal(next.published.colors.primary, '#0F172A');
  assert.equal(next.published.header.promoTextEn, 'Updated Promo');
  assert.equal(next.versions.length, 2);
  assert.equal(next.versions[0].label, 'Hero Refresh');
});

test('restoreStudioVersion restores target snapshot into draft without mutating published', () => {
  const s1 = createDefaultStudioState();
  const initialVerId = s1.versions[0].id;
  s1.draft.colors.primary = '#DC2626';
  const s2 = publishStudioDraft(s1, 'Admin', 'Red Theme');

  const restored = restoreStudioVersion(s2, initialVerId);
  assert.ok(restored);
  assert.equal(restored.draft.colors.primary, '#1E3A5F');
  assert.equal(restored.published.colors.primary, '#DC2626');
});

test('sanitizeStudioConfig rejects invalid hex color codes safely', () => {
  const s = createDefaultStudioState();
  const sanitized = sanitizeStudioConfig(
    { colors: { ...s.draft.colors, primary: 'javascript:alert(1)' } },
    s.draft
  );
  assert.equal(sanitized.colors.primary, s.draft.colors.primary);
});
