import { isProductPublishable, type ProductRecord } from '../../src/shared/commerce';
import { poishaToBdt } from '../../src/shared/money';
import { TOPICS } from '../../src/shared/router';
import { computeBundleAvailabilityAndPricing, evaluateCollectionProducts } from '../../src/shared/merchandisingEngine';
import { normalizeBrandingSettings } from '../../src/shared/contentAndSystem';
import type { DatabaseState } from '../db/store';
import type { PimRepository } from '../db/pimRepository';

export interface SsrRouteMetadata {
  statusCode: number;
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogType: 'website' | 'product' | 'article';
  ogImage?: string;
  faviconUrl?: string;
  hreflang?: Record<string, string>;
  jsonLd?: Record<string, unknown>;
  bodyHtml?: string;
}

function escapeHtml(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonLd(obj: Record<string, unknown>): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function formatProductPriceRangeBdt(product: ProductRecord): string {
  const prices = product.variants.map((v) => v.priceBdt).filter((p) => Number.isFinite(p) && p > 0);
  if (prices.length === 0) return '৳0';
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high
    ? `৳${low.toLocaleString('en-US')}`
    : `৳${low.toLocaleString('en-US')} – ৳${high.toLocaleString('en-US')}`;
}

function renderProductListHtml(products: ProductRecord[], limit = 12): string {
  if (products.length === 0) return '';
  const items = products
    .slice(0, limit)
    .map(
      (p) =>
        `<li><a href="/product/${encodeURIComponent(p.slug)}">${escapeHtml(p.titleEn || p.titleBn)}</a> — <span>${escapeHtml(formatProductPriceRangeBdt(p))}</span></li>`
    )
    .join('');
  return `<section aria-label="Featured catalog"><ul>${items}</ul></section>`;
}

function buildDefaultHreflang(canonicalUrl: string): Record<string, string> {
  const sep = canonicalUrl.includes('?') ? '&' : '?';
  return {
    en: `${canonicalUrl}${sep}lang=en`,
    bn: `${canonicalUrl}${sep}lang=bn`,
    'x-default': canonicalUrl,
  };
}

function hasFacetedCrawlTrapQuery(query?: Record<string, unknown>): boolean {
  if (!query) return false;
  const facetedKeys = [
    'sort',
    'minPrice',
    'maxPrice',
    'minRating',
    'minDiscountPct',
    'inStock',
    'attributeIds',
    'attrs',
    'color',
    'size',
    'q',
    'brandId',
    'sellerId',
    'page',
  ];
  return facetedKeys.some((k) => {
    const val = query[k];
    if (val === undefined || val === null || val === '') return false;
    if (k === 'page' && String(val) === '1') return false;
    return true;
  });
}

const STATIC_PUBLIC_PATHS = new Set([
  '/',
  '/books',
  '/digital',
  '/physical',
  '/offers',
  '/blog',
  '/shop',
  '/categories',
  '/vendors',
  '/brands',
  '/collections',
  '/contact',
  '/about',
]);

const PRIVATE_NOINDEX_PREFIXES = [
  '/wp-admin',
  '/admin',
  '/seller-center',
  '/seller',
  '/account',
  '/checkout',
  '/track',
  '/cart',
];

function buildShippingAndReturnPolicies(product: ProductRecord) {
  const isDigital = product.productType === 'digital';
  const returnDays = product.physicalMeta?.returnPolicyDays ?? 7;
  return {
    shippingDetails: {
      '@type': 'OfferShippingDetails',
      shippingRate: {
        '@type': 'MonetaryAmount',
        value: isDigital ? 0 : 70,
        currency: 'BDT',
      },
      shippingDestination: {
        '@type': 'DefinedRegion',
        addressCountry: 'BD',
      },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: isDigital ? 0 : 2, unitCode: 'DAY' },
        transitTime: { '@type': 'QuantitativeValue', minValue: isDigital ? 0 : 1, maxValue: isDigital ? 0 : 5, unitCode: 'DAY' },
      },
    },
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'BD',
      returnPolicyCategory:
        returnDays > 0
          ? 'https://schema.org/MerchantReturnFiniteReturnWindow'
          : 'https://schema.org/MerchantReturnNotPermitted',
      ...(returnDays > 0 ? { merchantReturnDays: returnDays } : {}),
      returnMethod: 'https://schema.org/ReturnByMail',
    },
  };
}

