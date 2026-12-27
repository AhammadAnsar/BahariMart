import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyBdAddress } from './bdAddress';
import {
  mergeAutofillIntoCheckoutForm,
  sanitizeBdAddressSelection,
  splitFullName,
} from './customerAutofill';
import { buildRoutePath, getRouteDocumentTitle, parseAppRoute } from './router';

test('splitFullName handles multi-word, single-word, and extra whitespace names cleanly', () => {
  assert.deepEqual(splitFullName('  Mahmudul   Hasan  '), {
    firstName: 'Mahmudul',
    lastName: 'Hasan',
  });
  assert.deepEqual(splitFullName('Md. Tariqul Islam Chowdhury'), {
    firstName: 'Md.',
    lastName: 'Tariqul Islam Chowdhury',
  });
  assert.deepEqual(splitFullName('Anika'), {
    firstName: 'Anika',
    lastName: '',
  });
  assert.deepEqual(splitFullName('   '), {
    firstName: '',
    lastName: '',
  });
});

test('sanitizeBdAddressSelection validates structured fields and rejects empty objects', () => {
  assert.equal(sanitizeBdAddressSelection(null), undefined);
  assert.equal(sanitizeBdAddressSelection({}), undefined);

  const sanitized = sanitizeBdAddressSelection({
    divisionId: 'div-dhaka',
    divisionName: 'Dhaka',
    divisionNameBn: 'ঢাকা',
    districtId: 'dist-dhaka',
    districtName: 'Dhaka',
    districtNameBn: 'ঢাকা',
    upazilaId: 'cc-dscc',
    upazilaName: 'Dhaka South City Corporation',
    upazilaNameBn: 'ঢাকা দক্ষিণ সিটি কর্পোরেশন',
    upazilaKind: 'city_corp',
    unionId: 'th-dhanmondi',
    unionName: 'Dhanmondi',
    unionNameBn: 'ধানমন্ডি',
    postOffice: 'Dhanmondi - 1205',
    village: 'Dhanmondi',
    houseName: 'House 18, Road 4',
    landmark: 'Beside Satmasjid Road',
  });

  assert.ok(sanitized);
  assert.equal(sanitized.upazilaKind, 'city_corp');
  assert.equal(sanitized.houseName, 'House 18, Road 4');
});

test('mergeAutofillIntoCheckoutForm populates name, email, division, and structured address while preserving typed phone', () => {
  const initial = {
    firstName: '',
    lastName: '',
    email: '',
    phone: '01715889900',
    bdAddress: createEmptyBdAddress(),
    division: 'Dhaka Metro' as const,
  };

  const merged = mergeAutofillIntoCheckoutForm(initial, {
    firstName: 'Mahmudul',
    lastName: 'Hasan',
    fullName: 'Mahmudul Hasan',
    email: 'mahmudul@example.com',
    division: 'Chattogram',
    address: 'House 12, Agrabad, Chattogram',
    bdAddress: {
      ...createEmptyBdAddress(),
      divisionId: '2',
      divisionName: 'Chattogram',
      divisionNameBn: 'চট্টগ্রাম',
      districtId: '15',
      districtName: 'Chattogram',
      districtNameBn: 'চট্টগ্রাম',
      upazilaId: 'cc-ccc',
      upazilaName: 'Chattogram City Corporation',
      upazilaNameBn: 'চট্টগ্রাম সিটি কর্পোরেশন',
      upazilaKind: 'city_corp',
      unionId: 'th-agrabad',
      unionName: 'Agrabad',
      unionNameBn: 'আগ্রাবাদ',
      postOffice: 'Agrabad - 4100',
      village: 'Agrabad',
      houseName: 'House 12, Road 2',
      landmark: 'Near World Trade Center',
    },
  });

  assert.equal(merged.phone, '01715889900');
  assert.equal(merged.firstName, 'Mahmudul');
  assert.equal(merged.lastName, 'Hasan');
  assert.equal(merged.email, 'mahmudul@example.com');
  assert.equal(merged.division, 'Chattogram');
  assert.equal(merged.bdAddress.unionName, 'Agrabad');
  assert.equal(merged.bdAddress.houseName, 'House 12, Road 2');
});

test('dedicated /shop route parses, builds, and formats bilingual titles cleanly', () => {
  assert.deepEqual(parseAppRoute('/shop'), { kind: 'shop' });
  assert.deepEqual(parseAppRoute('/catalog'), { kind: 'shop' });
  assert.deepEqual(parseAppRoute('/store'), { kind: 'shop' });
  assert.equal(buildRoutePath({ kind: 'shop' }), '/shop');
  assert.match(getRouteDocumentTitle({ kind: 'shop' }, 'bn'), /শপ/);
  assert.match(getRouteDocumentTitle({ kind: 'shop' }, 'en'), /Shop/);
});
