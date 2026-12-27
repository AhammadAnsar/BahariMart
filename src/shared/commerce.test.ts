import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCommissionBreakdown,
  calculateDeliveryFee,
  expandBengaliBanglishTerms,
  getProductType,
  getVariantFulfillmentMode,
  parseWooCommerceImport,
  parseWordPressWxrImport,
  scoreCatalogMatch,
  splitCartIntoVendorOrders,
  validateBdPhone,
  validateCheckoutInput,
  type ProductRecord,
  type SellerRecord,
} from './commerce';
import {
  buildRoutePath,
  EVENTS,
  extractBookAuthors,
  extractBookPublishers,
  extractProductTags,
  filterProductsByAuthor,
  filterProductsByEvent,
  filterProductsByPublisher,
  filterProductsByTag,
  filterProductsByTopic,
  filterProductsByType,
  parseAppRoute,
  slugifyTag,
  TOPICS,
} from './router';

const mockSellers: SellerRecord[] = [
  {
    id: 'seller-1',
    slug: 'dhaka-naturals',
    storeName: 'Dhaka Naturals',
    storeNameBn: 'ঢাকা ন্যাচারালস',
    ownerName: 'Tariq Mahmud',
    email: 'tariq@dhakanaturals.bd',
    phone: '01711000001',
    city: 'Dhaka',
    commissionRatePct: 10,
    status: 'ACTIVE',
    verified: true,
    joinedAt: '2026-01-10T00:00:00Z',
  },
  {
    id: 'seller-2',
    slug: 'bangla-sahitya',
    storeName: 'Bangla Sahitya Press',
    storeNameBn: 'বাংলা সাহিত্য প্রেস',
    ownerName: 'Nusrat Jahan',
    email: 'press@banglasahitya.bd',
    phone: '01811000002',
    city: 'Dhaka',
    commissionRatePct: 8,
    status: 'ACTIVE',
    verified: true,
    joinedAt: '2026-01-15T00:00:00Z',
  },
];

const mockProducts: ProductRecord[] = [
  {
    id: 'p1',
    slug: 'sundarbans-honey',
    sellerId: 'seller-1',
    sellerName: 'Dhaka Naturals',
    categorySlug: 'organic-pantry',
    categoryEn: 'Organic Pantry',
    categoryBn: 'অর্গানিক খাদ্য',
    titleEn: 'Sundarbans Khalisha Honey',
    titleBn: 'সুন্দরবনের খলিশা মধু',
    subtitleEn: 'Raw unfiltered spring harvest',
    subtitleBn: 'খাঁটি প্রাকৃতিক চাকের মধু',
    descriptionEn: 'Raw honey.',
    descriptionBn: 'খাঁটি মধু।',
    originEn: 'Satkhira',
    originBn: 'সাতক্ষীরা',
    imageUrl: null,
    keywords: ['honey', 'modhu', 'মধু'],
    featuredRank: 1,
    active: true,
    variants: [
      {
        id: 'v1',
        sku: 'BM-HNY-500',
        labelEn: '500g Jar',
        labelBn: '৫০০ গ্রাম বয়াম',
        priceBdt: 750,
        stock: 20,
        reservedStock: 2,
        weightGrams: 500,
      },
    ],
    createdAt: '2026-01-15T00:00:00Z',
  },
  {
    id: 'p2',
    slug: 'aranyak-classic',
    sellerId: 'seller-2',
    sellerName: 'Bangla Sahitya Press',
    categorySlug: 'books',
    categoryEn: 'Books & Editions',
    categoryBn: 'বই ও প্রকাশনা',
    titleEn: 'Aranyak Hardcover Collector Edition',
    titleBn: 'আরণ্যক — হার্ডকভার সংস্করণ',
    subtitleEn: 'Bibhutibhushan Bandyopadhyay',
    subtitleBn: 'বিভূতিভূষণ বন্দ্যোপাধ্যায়',
    descriptionEn: 'Classic novel.',
    descriptionBn: 'ক্ল্যাসিক উপন্যাস।',
    originEn: 'Banglabazar, Dhaka',
    originBn: 'বাংলাবাজার, ঢাকা',
    imageUrl: null,
    keywords: ['book', 'boi', 'বই', 'aranyak'],
    featuredRank: 2,
    active: true,
    variants: [
      {
        id: 'v2',
        sku: 'BM-BK-01',
        labelEn: 'Clothbound Hardcover',
        labelBn: 'ক্লথবাউন্ড হার্ডকভার',
        priceBdt: 480,
        stock: 15,
        reservedStock: 0,
        weightGrams: 420,
      },
    ],
    createdAt: '2026-01-20T00:00:00Z',
  },
];