function buildProductGraphJsonLd(
  product: ProductRecord,
  canonicalUrl: string,
  baseUrl: string,
  db: DatabaseState,
  pim?: PimRepository
): Record<string, unknown> {
  const brand = product.brandId ? db.brands.find((b) => b.id === product.brandId) : undefined;
  const brandName = brand?.nameEn || product.sellerName || 'BahariMart';
  const image = product.imageUrl
    ? product.imageUrl.startsWith('http')
      ? product.imageUrl
      : `${baseUrl}${product.imageUrl}`
    : undefined;

  const approvedReviews = (db.reviews || []).filter(
    (r) => r.productId === product.id && r.status === 'APPROVED'
  );
  const aggregateRating =
    approvedReviews.length > 0
      ? {
          '@type': 'AggregateRating',
          ratingValue: Number(
            (approvedReviews.reduce((s, r) => s + r.rating, 0) / approvedReviews.length).toFixed(1)
          ),
          reviewCount: approvedReviews.length,
          bestRating: 5,
          worstRating: 1,
        }
      : undefined;

  const reviewNodes = approvedReviews.slice(0, 5).map((r) => ({
    '@type': 'Review',
    author: { '@type': 'Person', name: r.authorName },
    datePublished: r.createdAt.slice(0, 10),
    reviewBody: r.comment,
    reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
  }));

  // Pull authoritative relational attributes & seller offers if PimRepository is provided
  const defsById = new Map((pim?.listAttributeDefinitions() || []).map((d) => [d.id, d]));
  const valsById = new Map((pim?.listAttributeValues() || []).map((v) => [v.id, v]));
  const pavs = pim ? pim.listProductAttributeValues(product.id) : [];
  const activeSellerOffers = pim
    ? pim.listSellerOffers({ productId: product.id }).filter((o) => o.status === 'ACTIVE')
    : [];

  const additionalProperties: Array<Record<string, unknown>> = [];
  const standardFields: Record<string, unknown> = {};
  const variesBySet = new Set<string>();

  for (const r of pavs) {
    const def = defsById.get(r.attributeId);
    if (!def || !def.isPublic) continue;
    const cv = r.valueId ? valsById.get(r.valueId) : undefined;
    const valStr = cv?.labelEn || r.normalizedValue || r.rawValue;
    if (!valStr) continue;
    if (r.variantId && def.isVariation) {
      const schemaKey = (def.schemaProperty || def.code).toLowerCase();
      if (schemaKey === 'color') variesBySet.add('https://schema.org/color');
      else if (schemaKey === 'size') variesBySet.add('https://schema.org/size');
      else if (schemaKey === 'material') variesBySet.add('https://schema.org/material');
    }
    if (!r.variantId) {
      const prop = (def.schemaProperty || '').trim();
      if (prop === 'color' || prop === 'size' || prop === 'material' || prop === 'gtin13' || prop === 'mpn') {
        standardFields[prop] = valStr;
      } else {
        additionalProperties.push({
          '@type': 'PropertyValue',
          name: def.nameEn,
          value: valStr,
          ...(r.unit || def.unit ? { unitText: r.unit || def.unit } : {}),
        });
      }
    }
  }

  const policies = buildShippingAndReturnPolicies(product);

  const buildOfferForVariant = (v: ProductRecord['variants'][number]) => {
    const varOffers = activeSellerOffers.filter((o) => o.variantId === v.id);
    const prices = [v.priceBdt, ...varOffers.map((o) => poishaToBdt(o.pricePoisha))].filter((x) => x > 0);
    const lowPrice = prices.length > 0 ? Math.min(...prices) : v.priceBdt;
    const highPrice = prices.length > 0 ? Math.max(...prices) : lowPrice;
    const inStock =
      v.unlimitedStock ||
      v.stock - v.reservedStock > 0 ||
      varOffers.some((o) => o.unlimitedStock || o.stock - o.reservedStock > 0);

    if (varOffers.length > 1 && lowPrice !== highPrice) {
      return {
        '@type': 'AggregateOffer',
        url: `${canonicalUrl}?variant=${encodeURIComponent(v.sku)}`,
        priceCurrency: 'BDT',
        lowPrice,
        highPrice,
        offerCount: varOffers.length,
        availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        ...policies,
      };
    }
    return {
      '@type': 'Offer',
      url:
        product.variants.length > 1
          ? `${canonicalUrl}?variant=${encodeURIComponent(v.sku)}`
          : canonicalUrl,
      priceCurrency: 'BDT',
      price: lowPrice,
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: product.sellerName || 'BahariMart' },
      ...policies,
    };
  };

  let mainEntity: Record<string, unknown>;
  if (product.variants.length > 1 && product.productType !== 'book') {
    // Multi-variant ProductGroup (Google Merchant / Schema.org best practice)
    const hasVariant = product.variants.map((v) => {
      const vPavs = pavs.filter((r) => r.variantId === v.id);
      const vProps: Record<string, unknown> = {};
      const vAdditional: Array<Record<string, unknown>> = [];
      for (const r of vPavs) {
        const def = defsById.get(r.attributeId);
        if (!def || !def.isPublic) continue;
        const cv = r.valueId ? valsById.get(r.valueId) : undefined;
        const valStr = cv?.labelEn || r.normalizedValue || r.rawValue;
        if (!valStr) continue;
        const prop = (def.schemaProperty || def.code).toLowerCase();
        if (prop === 'color' || prop === 'size' || prop === 'material') {
          vProps[prop] = valStr;
        } else {
          vAdditional.push({ '@type': 'PropertyValue', name: def.nameEn, value: valStr });
        }
      }
      return {
        '@type': 'Product',
        sku: v.sku || v.id,
        name: `${product.titleEn} — ${v.labelEn}`,
        ...(image ? { image: [image] } : {}),
        ...vProps,
        ...(vAdditional.length > 0 ? { additionalProperty: vAdditional } : {}),
        offers: buildOfferForVariant(v),
      };
    });

    mainEntity = {
      '@type': 'ProductGroup',
      productGroupID: product.id,
      name: product.titleEn || product.titleBn,
      description: product.descriptionEn || product.subtitleEn,
      ...(image ? { image: [image] } : {}),
      brand: { '@type': 'Brand', name: brandName },
      ...standardFields,
      ...(variesBySet.size > 0 ? { variesBy: Array.from(variesBySet) } : {}),
      ...(additionalProperties.length > 0 ? { additionalProperty: additionalProperties } : {}),
      ...(aggregateRating ? { aggregateRating } : {}),
      ...(reviewNodes.length > 0 ? { review: reviewNodes } : {}),
      hasVariant,
    };
  } else {
    const v0 = product.variants[0];
    mainEntity = {
      '@type': product.productType === 'book' ? 'Book' : 'Product',
      name: product.titleEn || product.titleBn,
      description: product.descriptionEn || product.subtitleEn,
      sku: v0?.sku || product.id,
      ...(image ? { image: [image] } : {}),
      brand: { '@type': 'Brand', name: brandName },
      ...(product.bookMeta?.isbn ? { isbn: product.bookMeta.isbn } : {}),
      ...(product.bookMeta?.authorName
        ? { author: { '@type': 'Person', name: product.bookMeta.authorName } }
        : {}),
      ...standardFields,
      ...(additionalProperties.length > 0 ? { additionalProperty: additionalProperties } : {}),
      ...(aggregateRating ? { aggregateRating } : {}),
      ...(reviewNodes.length > 0 ? { review: reviewNodes } : {}),
      offers: v0 ? buildOfferForVariant(v0) : undefined,
    };
  }

  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      {
        '@type': 'ListItem',
        position: 2,
        name: product.categoryEn || product.categorySlug,
        item: `${baseUrl}/category/${encodeURIComponent(product.categorySlug)}`,
      },
      { '@type': 'ListItem', position: 3, name: product.titleEn, item: canonicalUrl },
    ],
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [mainEntity, breadcrumb],
  };
}

