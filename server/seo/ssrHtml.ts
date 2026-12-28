import { isProductPublishable, type ProductRecord } from '../../src/shared/commerce';
import { TOPICS } from '../../src/shared/router';
import type { DatabaseState } from '../db/store';

export interface SsrRouteMetadata {
  statusCode: number;
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogType: 'website' | 'product' | 'article';
  ogImage?: string;
  jsonLd?: Record<string, unknown>;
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

function buildProductJsonLd(product: ProductRecord, canonicalUrl: string, baseUrl: string): Record<string, unknown> {
  const prices = product.variants.map((v) => v.priceBdt).filter((p) => Number.isFinite(p) && p > 0);
  const lowPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const highPrice = prices.length > 0 ? Math.max(...prices) : lowPrice;
  const inStock = product.variants.some((v) => v.unlimitedStock || v.stock - v.reservedStock > 0);
  const image = product.imageUrl
    ? product.imageUrl.startsWith('http')
      ? product.imageUrl
      : `${baseUrl}${product.imageUrl}`
    : undefined;

  return {
    '@context': 'https://schema.org',
    '@type': product.productType === 'book' ? 'Book' : 'Product',
    name: product.titleEn || product.titleBn,
    description: product.descriptionEn || product.subtitleEn,
    sku: product.variants[0]?.sku || product.id,
    ...(image ? { image: [image] } : {}),
    brand: {
      '@type': 'Brand',
      name: product.sellerName || 'BahariMart',
    },
    ...(product.bookMeta?.isbn ? { isbn: product.bookMeta.isbn } : {}),
    ...(product.bookMeta?.authorName
      ? { author: { '@type': 'Person', name: product.bookMeta.authorName } }
      : {}),
    offers: {
      '@type': prices.length > 1 && lowPrice !== highPrice ? 'AggregateOffer' : 'Offer',
      url: canonicalUrl,
      priceCurrency: 'BDT',
      ...(prices.length > 1 && lowPrice !== highPrice
        ? { lowPrice, highPrice, offerCount: product.variants.length }
        : { price: lowPrice }),
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    },
  };
}

export function resolveSsrRouteMetadata(
  pathname: string,
  db: DatabaseState,
  baseUrlRaw: string
): SsrRouteMetadata {
  const baseUrl = baseUrlRaw.replace(/\/+$/, '');
  const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';
  const siteName = 'BahariMart';
  const defaultDesc =
    db.seoConfig?.defaultMetaDescEn ||
    'BahariMart Bangladesh — Authentic Organic Pantry, Classic Bengali Books, and Instant Digital Products.';

  if (PRIVATE_NOINDEX_PREFIXES.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`))) {
    return {
      statusCode: 200,
      title: `${siteName} Workspace`,
      description: defaultDesc,
      canonicalUrl: `${baseUrl}${cleanPath}`,
      robots: 'noindex, nofollow',
      ogType: 'website',
    };
  }

  if (STATIC_PUBLIC_PATHS.has(cleanPath)) {
    const labelMap: Record<string, string> = {
      '/': 'BahariMart — Authentic Bangladesh Organic Pantry, Books & Digital Marketplace',
      '/books': 'Books & E-Books — BahariMart Bangladesh',
      '/digital': 'Digital Products, Forms & Templates — BahariMart Bangladesh',
      '/physical': 'Organic Pantry & Physical Superstore — BahariMart Bangladesh',
      '/offers': 'Active Offers & Promo Codes — BahariMart Bangladesh',
      '/blog': 'Editorial Journal & Guides — BahariMart Bangladesh',
    };
    return {
      statusCode: 200,
      title: labelMap[cleanPath] || `${siteName} Bangladesh`,
      description: defaultDesc,
      canonicalUrl: `${baseUrl}${cleanPath === '/' ? '' : cleanPath}`,
      robots: 'index, follow',
      ogType: 'website',
      jsonLd: db.seoConfig?.enableJsonLdOrganization
        ? {
            '@context': 'https://schema.org',
            '@type': 'Organization',
            name: 'BahariMart',
            url: baseUrl,
          }
        : undefined,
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
      };
    }
    const canonicalUrl = `${baseUrl}/product/${encodeURIComponent(product.slug)}`;
    return {
      statusCode: 200,
      title: `${product.titleEn} — ${siteName}`,
      description: (product.descriptionEn || product.subtitleEn || defaultDesc).slice(0, 160),
      canonicalUrl,
      robots: 'index, follow',
      ogType: 'product',
      ogImage: product.imageUrl
        ? product.imageUrl.startsWith('http')
          ? product.imageUrl
          : `${baseUrl}${product.imageUrl}`
        : undefined,
      jsonLd: db.seoConfig?.enableJsonLdProduct
        ? buildProductJsonLd(product, canonicalUrl, baseUrl)
        : undefined,
    };
  }

  // Category archive (/category/:slug)
  if (cleanPath.startsWith('/category/')) {
    const slug = decodeURIComponent(cleanPath.slice('/category/'.length));
    const cat = db.categories.find((c) => c.slug === slug);
    const hasProducts = db.products.some(
      (p) => p.categorySlug === slug && isProductPublishable(p, db.sellers)
    );
    if (!cat && !hasProducts) {
      return {
        statusCode: 404,
        title: `Category Not Found — ${siteName}`,
        description: 'The requested category does not exist.',
        canonicalUrl: `${baseUrl}${cleanPath}`,
        robots: 'noindex, nofollow',
        ogType: 'website',
      };
    }
    const title = cat ? `${cat.nameEn} (${cat.nameBn}) — ${siteName}` : `${slug} — ${siteName}`;
    return {
      statusCode: 200,
      title,
      description: cat?.descriptionEn || defaultDesc,
      canonicalUrl: `${baseUrl}/category/${encodeURIComponent(slug)}`,
      robots: 'index, follow',
      ogType: 'website',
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
      };
    }
    return {
      statusCode: 200,
      title: `${seller.storeName} — ${siteName}`,
      description: `Shop verified products from ${seller.storeName} (${seller.city}) on BahariMart Bangladesh.`,
      canonicalUrl: `${baseUrl}/vendor/${encodeURIComponent(seller.slug)}`,
      robots: 'index, follow',
      ogType: 'website',
    };
  }

  // Topic, Tag, Author, Publisher, Event, Post, Page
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
      };
    }
    return {
      statusCode: 200,
      title: `${topic?.titleEn || builtInTopic?.titleEn || slug} — ${siteName}`,
      description: topic?.descEn || defaultDesc,
      canonicalUrl: `${baseUrl}/topic/${encodeURIComponent(slug)}`,
      robots: 'index, follow',
      ogType: 'website',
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
      };
    }
    return {
      statusCode: 200,
      title: `${post.titleEn} — ${siteName}`,
      description: (post.excerptEn || defaultDesc).slice(0, 160),
      canonicalUrl: `${baseUrl}/post/${encodeURIComponent(post.slug)}`,
      robots: 'index, follow',
      ogType: 'article',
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
      };
    }
    return {
      statusCode: 200,
      title: `${pg.titleEn} — ${siteName}`,
      description: (pg.subtitleEn || defaultDesc).slice(0, 160),
      canonicalUrl: `${baseUrl}/page/${encodeURIComponent(pg.slug)}`,
      robots: 'index, follow',
      ogType: 'website',
    };
  }

  if (
    cleanPath.startsWith('/tag/') ||
    cleanPath.startsWith('/author/') ||
    cleanPath.startsWith('/publisher/') ||
    cleanPath.startsWith('/event/')
  ) {
    return {
      statusCode: 200,
      title: `${siteName} Catalog`,
      description: defaultDesc,
      canonicalUrl: `${baseUrl}${cleanPath}`,
      robots: 'index, follow',
      ogType: 'website',
    };
  }

  // Unknown route -> Real HTTP 404 (fixes E05 soft-404 catch-all)
  return {
    statusCode: 404,
    title: `404 Page Not Found — ${siteName}`,
    description: 'The requested page does not exist on BahariMart.',
    canonicalUrl: `${baseUrl}${cleanPath}`,
    robots: 'noindex, nofollow',
    ogType: 'website',
  };
}

export function injectSsrMetadataIntoHtml(templateHtml: string, meta: SsrRouteMetadata): string {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeCanonical = escapeHtml(meta.canonicalUrl);
  const safeRobots = escapeHtml(meta.robots);

  const headTags = [
    `<meta name="robots" content="${safeRobots}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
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
  return html.replace('</head>', `    ${headTags}\n  </head>`);
}