test('Banglish transliteration expands modhu to Bengali honey terms', () => {
  const terms = expandBengaliBanglishTerms('modhu');
  assert.ok(terms.includes('মধু'));
  assert.ok(terms.includes('honey'));
  assert.ok(scoreCatalogMatch(mockProducts[0], 'modhu') > 20);
  assert.equal(scoreCatalogMatch(mockProducts[1], 'modhu'), 0);
});

test('Bangladesh delivery fee respects Dhaka Metro, Nationwide, and Free Delivery threshold', () => {
  const dhaka = calculateDeliveryFee('Dhaka Metro', 800);
  assert.equal(dhaka.feeBdt, 60);
  assert.equal(dhaka.freeDeliveryApplied, false);

  const sylhet = calculateDeliveryFee('Sylhet', 1499);
  assert.equal(sylhet.feeBdt, 120);
  assert.equal(sylhet.freeDeliveryApplied, false);

  const free = calculateDeliveryFee('Sylhet', 1500);
  assert.equal(free.feeBdt, 0);
  assert.equal(free.freeDeliveryApplied, true);
});

test('Multi-vendor cart split computes per-vendor commission and promo allocation accurately', () => {
  const quote = splitCartIntoVendorOrders(
    [
      { productId: 'p1', variantId: 'v1', quantity: 2 }, // 1500 BDT (seller-1, 10%)
      { productId: 'p2', variantId: 'v2', quantity: 1 }, // 480 BDT (seller-2, 8%)
    ],
    mockProducts,
    mockSellers,
    'Dhaka Metro',
    'BAHARI100'
  );

  assert.equal(quote.subtotalBdt, 1980);
  assert.equal(quote.promoDiscountBdt, 100);
  assert.equal(quote.deliveryFeeBdt, 0);
  assert.equal(quote.totalPayableBdt, 1880);
  assert.equal(quote.vendorSplits.length, 2);

  const sumPromo = quote.vendorSplits.reduce((acc, v) => acc + v.promoShareBdt, 0);
  assert.equal(sumPromo, 100);

  const comm = calculateCommissionBreakdown(1000, 100, 10);
  assert.equal(comm.commissionAmountBdt, 90);
  assert.equal(comm.netSellerPayoutBdt, 810);
});

test('Bangladesh phone and checkout validation enforces strict 11-digit BD format', () => {
  assert.equal(validateBdPhone('+8801712345678').valid, true);
  assert.equal(validateBdPhone('01712345678').normalized, '01712345678');
  assert.equal(validateBdPhone('০১৭১২৩৪৫৬৭৮').valid, true);
  assert.equal(validateBdPhone('০১৭১২৩৪৫৬৭৮').normalized, '01712345678');
  assert.equal(validateBdPhone('01112345678').valid, false);

  const badCheckout = validateCheckoutInput({
    customerName: 'A',
    phone: '12345',
    division: 'Dhaka Metro',
    address: 'Short',
    paymentMethod: 'COD',
  });
  assert.equal(badCheckout.valid, false);
  assert.ok(badCheckout.errors.length >= 3);
});

test('WooCommerce catalog importer strips HTML and produces normalized BahariMart products', () => {
  const payload = JSON.stringify([
    {
      name: 'Rajshahi Kheer Himsagar Mango',
      sku: 'WP-MNG-01',
      regular_price: '1200',
      sale_price: '1050',
      stock_quantity: 40,
      short_description: '<p>Hand-picked <strong>chemical free</strong> mangoes.</p>',
      category: 'Seasonal Fruits',
    },
  ]);

  const imported = parseWooCommerceImport(payload, 'seller-1', 'Dhaka Naturals');
  assert.equal(imported.length, 1);
  assert.equal(imported[0].variants[0].priceBdt, 1050);
  assert.equal(imported[0].variants[0].compareAtBdt, 1200);
  assert.equal(imported[0].descriptionEn, 'Hand-picked chemical free mangoes.');
});

