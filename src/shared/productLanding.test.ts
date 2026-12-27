import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductRecord } from './commerce';
import {
  extractSafeVideoEmbedUrl,
  formatFaqLines,
  formatFeatureLines,
  formatSpecsLines,
  normalizeProductPageLayout,
  parseFaqLines,
  parseFeatureLines,
  parseSpecsLines,
  resolveProductLandingViewModel,
  sanitizeProductLandingConfig,
  sanitizeSafeUrl,
} from './productLanding';

const sampleProduct: ProductRecord = {
  id: 'prod-uv-test',
  slug: 'uv-insect-killer',
  sellerId: 'seller-1',
  sellerName: 'BahariMart Official',
  productType: 'physical',
  pageLayout: 'landing',
  categorySlug: 'electronics-care',
  categoryEn: 'Electronics & Care',
  categoryBn: 'ইলেকট্রনিক্স ও কেয়ার',
  titleEn: 'Heavy-Duty UV Insect Killer',
  titleBn: 'হেভি-ডিউটি UV মশা ও পোকামাকড় নিধন মেশিন',
  subtitleEn: '365nm UV Tube · Chemical-Free Protection',
  subtitleBn: '৩৬৫ nm UV টিউব · ১০০% কেমিক্যাল-ফ্রি সমাধান',
  descriptionEn: 'Safe aluminum alloy UV mosquito and fly trap for homes and offices.',
  descriptionBn: 'বাসা, অফিস ও দোকানের জন্য নিরাপদ অ্যালুমিনিয়াম বডি UV মেশিন।',
  originEn: 'Dhaka, Bangladesh',
  originBn: 'ঢাকা, বাংলাদেশ',
  imageUrl: '/assets/uv-lamp.jpg',
  plateKind: 'default',
  keywords: ['uv', 'mosquito'],
  featuredRank: 1,
  active: true,
  variants: [
    {
      id: 'var-20w',
      sku: 'UV-20W',
      labelEn: '20W Standard',
      labelBn: '২০ ওয়াট স্ট্যান্ডার্ড',
      priceBdt: 1450,
      compareAtBdt: 1950,
      stock: 25,
      reservedStock: 0,
      weightGrams: 1100,
    },
  ],
  createdAt: '2026-01-01T00:00:00.000Z',
};

test('normalizeProductPageLayout defaults unknown values to standard', () => {
  assert.equal(normalizeProductPageLayout('landing'), 'landing');
  assert.equal(normalizeProductPageLayout('standard'), 'standard');
  assert.equal(normalizeProductPageLayout(undefined), 'standard');
  assert.equal(normalizeProductPageLayout('custom-invalid'), 'standard');
});

test('sanitizeSafeUrl permits safe http(s) and relative paths and rejects dangerous schemes', () => {
  assert.equal(sanitizeSafeUrl('https://baharimart.com/img.png'), 'https://baharimart.com/img.png');
  assert.equal(sanitizeSafeUrl('/assets/photo.png'), '/assets/photo.png');
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>'), undefined);
  assert.equal(sanitizeSafeUrl('//evil.example/a.png'), undefined);
});

test('extractSafeVideoEmbedUrl converts valid YouTube URLs to nocookie embed URLs', () => {
  assert.equal(
    extractSafeVideoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0'
  );
  assert.equal(
    extractSafeVideoEmbedUrl('https://youtu.be/dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0'
  );
  assert.equal(
    extractSafeVideoEmbedUrl('https://www.youtube.com/shorts/AbCdEf12345'),
    'https://www.youtube-nocookie.com/embed/AbCdEf12345?rel=0'
  );
  assert.equal(extractSafeVideoEmbedUrl('https://evil.example/video.mp4'), null);
  assert.equal(extractSafeVideoEmbedUrl('javascript:alert(1)'), null);
});

test('sanitizeProductLandingConfig strips unsafe URLs and preserves valid structured fields', () => {
  const sanitized = sanitizeProductLandingConfig({
    headlineBn: 'মশার ঝামেলা শেষ',
    videoUrl: 'https://youtu.be/abc123XYZ',
    galleryImages: ['https://cdn.example.com/1.jpg', 'javascript:alert(1)', '/local/2.jpg'],
    whatsappNumber: '+880 1970-447979',
    specs: [
      { labelBn: 'পাওয়ার', labelEn: 'Power', valueBn: '২০ ওয়াট', valueEn: '20W' },
      { labelBn: '', labelEn: '', valueBn: 'invalid', valueEn: 'invalid' },
    ],
  });

  assert.ok(sanitized);
  assert.equal(sanitized.headlineBn, 'মশার ঝামেলা শেষ');
  assert.deepEqual(sanitized.galleryImages, ['https://cdn.example.com/1.jpg', '/local/2.jpg']);
  assert.equal(sanitized.whatsappNumber, '+8801970447979');
  assert.equal(sanitized.specs?.length, 1);
  assert.equal(sanitizeProductLandingConfig({}), undefined);
});

test('resolveProductLandingViewModel auto-populates rich defaults and honors overrides', () => {
  const defaultVm = resolveProductLandingViewModel(sampleProduct, 'bn', '01970447979');
  assert.equal(defaultVm.headline, sampleProduct.titleBn);
  assert.equal(defaultVm.features.length, 4);
  assert.ok(defaultVm.specs.length >= 4);
  assert.equal(defaultVm.whatsappDigits, '8801970447979');
  assert.equal(defaultVm.videoEmbedUrl, null);

  const customProduct: ProductRecord = {
    ...sampleProduct,
    landingConfig: {
      headlineBn: 'কাস্টম হেডলাইন',
      headlineAccentBn: 'কাস্টম গোল্ড লাইন',
      videoUrl: 'https://www.youtube.com/watch?v=XyZ12345678',
      whatsappNumber: '01711000111',
    },
  };
  const customVm = resolveProductLandingViewModel(customProduct, 'bn');
  assert.equal(customVm.headline, 'কাস্টম হেডলাইন');
  assert.equal(customVm.headlineAccent, 'কাস্টম গোল্ড লাইন');
  assert.equal(
    customVm.videoEmbedUrl,
    'https://www.youtube-nocookie.com/embed/XyZ12345678?rel=0'
  );
  assert.equal(customVm.whatsappDigits, '8801711000111');
});

test('editor line parsers and formatters round-trip specs, features, and FAQs', () => {
  const specs = parseSpecsLines('Power: 20W\nBody: Aluminum Alloy\ninvalid line');
  assert.equal(specs.length, 2);
  assert.equal(formatSpecsLines(specs), 'Power: 20W\nBody: Aluminum Alloy');

  const features = parseFeatureLines('No Smoke | 100% safe for babies\nLow Power | Saves electricity');
  assert.equal(features.length, 2);
  assert.equal(
    formatFeatureLines(features),
    'No Smoke | 100% safe for babies\nLow Power | Saves electricity'
  );

  const faqs = parseFaqLines('Is it safe? | Yes, completely chemical-free.');
  assert.equal(faqs.length, 1);
  assert.equal(formatFaqLines(faqs), 'Is it safe? | Yes, completely chemical-free.');
});