function buildCollectionJsonLd(
  title: string,
  description: string,
  canonicalUrl: string,
  baseUrl: string,
  products: ProductRecord[]
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: title,
        description,
        url: canonicalUrl,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: products.length,
          itemListElement: products.slice(0, 20).map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `${baseUrl}/product/${encodeURIComponent(p.slug)}`,
            name: p.titleEn,
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: title, item: canonicalUrl },
        ],
      },
    ],
  };
}

export function resolveSsrRouteMetadata(
  pathname: string,
  db: DatabaseState,
  baseUrlRaw: string,
  options?: {
    pim?: PimRepository;
    query?: Record<string, unknown>;
  }
): SsrRouteMetadata {
  const pim = options?.pim;
  const facetedQuery = hasFacetedCrawlTrapQuery(options?.query);
  const baseUrl = baseUrlRaw.replace(/\/+$/, '');
  const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';
  const branding = normalizeBrandingSettings(db.systemSettings?.branding, db.systemSettings?.general);
  const siteName = branding.storeNameEn || 'BahariMart';
  const defaultFavicon = branding.faviconUrl || undefined;
  const defaultOgImage = branding.socialShareImageUrl
    ? branding.socialShareImageUrl.startsWith('http')
      ? branding.socialShareImageUrl
      : `${baseUrl}${branding.socialShareImageUrl}`
    : undefined;
  const defaultDesc =
    db.seoConfig?.defaultMetaDescEn ||
    `${siteName} Bangladesh — Authentic Organic Pantry, Classic Bengali Books, and Instant Digital Products.`;

  if (PRIVATE_NOINDEX_PREFIXES.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`))) {
    return {
      statusCode: 200,
      title: `${siteName} Workspace`,
      description: defaultDesc,
      canonicalUrl: `${baseUrl}${cleanPath}`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      faviconUrl: defaultFavicon,
      ogImage: defaultOgImage,
    };
  }

  if (STATIC_PUBLIC_PATHS.has(cleanPath)) {
    const labelMap: Record<string, string> = {
      '/': `${siteName} — ${branding.taglineEn || 'Authentic Bangladesh Organic Pantry, Books & Digital Marketplace'}`,
      '/books': `Books & E-Books — ${siteName} Bangladesh`,
      '/digital': `Digital Products, Forms & Templates — ${siteName} Bangladesh`,
      '/physical': `Organic Pantry & Physical Superstore — ${siteName} Bangladesh`,
      '/offers': `Active Offers & Promo Codes — ${siteName} Bangladesh`,
      '/blog': `Editorial Journal & Guides — ${siteName} Bangladesh`,
      '/brands': `Verified Brands Directory — ${siteName} Bangladesh`,
      '/collections': `Curated Collections — ${siteName} Bangladesh`,
    };
    const title = labelMap[cleanPath] || `${siteName} Bangladesh`;
    const publishable = db.products.filter((p) => isProductPublishable(p, db.sellers));
    const filtered =
      cleanPath === '/books'
        ? publishable.filter((p) => p.productType === 'book')
        : cleanPath === '/digital'
          ? publishable.filter((p) => p.productType === 'digital')
          : cleanPath === '/physical'
            ? publishable.filter((p) => p.productType === 'physical')
            : publishable;
    const canonicalUrl = `${baseUrl}${cleanPath === '/' ? '' : cleanPath}`;
    const bodyHtml = `<main data-ssr="true"><header><h1>${escapeHtml(title)}</h1><p>${escapeHtml(defaultDesc)}</p><nav aria-label="Primary"><a href="/">Home</a> <a href="/physical">Organic Pantry</a> <a href="/books">Books</a> <a href="/digital">Digital</a> <a href="/offers">Offers</a></nav></header>${renderProductListHtml(filtered, 12)}</main>`;
    return {
      statusCode: 200,
      title,
      description: defaultDesc,
      canonicalUrl,
      robots: facetedQuery ? 'noindex, follow' : 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      faviconUrl: defaultFavicon,
      hreflang: buildDefaultHreflang(canonicalUrl),
      jsonLd: db.seoConfig?.enableJsonLdOrganization
        ? {
            '@context': 'https://schema.org',
            '@type': 'Organization',
            name: siteName,
            url: baseUrl,
            ...(branding.primaryLogoUrl
              ? {
                  logo: branding.primaryLogoUrl.startsWith('http')
                    ? branding.primaryLogoUrl
                    : `${baseUrl}${branding.primaryLogoUrl}`,
                }
              : {}),
          }
        : undefined,
      bodyHtml,
    };
  }

  // Product detail page (/product/:slug)
  if (cleanPath.startsWith('/product/')) {
    const slug = decodeURIComponent(cleanPath.slice('/product/'.length));
    const product = db.products.find((p) => p.slug === slug);
    if (!product || !isProductPublishable(product, db.sellers)) {
      return {
        statusCode: 404,
        title: `Product Not Found — ${siteName}`,
        description: 'The requested product could not be found or is no longer available.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Product Not Found</h1><p>The requested product could not be found or is no longer available.</p><a href="/">Return to BahariMart</a></main>`,
      };
    }
    const seoMeta = pim?.getSeoMetadata('PRODUCT', product.id);
    const canonicalUrl = seoMeta?.canonicalUrl || `${baseUrl}/product/${encodeURIComponent(product.slug)}`;
    const inStock = product.variants.some((v) => v.unlimitedStock || v.stock - v.reservedStock > 0);
    const priceLabel = formatProductPriceRangeBdt(product);
    const descText = seoMeta?.metaDescEn || product.descriptionEn || product.subtitleEn || defaultDesc;
    const h1Text = seoMeta?.h1En || product.titleEn;
    const bodyHtml = `<main data-ssr="true"><nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/category/${encodeURIComponent(product.categorySlug)}">${escapeHtml(product.categoryEn || product.categorySlug)}</a></nav><article><h1>${escapeHtml(h1Text)}${product.titleBn ? ` (${escapeHtml(product.titleBn)})` : ''}</h1><p><strong>${escapeHtml(priceLabel)}</strong> · ${inStock ? 'In Stock' : 'Out of Stock'}</p><p>Seller: ${escapeHtml(product.sellerName || 'BahariMart')}</p><p>${escapeHtml(descText)}</p></article></main>`;
    return {
      statusCode: 200,
      title: seoMeta?.seoTitleEn || `${product.titleEn} — ${siteName}`,
      description: descText.slice(0, 160),
      canonicalUrl,
      robots: seoMeta?.robotsPolicy || 'index, follow',
      ogType: 'product',
      ogImage:
        seoMeta?.ogImage ||
        (product.imageUrl
          ? product.imageUrl.startsWith('http')
            ? product.imageUrl
            : `${baseUrl}${product.imageUrl}`
          : undefined),
      hreflang:
        seoMeta?.hreflang && Object.keys(seoMeta.hreflang).length > 0
          ? seoMeta.hreflang
          : buildDefaultHreflang(canonicalUrl),
      jsonLd: db.seoConfig?.enableJsonLdProduct
        ? buildProductGraphJsonLd(product, canonicalUrl, baseUrl, db, pim)
        : undefined,
      bodyHtml,
    };
  }

  // Category archive (/category/:slug)
  if (cleanPath.startsWith('/category/')) {
    const slug = decodeURIComponent(cleanPath.slice('/category/'.length));
    const cat = db.categories.find((c) => c.slug === slug);
    const matchingProducts = db.products.filter(
      (p) => p.categorySlug === slug && isProductPublishable(p, db.sellers)
    );
    if (!cat && matchingProducts.length === 0) {
      return {
        statusCode: 404,
        title: `Category Not Found — ${siteName}`,
        description: 'The requested category does not exist.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Category Not Found</h1><p>The requested category does not exist.</p><a href="/">Return to BahariMart</a></main>`,
      };
    }
    const seoMeta = cat ? pim?.getSeoMetadata('CATEGORY', cat.id) : null;
    const title = seoMeta?.seoTitleEn || (cat ? `${cat.nameEn} (${cat.nameBn}) — ${siteName}` : `${slug} — ${siteName}`);
    const desc = seoMeta?.metaDescEn || cat?.descriptionEn || defaultDesc;
    const canonicalUrl = seoMeta?.canonicalUrl || `${baseUrl}/category/${encodeURIComponent(slug)}`;
    return {
      statusCode: 200,
      title,
      description: desc.slice(0, 160),
      canonicalUrl,
      robots: facetedQuery ? 'noindex, follow' : seoMeta?.robotsPolicy || 'index, follow',
      ogType: 'website',
      hreflang: buildDefaultHreflang(canonicalUrl),
      jsonLd: buildCollectionJsonLd(title, desc, canonicalUrl, baseUrl, matchingProducts),
      bodyHtml: `<main data-ssr="true"><h1>${escapeHtml(seoMeta?.h1En || title)}</h1><p>${escapeHtml(desc)}</p>${renderProductListHtml(matchingProducts, 20)}</main>`,
    };
  }

  // Brand landing page (/brand/:slug)
  if (cleanPath.startsWith('/brand/')) {
    const slug = decodeURIComponent(cleanPath.slice('/brand/'.length));
    const brand = db.brands.find((b) => b.slug === slug);
    if (!brand) {
      return {
        statusCode: 404,
        title: `Brand Not Found — ${siteName}`,
        description: 'The requested brand does not exist.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Brand Not Found</h1><a href="/">Return to BahariMart</a></main>`,
      };
    }
    const brandProducts = db.products.filter(
      (p) => p.brandId === brand.id && isProductPublishable(p, db.sellers)
    );
    const seoMeta = pim?.getSeoMetadata('BRAND', brand.id);
    const title = seoMeta?.seoTitleEn || `${brand.nameEn} Official Products — ${siteName}`;
    const desc = seoMeta?.metaDescEn || brand.descriptionEn || `Shop verified ${brand.nameEn} products on BahariMart Bangladesh.`;
    const canonicalUrl = seoMeta?.canonicalUrl || `${baseUrl}/brand/${encodeURIComponent(brand.slug)}`;
    return {
      statusCode: 200,
      title,
      description: desc.slice(0, 160),
      canonicalUrl,
      robots: facetedQuery ? 'noindex, follow' : seoMeta?.robotsPolicy || 'index, follow',
      ogType: 'website',
      hreflang: buildDefaultHreflang(canonicalUrl),
      jsonLd: buildCollectionJsonLd(brand.nameEn, desc, canonicalUrl, baseUrl, brandProducts),
      bodyHtml: `<main data-ssr="true"><h1>${escapeHtml(brand.nameEn)}</h1><p>${escapeHtml(desc)}</p>${renderProductListHtml(brandProducts, 20)}</main>`,
    };
  }

  // Manual & Dynamic Collection landing page (/collection/:slug)
  if (cleanPath.startsWith('/collection/')) {
    const slug = decodeURIComponent(cleanPath.slice('/collection/'.length));
    const col = pim?.listCollections().find((c) => c.slug === slug && c.status === 'ACTIVE');
    if (!col) {
      return {
        statusCode: 404,
        title: `Collection Not Found — ${siteName}`,
        description: 'The requested collection does not exist.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Collection Not Found</h1><a href="/">Return to BahariMart</a></main>`,
      };
    }
    const colProducts = evaluateCollectionProducts({
      collection: col,
      products: db.products,
      sellers: db.sellers,
      reviews: db.reviews,
      productAttrValues: pim?.listProductAttributeValues() || [],
      sellerOffers: pim?.listSellerOffers() || [],
    });
    const seoMeta = pim?.getSeoMetadata('COLLECTION', col.id);
    const title = seoMeta?.seoTitleEn || `${col.nameEn} — ${siteName}`;
    const desc = seoMeta?.metaDescEn || col.descriptionEn || defaultDesc;
    const canonicalUrl = seoMeta?.canonicalUrl || `${baseUrl}/collection/${encodeURIComponent(col.slug)}`;
    const defaultRobots = col.seoIndexable ? 'index, follow' : 'noindex, follow';
    return {
      statusCode: 200,
      title,
      description: desc.slice(0, 160),
      canonicalUrl,
      robots: facetedQuery ? 'noindex, follow' : seoMeta?.robotsPolicy || defaultRobots,
      ogType: 'website',
      hreflang: buildDefaultHreflang(canonicalUrl),
      jsonLd: buildCollectionJsonLd(col.nameEn, desc, canonicalUrl, baseUrl, colProducts),
      bodyHtml: `<main data-ssr="true"><h1>${escapeHtml(col.nameEn)}</h1><p>${escapeHtml(desc)}</p>${renderProductListHtml(colProducts, 20)}</main>`,
    };
  }

  // Public Offer / Campaign page (/offer/:slug)
  if (cleanPath.startsWith('/offer/')) {
    const slug = decodeURIComponent(cleanPath.slice('/offer/'.length));
    const promo = pim
      ?.listPromotionRules()
      .find((p) => p.slug === slug && p.status === 'ACTIVE' && p.publicVisible);
    if (!promo) {
      return {
        statusCode: 404,
        title: `Offer Not Found — ${siteName}`,
        description: 'This promotional campaign is no longer active.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Offer Not Found</h1><a href="/offers">View active offers</a></main>`,
      };
    }
    const seoMeta = pim?.getSeoMetadata('OFFER', promo.id);
    const title = seoMeta?.seoTitleEn || `${promo.nameEn} — ${siteName}`;
    const desc = seoMeta?.metaDescEn || promo.descriptionEn || defaultDesc;
    const canonicalUrl = seoMeta?.canonicalUrl || `${baseUrl}/offer/${encodeURIComponent(promo.slug)}`;
    return {
      statusCode: 200,
      title,
      description: desc.slice(0, 160),
      canonicalUrl,
      robots: seoMeta?.robotsPolicy || 'index, follow',
      ogType: 'website',
      hreflang: buildDefaultHreflang(canonicalUrl),
      bodyHtml: `<main data-ssr="true"><h1>${escapeHtml(promo.nameEn)}</h1><p>${escapeHtml(desc)}</p></main>`,
    };
  }

  // Bundle landing page (/bundle/:slug)
  if (cleanPath.startsWith('/bundle/')) {
    const slug = decodeURIComponent(cleanPath.slice('/bundle/'.length));
    const bundle = pim?.getBundleBySlug(slug);
    if (!bundle || bundle.status !== 'ACTIVE') {
      return {
        statusCode: 404,
        title: `Bundle Not Found — ${siteName}`,
        description: 'The requested bundle offer is not available.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Bundle Not Found</h1><a href="/">Return to BahariMart</a></main>`,
      };
    }
    const avail = computeBundleAvailabilityAndPricing({
      bundle,
      products: db.products,
      sellers: db.sellers,
    });
    const canonicalUrl = `${baseUrl}/bundle/${encodeURIComponent(bundle.slug)}`;
    const title = `${bundle.titleEn} — ${siteName}`;
    const desc = `Save ${avail.savingsPct}% on ${bundle.titleEn} (৳${poishaToBdt(avail.bundlePricePoisha)}) at BahariMart Bangladesh.`;
    return {
      statusCode: 200,
      title,
      description: desc,
      canonicalUrl,
      robots: 'index, follow',
      ogType: 'product',
      hreflang: buildDefaultHreflang(canonicalUrl),
      bodyHtml: `<main data-ssr="true"><h1>${escapeHtml(bundle.titleEn)}</h1><p>${escapeHtml(desc)}</p></main>`,
    };
  }

  // Vendor storefront (/vendor/:slug or /store/:slug)
  if (cleanPath.startsWith('/vendor/') || cleanPath.startsWith('/store/')) {
    const prefix = cleanPath.startsWith('/vendor/') ? '/vendor/' : '/store/';
    const slug = decodeURIComponent(cleanPath.slice(prefix.length));
    const seller = db.sellers.find((s) => (s.slug === slug || s.id === slug) && s.status === 'ACTIVE');
    if (!seller) {
      return {
        statusCode: 404,
        title: `Store Not Found — ${siteName}`,
        description: 'This vendor storefront is not available.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Store Not Found</h1><p>This vendor storefront is not available.</p><a href="/">Return to BahariMart</a></main>`,
      };
    }
    const sellerProducts = db.products.filter(
      (p) => p.sellerId === seller.id && isProductPublishable(p, db.sellers)
    );
    const desc = `Shop verified products from ${seller.storeName} (${seller.city}) on BahariMart Bangladesh.`;
    const canonicalUrl = `${baseUrl}/vendor/${encodeURIComponent(seller.slug)}`;
    return {
      statusCode: 200,
      title: `${seller.storeName} — ${siteName}`,
      description: desc,
      canonicalUrl,
      robots: facetedQuery ? 'noindex, follow' : 'index, follow',
      ogType: 'website',
      hreflang: buildDefaultHreflang(canonicalUrl),
      bodyHtml: `<main data-ssr="true"><h1>${escapeHtml(seller.storeName)}</h1><p>${escapeHtml(desc)}</p>${renderProductListHtml(sellerProducts, 20)}</main>`,
    };
  }

  // Tag pages: Default NOINDEX unless explicitly approved via seo_metadata (Section 6 & 17)
  if (cleanPath.startsWith('/tag/')) {
    const slug = decodeURIComponent(cleanPath.slice('/tag/'.length));
    const tag = db.tags.find((t) => t.slug === slug);
    const seoMeta = tag ? pim?.getSeoMetadata('TAG', tag.id) : null;
    const canonicalUrl = `${baseUrl}/tag/${encodeURIComponent(slug)}`;
    const robots = facetedQuery ? 'noindex, follow' : seoMeta?.robotsPolicy || 'noindex, follow';
    return {
      statusCode: 200,
      title: seoMeta?.seoTitleEn || `${tag?.nameEn || slug} — ${siteName}`,
      description: seoMeta?.metaDescEn || defaultDesc,
      canonicalUrl,
      robots,
      ogType: 'website',
      bodyHtml: `<main data-ssr="true"><h1>${escapeHtml(tag?.nameEn || slug)}</h1><p>${escapeHtml(seoMeta?.metaDescEn || defaultDesc)}</p></main>`,
    };
  }

  // Topic, Post, Page, Author, Publisher, Event
  if (cleanPath.startsWith('/topic/')) {
    const slug = decodeURIComponent(cleanPath.slice('/topic/'.length));
    const topic = db.topics.find((t) => t.slug === slug && t.status === 'ACTIVE');
    const builtInTopic = TOPICS.find((t) => t.slug === slug);
    if (!topic && !builtInTopic) {
      return {
        statusCode: 404,
        title: `Topic Not Found — ${siteName}`,
        description: 'The requested topic could not be found.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Topic Not Found</h1><a href="/">Return to BahariMart</a></main>`,
      };
    }
    const title = `${topic?.titleEn || builtInTopic?.titleEn || slug} — ${siteName}`;
    const desc = topic?.descEn || defaultDesc;
    return {
      statusCode: 200,
      title,
      description: desc,
      canonicalUrl: `${baseUrl}/topic/${encodeURIComponent(slug)}`,
      robots: facetedQuery ? 'noindex, follow' : 'index, follow',
      ogType: 'website',
      bodyHtml: `<main data-ssr="true"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(desc)}</p></main>`,
    };
  }

  if (cleanPath.startsWith('/post/')) {
    const slug = decodeURIComponent(cleanPath.slice('/post/'.length));
    const post = db.posts.find((p) => p.slug === slug && p.status === 'PUBLISHED');
    if (!post) {
      return {
        statusCode: 404,
        title: `Article Not Found — ${siteName}`,
        description: 'The requested article was not found.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Article Not Found</h1><a href="/">Return to BahariMart</a></main>`,
      };
    }
    const desc = (post.excerptEn || defaultDesc).slice(0, 160);
    return {
      statusCode: 200,
      title: `${post.titleEn} — ${siteName}`,
      description: desc,
      canonicalUrl: `${baseUrl}/post/${encodeURIComponent(post.slug)}`,
      robots: 'index, follow',
      ogType: 'article',
      bodyHtml: `<main data-ssr="true"><article><h1>${escapeHtml(post.titleEn)}</h1><p>${escapeHtml(desc)}</p></article></main>`,
    };
  }

  if (cleanPath.startsWith('/page/')) {
    const slug = decodeURIComponent(cleanPath.slice('/page/'.length));
    const pg = db.pages.find((p) => p.slug === slug && p.status === 'PUBLISHED');
    if (!pg) {
      return {
        statusCode: 404,
        title: `Page Not Found — ${siteName}`,
        description: 'The requested page was not found.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        bodyHtml: `<main data-ssr="true"><h1>Page Not Found</h1><a href="/">Return to BahariMart</a></main>`,
      };
    }
    const desc = (pg.subtitleEn || defaultDesc).slice(0, 160);
    return {
      statusCode: 200,
      title: `${pg.titleEn} — ${siteName}`,
      description: desc,
      canonicalUrl: `${baseUrl}/page/${encodeURIComponent(pg.slug)}`,
      robots: 'index, follow',
      ogType: 'website',
      bodyHtml: `<main data-ssr="true"><article><h1>${escapeHtml(pg.titleEn)}</h1><p>${escapeHtml(desc)}</p></article></main>`,
    };
  }

  if (
    cleanPath.startsWith('/author/') ||
    cleanPath.startsWith('/publisher/') ||
    cleanPath.startsWith('/event/')
  ) {
    return {
      statusCode: 200,
      title: `${siteName} Catalog`,
      description: defaultDesc,
      canonicalUrl: `${baseUrl}${cleanPath}`,
      robots: facetedQuery ? 'noindex, follow' : 'index, follow',
      ogType: 'website',
      bodyHtml: `<main data-ssr="true"><h1>${escapeHtml(siteName)} Catalog</h1><p>${escapeHtml(defaultDesc)}</p></main>`,
    };
  }

  return {
    statusCode: 404,
    title: `404 Page Not Found — ${siteName}`,
    description: 'The requested page does not exist on BahariMart.',
    canonicalUrl: `${baseUrl}${cleanPath}`,
    robots: 'noindex, nofollow',
    ogType: 'website',
    bodyHtml: `<main data-ssr="true"><h1>404 Page Not Found</h1><p>The requested page does not exist on BahariMart.</p><a href="/">Return to BahariMart</a></main>`,
  };
}