test('WordPress WXR XML importer parses products, child variations, and zero sale-price fallback', () => {
  const sampleXml = `<rss><channel>
    <item>
      <title><![CDATA[Electric Mosquito Killer UV Light]]></title>
      <wp:post_id>11701</wp:post_id>
      <wp:status><![CDATA[publish]]></wp:status>
      <wp:post_type><![CDATA[product]]></wp:post_type>
      <category domain="product_cat" nicename="pest-control"><![CDATA[Pest Control]]></category>
    </item>
    <item>
      <title><![CDATA[Electric Mosquito Killer UV Light - Small]]></title>
      <excerpt:encoded><![CDATA[Size: 12 inch LED]]></excerpt:encoded>
      <wp:post_id>11714</wp:post_id>
      <wp:post_parent>11701</wp:post_parent>
      <wp:status><![CDATA[publish]]></wp:status>
      <wp:post_type><![CDATA[product_variation]]></wp:post_type>
      <wp:postmeta><wp:meta_key><![CDATA[_regular_price]]></wp:meta_key><wp:meta_value><![CDATA[2350]]></wp:meta_value></wp:postmeta>
      <wp:postmeta><wp:meta_key><![CDATA[_sale_price]]></wp:meta_key><wp:meta_value><![CDATA[1850]]></wp:meta_value></wp:postmeta>
      <wp:postmeta><wp:meta_key><![CDATA[_sku]]></wp:meta_key><wp:meta_value><![CDATA[NE-4-S]]></wp:meta_value></wp:postmeta>
    </item>
    <item>
      <title><![CDATA[Teacher Register]]></title>
      <wp:post_id>10824</wp:post_id>
      <wp:status><![CDATA[publish]]></wp:status>
      <wp:post_type><![CDATA[product]]></wp:post_type>
      <wp:postmeta><wp:meta_key><![CDATA[_regular_price]]></wp:meta_key><wp:meta_value><![CDATA[55]]></wp:meta_value></wp:postmeta>
      <wp:postmeta><wp:meta_key><![CDATA[_sale_price]]></wp:meta_key><wp:meta_value><![CDATA[0]]></wp:meta_value></wp:postmeta>
      <wp:postmeta><wp:meta_key><![CDATA[_price]]></wp:meta_key><wp:meta_value><![CDATA[0]]></wp:meta_value></wp:postmeta>
    </item>
  </channel></rss>`;

  const res = parseWordPressWxrImport(sampleXml, 'seller-1', 'Dhaka Naturals');
  assert.equal(res.products.length, 2);
  assert.equal(res.variationsCount, 1);
  assert.equal(res.products[0].variants[0].priceBdt, 1850);
  assert.equal(res.products[0].variants[0].compareAtBdt, 2350);
  assert.equal(res.products[0].variants[0].sku, 'NE-4-S');
  assert.equal(res.products[1].variants[0].priceBdt, 55);
  assert.equal(res.hasCustomersOrOrders, false);
});


