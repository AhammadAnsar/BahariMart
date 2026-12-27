import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultSeoConfig,
  generateGoogleMerchantFeedXml,
  generateLlmsTxt,
  generateSitemapXml,
  resolveRedirectRule,
  runCatalogSeoAudit,
  sanitizeCustomCss,
  type RedirectionRule,
} from './seoAndMarketing';
import type { ProductRecord } from './commerce';

const SAMPLE_PRODUCT: ProductRecord = {
  id: 'prod-1',
  slug: 'sundarbans-honey',
  sellerId: 's1',
  sellerName: 'BahariMart',
  productType: 'physical',
  categorySlug: 'organic-pantry',
  categoryEn: 'Organic Pantry',
  categoryBn: 'অর্গানিক খাদ্য',
  titleEn: 'Sundarbans Raw Honey',
  titleBn: 'সুন্দরবনের মধু',
  subtitleEn: 'Pure honey',
  subtitleBn: 'খাঁটি মধু',
  descriptionEn: 'Harvested from Satkhira mangrove forest without heating or sugar.',
  descriptionBn: 'সাতক্ষীরার খাঁটি মধু।',
  originEn: 'Satkhira',
  originBn: 'সাতক্ষীরা',
  imageUrl: '/assets/honey.jpg',
  keywords: ['honey', 'sundarbans'],
  featuredRank: 1,
  active: true,
  variants: [
    {
      id: 'v1',
      sku: 'BM-1',
      labelEn: '500g',
      labelBn: '৫০০ গ্রাম',
      priceBdt: 650,
      stock: 10,
      reservedStock: 0,
      weightGrams: 500,
    },
  ],
  createdAt: new Date().toISOString(),
};

test('resolveRedirectRule matches public paths and prevents admin/api loops', () => {
  const rules: RedirectionRule[] = [
    {
      id: 'r1',
      sourcePath: '/old-honey',
      targetPath: '/product/sundarbans-honey',
      statusCode: 301,
      hits: 0,
      active: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'r2',
      sourcePath: '/wp-admin',
      targetPath: '/',
      statusCode: 302,
      hits: 0,
      active: true,
      createdAt: new Date().toISOString(),
    },
  ];
  assert.equal(resolveRedirectRule('/old-honey/', rules)?.targetPath, '/product/sundarbans-honey');
  assert.equal(resolveRedirectRule('/wp-admin', rules), null);
});

test('sitemap, llms.txt, and Google Merchant Feed XML serialize active products cleanly', () => {
  const seo = createDefaultSeoConfig();
  const xml = generateSitemapXml('https://baharimart.com', [SAMPLE_PRODUCT], [], [], ['sundarbans-pantry']);
  assert.ok(xml.includes('https://baharimart.com/product/sundarbans-honey'));

  const llms = generateLlmsTxt('https://baharimart.com', [SAMPLE_PRODUCT], [], [], seo);
  assert.ok(llms.includes('# BahariMart'));
  assert.ok(llms.includes('Sundarbans Raw Honey'));

  const feed = generateGoogleMerchantFeedXml('https://baharimart.com', [SAMPLE_PRODUCT]);
  assert.ok(feed.includes('<g:price>650 BDT</g:price>'));
  assert.ok(feed.includes('<g:availability>in_stock</g:availability>'));
});

test('runCatalogSeoAudit computes real score and internal link suggestions', () => {
  const seo = createDefaultSeoConfig();
  const report = runCatalogSeoAudit(
    [SAMPLE_PRODUCT],
    [
      {
        id: 'post-1',
        slug: 'benefits-of-honey',
        titleBn: 'মধুর উপকারিতা',
        titleEn: 'Benefits of Sundarbans Honey',
        excerptBn: 'মধু',
        excerptEn: 'Learn why raw honey supports seasonal wellness.',
        contentBn: '',
        contentEn: 'Raw honey from the Sundarbans is rich in natural enzymes.',
        authorName: 'Editorial',
        coverImage: null,
        status: 'PUBLISHED',
        tagIds: [],
        topicIds: [],
        relatedProductIds: [],
        publishedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    [],
    seo
  );
  assert.ok(report.score >= 80);
  assert.equal(report.internalLinkSuggestions.length, 1);
  assert.equal(report.internalLinkSuggestions[0].suggestedTargetPath, '/product/sundarbans-honey');
});

test('sanitizeCustomCss strips dangerous script tags and javascript URLs', () => {
  const clean = sanitizeCustomCss('<script>alert(1)</script> body { background: url(javascript:evil()); color: #111; }');
  assert.ok(!clean.includes('<script>'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(clean.includes('color: #111;'));
});