export function injectSsrMetadataIntoHtml(templateHtml: string, meta: SsrRouteMetadata): string {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeCanonical = escapeHtml(meta.canonicalUrl);
  const safeRobots = escapeHtml(meta.robots);

  const hreflangTags = meta.hreflang
    ? Object.entries(meta.hreflang).map(
        ([lang, href]) => `<link rel="alternate" hreflang="${escapeHtml(lang)}" href="${escapeHtml(href)}" />`
      )
    : [];

  const headTags = [
    `<meta name="robots" content="${safeRobots}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<link rel="manifest" href="/manifest.webmanifest" />`,
    meta.faviconUrl ? `<link rel="icon" href="${escapeHtml(meta.faviconUrl)}" />` : '',
    ...hreflangTags,
    `<meta property="og:type" content="${meta.ogType}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    meta.ogImage ? `<meta property="og:image" content="${escapeHtml(meta.ogImage)}" />` : '',
    meta.jsonLd
      ? `<script type="application/ld+json">${escapeJsonLd(meta.jsonLd)}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  let html = templateHtml.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  html = html.replace('</head>', `    ${headTags}\n  </head>`);
  if (meta.bodyHtml) {
    html = html.replace(/<div\s+id="root"\s*>\s*<\/div>/i, `<div id="root">${meta.bodyHtml}</div>`);
  }
  return html;
}