test('URL router parses and builds dedicated URLs for every page, category, tag, topic, event, vendor, product, and wp-admin tab', () => {
  assert.deepEqual(parseAppRoute('/'), { kind: 'home' });
  assert.deepEqual(parseAppRoute('/category/organic-pantry'), { kind: 'category', slug: 'organic-pantry' });
  assert.deepEqual(parseAppRoute('/tag/modhu'), { kind: 'tag', slug: 'modhu' });
  assert.deepEqual(parseAppRoute('/topic/sundarbans-pantry'), { kind: 'topic', slug: 'sundarbans-pantry' });
  assert.deepEqual(parseAppRoute('/event/boimela-classic-editions'), {
    kind: 'event',
    slug: 'boimela-classic-editions',
  });
  assert.deepEqual(parseAppRoute('/vendor/dhaka-naturals'), { kind: 'vendor', slug: 'dhaka-naturals' });
  assert.deepEqual(parseAppRoute('/product/sundarbans-honey'), {
    kind: 'product',
    slug: 'sundarbans-honey',
  });
  assert.deepEqual(parseAppRoute('/search', '?q=modhu'), { kind: 'search', query: 'modhu' });
  assert.deepEqual(parseAppRoute('/track-order', '?orderNumber=BM-2026-1001&phone=01715889900'), {
    kind: 'track',
    orderNumber: 'BM-2026-1001',
    phone: '01715889900',
  });
  assert.deepEqual(parseAppRoute('/seller-center'), { kind: 'seller' });
  assert.deepEqual(parseAppRoute('/wp-admin/products'), { kind: 'admin', tab: 'products' });
  assert.deepEqual(parseAppRoute('/wp-admin/invoices'), { kind: 'admin', tab: 'invoices' });

  assert.equal(buildRoutePath({ kind: 'category', slug: 'books' }), '/category/books');
  assert.equal(buildRoutePath({ kind: 'tag', slug: 'মধু' }), `/tag/${encodeURIComponent('মধু')}`);
  assert.equal(buildRoutePath({ kind: 'topic', slug: 'bangla-literature' }), '/topic/bangla-literature');
  assert.equal(buildRoutePath({ kind: 'event', slug: 'organic-superstore' }), '/event/organic-superstore');
  assert.equal(buildRoutePath({ kind: 'admin', tab: 'invoices' }), '/wp-admin/invoices');
  assert.equal(buildRoutePath({ kind: 'admin', tab: 'migration' }), '/wp-admin/import');
});

test('Tag, Topic, and Event archive resolvers match products accurately and preserve Bengali tag slugs', () => {
  assert.equal(slugifyTag('মধু'), 'মধু');
  assert.equal(slugifyTag('খলিশা'), 'খলিশা');
  const tags = extractProductTags(mockProducts);
  assert.ok(tags.some((t) => t.slug === 'modhu'));
  assert.ok(tags.some((t) => t.slug === 'মধু'));
  assert.equal(filterProductsByTag(mockProducts, 'modhu').length, 1);
  assert.equal(filterProductsByTag(mockProducts, 'মধু').length, 1);

  const pantryTopic = TOPICS.find((t) => t.slug === 'sundarbans-pantry')!;
  assert.equal(filterProductsByTopic(mockProducts, pantryTopic).length, 1);

  const superstoreEvent = EVENTS.find((e) => e.slug === 'organic-superstore')!;
  assert.equal(filterProductsByEvent(mockProducts, superstoreEvent).length, 2);
});

