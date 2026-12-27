import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCurrencyBdt,
  formatDateLocalized,
  formatNumber,
  formatPaddedNumber,
  formatPercent,
  localizeBrandName,
  localizeCtaText,
  localizeDigits,
  localizeFileFormat,
  localizeFileSizeMb,
  localizeLocationText,
  localizePaymentLabel,
  localizeSellerName,
  localizeTextPreservingCodes,
  toBengaliDigits,
  toEnglishDigits,
} from './localeFormat';

test('converts digits cleanly between Bengali and English', () => {
  assert.equal(toBengaliDigits('01970447979'), '০১৯৭০৪৪৭৯৭৯');
  assert.equal(toEnglishDigits('০১৯৭০৪৪৭৯৭৯'), '01970447979');
  assert.equal(localizeDigits('Order #2026', 'bn'), 'Order #২০২৬');
  assert.equal(localizeDigits('৳১,৫০০', 'en'), '৳1,500');
  assert.equal(
    localizeTextPreservingCodes('৳1,000+ অর্ডারে BAHARI100 কোডে ৳100 ছাড়!', 'bn'),
    '৳১,০০০+ অর্ডারে BAHARI100 কোডে ৳১০০ ছাড়!'
  );
  assert.equal(
    localizeTextPreservingCodes('Save ৳১০০ with promo code BAHARI100', 'en'),
    'Save ৳100 with promo code BAHARI100'
  );
});

test('formats numbers, percentages, padded counters, and BDT currency by language', () => {
  assert.equal(formatNumber(1490, 'bn'), '১,৪৯০');
  assert.equal(formatNumber(1490, 'en'), '1,490');
  assert.equal(formatCurrencyBdt(1350, 'bn'), '৳১,৩৫০');
  assert.equal(formatCurrencyBdt(1350, 'en'), '৳1,350');
  assert.equal(formatCurrencyBdt(-100, 'bn'), '-৳১০০');
  assert.equal(formatPercent(15, 'bn'), '১৫%');
  assert.equal(formatPercent(15, 'en'), '15%');
  assert.equal(formatPaddedNumber(4, 'bn'), '০৪');
  assert.equal(formatPaddedNumber(4, 'en'), '04');
});

test('localizes seller names, cities, dates, payments, and digital metadata', () => {
  assert.equal(localizeSellerName('Dhaka Naturals', undefined, 'bn'), 'ঢাকা ন্যাচারালস');
  assert.equal(localizeSellerName('Dhaka Naturals', 'ঢাকা ন্যাচারালস', 'en'), 'Dhaka Naturals');
  assert.equal(localizeLocationText('Dhaka, Bangladesh', 'bn'), 'ঢাকা, বাংলাদেশ');
  assert.equal(localizeLocationText('Sreemangal, Sylhet', 'bn'), 'শ্রীমঙ্গল, সিলেট');
  assert.equal(localizePaymentLabel('bKash', 'bn'), 'বিকাশ');
  assert.equal(localizePaymentLabel('COD', 'en'), 'Cash on Delivery');
  assert.equal(localizeFileFormat('DOCX (Editable) + PDF', 'bn'), 'ওয়ার্ড (এডিটেবল) ও পিডিএফ');
  assert.equal(localizeFileSizeMb(3.8, 'bn'), '৩.৮ এমবি');
  assert.equal(localizeFileSizeMb(3.8, 'en'), '3.8 MB');
  assert.equal(localizeCtaText('View Offers', 'bn'), 'অফার দেখুন');
  assert.equal(localizeBrandName('bn'), 'বাহারি-মার্ট');
  assert.equal(localizeBrandName('en'), 'BahariMart');

  const bnDate = formatDateLocalized('2026-12-20T10:30:00Z', 'bn');
  assert.match(bnDate, /২০২৬/);
  assert.equal(/[0-9]/.test(bnDate), false);

  const enDate = formatDateLocalized('2026-12-20T10:30:00Z', 'en');
  assert.match(enDate, /2026/);
  assert.equal(/[০-৯]/.test(enDate), false);
});