test('Three-system product architecture separates Books (Printed + E-Book), Digital Products, and Physical Products in Smart Hybrid Checkout', () => {
  const threeSystemCatalog: ProductRecord[] = [
    ...mockProducts.map((p) => ({ ...p, productType: p.categorySlug === 'books' ? ('book' as const) : ('physical' as const) })),
    {
      id: 'p-book-dual',
      slug: 'pather-panchali-dual',
      sellerId: 'seller-2',
      sellerName: 'Bangla Sahitya Press',
      productType: 'book',
      categorySlug: 'books',
      categoryEn: 'Books & Editions',
      categoryBn: 'বই ও প্রকাশনা',
      titleEn: 'Pather Panchali',
      titleBn: 'পথের পাঁচালী',
      subtitleEn: 'Printed & E-Book Edition',
      subtitleBn: 'প্রিন্টেড ও ই-বুক সংস্করণ',
      descriptionEn: 'Classic Bengali novel.',
      descriptionBn: 'চিরায়ত বাংলা উপন্যাস।',
      originEn: 'Banglabazar, Dhaka',
      originBn: 'বাংলাবাজার, ঢাকা',
      imageUrl: null,
      keywords: ['book', 'pather-panchali'],
      featuredRank: 3,
      active: true,
      bookMeta: {
        authorName: 'Bibhutibhushan Bandyopadhyay',
        authorNameBn: 'বিভূতিভূষণ বন্দ্যোপাধ্যায়',
        authorSlug: 'bibhutibhushan-bandyopadhyay',
        publisherName: 'Bangla Sahitya Press',
        publisherNameBn: 'বাংলা সাহিত্য প্রেস',
        publisherSlug: 'bangla-sahitya-press',
        isbn: '978-984-9001-12-3',
        pages: 312,
        edition: 'Collector 2026',
        language: 'Bangla',
        binding: 'Hardcover',
        previewPages: [{ title: 'অধ্যায় ১', content: 'নিশ্চিন্দিপুর গ্রামের এক শান্ত সকাল...' }],
      },
      variants: [
        {
          id: 'v-bk-printed',
          sku: 'BM-PP-HC',
          labelEn: 'Printed Hardcover',
          labelBn: 'প্রিন্টেড হার্ডকভার',
          priceBdt: 450,
          stock: 10,
          reservedStock: 0,
          weightGrams: 400,
          fulfillmentMode: 'physical',
          formatKind: 'printed',
        },
        {
          id: 'v-bk-ebook',
          sku: 'BM-PP-EBK',
          labelEn: 'E-Book (PDF + EPUB)',
          labelBn: 'ই-বুক (PDF + EPUB)',
          priceBdt: 190,
          stock: 0,
          reservedStock: 0,
          weightGrams: 0,
          fulfillmentMode: 'digital',
          formatKind: 'ebook',
          unlimitedStock: true,
        },
      ],
      createdAt: '2026-02-01T00:00:00Z',
    },
    {
      id: 'p-digital-mpo',
      slug: 'dshe-mpo-form-kit',
      sellerId: 'seller-1',
      sellerName: 'Dhaka Naturals',
      productType: 'digital',
      categorySlug: 'documents-forms',
      categoryEn: 'Documents & Forms',
      categoryBn: 'ডকুমেন্ট ও ফরম',
      titleEn: 'DSHE MPO Application Editable Pack',
      titleBn: 'মাউশি এমপিও আবেদন ফরম প্যাক',
      subtitleEn: 'Editable DOCX + PDF Pack',
      subtitleBn: 'এডিটেবল ফাইল প্যাক',
      descriptionEn: 'Instant download.',
      descriptionBn: 'তাৎক্ষণিক ডাউনলোড।',
      originEn: 'Instant Digital Delivery',
      originBn: 'তাৎক্ষণিক ডিজিটাল ডেলিভারি',
      imageUrl: null,
      keywords: ['mpo', 'form', 'digital'],
      featuredRank: 4,
      active: true,
      digitalMeta: {
        fileFormat: 'DOCX + PDF',
        fileSizeMb: 4.5,
        version: 'v3.0',
        compatibility: 'MS Word / PDF Reader',
        licenseType: 'Institution License',
        downloadFileName: 'dshe-mpo-pack.txt',
      },
      variants: [
        {
          id: 'v-dig-1',
          sku: 'BM-DIG-MPO',
          labelEn: 'Digital Pack',
          labelBn: 'ডিজিটাল প্যাক',
          priceBdt: 250,
          stock: 0,
          reservedStock: 0,
          weightGrams: 0,
          fulfillmentMode: 'digital',
          formatKind: 'download',
          unlimitedStock: true,
        },
      ],
      createdAt: '2026-02-02T00:00:00Z',
    },
  ];

  // 1. Digital-only cart (E-Book + Digital Form): ৳0 shipping, no address required, COD blocked
  const digitalQuote = splitCartIntoVendorOrders(
    [
      { productId: 'p-book-dual', variantId: 'v-bk-ebook', quantity: 1 },
      { productId: 'p-digital-mpo', variantId: 'v-dig-1', quantity: 1 },
    ],
    threeSystemCatalog,
    mockSellers,
    'Sylhet'
  );
  assert.equal(digitalQuote.cartComposition, 'DIGITAL_ONLY');
  assert.equal(digitalQuote.deliveryFeeBdt, 0);
  assert.equal(digitalQuote.requiresShippingAddress, false);
  assert.equal(digitalQuote.hasPhysicalItems, false);
  assert.equal(digitalQuote.hasDigitalItems, true);
  assert.equal(digitalQuote.allowedPaymentMethods.includes('COD'), false);
  assert.equal(digitalQuote.totalPayableBdt, 440);

  // Digital-only checkout validation passes WITHOUT address when online payment selected, fails on COD
  const validDigitalCheckout = validateCheckoutInput({
    customerName: 'Nusrat Jahan',
    phone: '01711223344',
    paymentMethod: 'BKASH',
    requiresShippingAddress: false,
    hasDigitalItems: true,
  });
  assert.equal(validDigitalCheckout.valid, true);

  const blockedCodDigital = validateCheckoutInput({
    customerName: 'Nusrat Jahan',
    phone: '01711223344',
    paymentMethod: 'COD',
    requiresShippingAddress: false,
    hasDigitalItems: true,
  });
  assert.equal(blockedCodDigital.valid, false);

  // 2. Hybrid cart (Physical Honey ৳750 + E-Book ৳190 + Digital Form ৳250):
  // Shipping is computed ONLY on Physical subtotal (৳750 < ৳1500 => ৳60 Dhaka Metro), COD blocked
  const hybridQuote = splitCartIntoVendorOrders(
    [
      { productId: 'p1', variantId: 'v1', quantity: 1 }, // 750 physical
      { productId: 'p-book-dual', variantId: 'v-bk-ebook', quantity: 1 }, // 190 digital
      { productId: 'p-digital-mpo', variantId: 'v-dig-1', quantity: 2 }, // 500 digital
    ],
    threeSystemCatalog,
    mockSellers,
    'Dhaka Metro'
  );
  assert.equal(hybridQuote.cartComposition, 'HYBRID');
  assert.equal(hybridQuote.physicalSubtotalBdt, 750);
  assert.equal(hybridQuote.digitalSubtotalBdt, 690);
  assert.equal(hybridQuote.deliveryFeeBdt, 60);
  assert.equal(hybridQuote.requiresShippingAddress, true);
  assert.equal(hybridQuote.allowedPaymentMethods.includes('COD'), false);
  assert.equal(hybridQuote.totalPayableBdt, 1500);

  // 3. Variant fulfillment helpers & Router tests for /books, /digital, /physical, /author/:slug, /publisher/:slug
  assert.equal(getProductType(threeSystemCatalog[2]), 'book');
  assert.equal(getVariantFulfillmentMode(threeSystemCatalog[2], threeSystemCatalog[2].variants[0]), 'physical');
  assert.equal(getVariantFulfillmentMode(threeSystemCatalog[2], threeSystemCatalog[2].variants[1]), 'digital');
  assert.equal(filterProductsByType(threeSystemCatalog, 'digital').length, 1);
  assert.equal(extractBookAuthors(threeSystemCatalog).length, 1);
  assert.equal(extractBookPublishers(threeSystemCatalog).length, 1);
  assert.equal(filterProductsByAuthor(threeSystemCatalog, 'bibhutibhushan-bandyopadhyay').length, 1);
  assert.equal(filterProductsByPublisher(threeSystemCatalog, 'bangla-sahitya-press').length, 1);

  assert.deepEqual(parseAppRoute('/books'), { kind: 'product-type', productType: 'book' });
  assert.deepEqual(parseAppRoute('/digital'), { kind: 'product-type', productType: 'digital' });
  assert.deepEqual(parseAppRoute('/physical'), { kind: 'product-type', productType: 'physical' });
  assert.deepEqual(parseAppRoute('/author/bibhutibhushan-bandyopadhyay'), {
    kind: 'author',
    slug: 'bibhutibhushan-bandyopadhyay',
  });
  assert.deepEqual(parseAppRoute('/publisher/bangla-sahitya-press'), {
    kind: 'publisher',
    slug: 'bangla-sahitya-press',
  });
  assert.equal(buildRoutePath({ kind: 'product-type', productType: 'book' }), '/books');
  assert.equal(buildRoutePath({ kind: 'product-type', productType: 'digital' }), '/digital');
  assert.equal(buildRoutePath({ kind: 'author', slug: 'humayun-ahmed' }), '/author/humayun-ahmed');
  assert.equal(buildRoutePath({ kind: 'publisher', slug: 'bangla-sahitya-press' }), '/publisher/bangla-sahitya-press');
});


