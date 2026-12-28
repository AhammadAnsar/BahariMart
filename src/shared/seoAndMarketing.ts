import { isProductPublishable, type ProductRecord, type SellerRecord } from './commerce';
import type { PageRecord, PostRecord } from './cms';

export interface SeoConfig {
  canonicalBaseUrl: string;
  siteTitleTemplate: string;
  defaultMetaDescEn: string;
  defaultMetaDescBn: string;
  googleSiteVerification: string;
  bingSiteVerification: string;
  enableJsonLdProduct: boolean;
  enableJsonLdOrganization: boolean;
  robotsTxtExtra: string;
  llmsTxtSummary: string;
  updatedAt: string;
}

export interface RedirectionRule {
  id: string;
  sourcePath: string;
  targetPath: string;
  statusCode: 301 | 302;
  hits: number;
  active: boolean;
  createdAt: string;
}

export interface SeoAuditIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  entityType: 'product' | 'post' | 'page' | 'system';
  entityId: string;
  entityTitle: string;
  message: string;
  recommendation: string;
}

export interface SeoAuditReport {
  score: number;
  checkedCount: number;
  errorsCount: number;
  warningsCount: number;
  issues: SeoAuditIssue[];
  internalLinkSuggestions: Array<{
    fromTitle: string;
    fromSlug: string;
    suggestedTargetTitle: string;
    suggestedTargetPath: string;
    matchedKeyword: string;
  }>;
  auditedAt: string;
}

export interface MarketingConfig {
  facebookPixelId: string;
  facebookCatalogEnabled: boolean;
  instagramShopEnabled: boolean;
  googleMerchantId: string;
  googleMerchantEnabled: boolean;
  whatsappBusinessNumber: string;
  whatsappGreetingBn: string;
  whatsappGreetingEn: string;
  updatedAt: string;
}

export type CampaignChannel = 'FACEBOOK' | 'INSTAGRAM' | 'GOOGLE_SHOPPING' | 'WHATSAPP' | 'EMAIL';

export interface AdCampaignRecord {
  id: string;
  name: string;
  channel: CampaignChannel;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  budgetBdt: number;
  spentBdt: number;
  attributedRevenueBdt: number;
  clicks: number;
  conversions: number;
  targetUrl: string;
  startsAt: string;
  endsAt: string | null;
  createdAt: string;
}

export interface SocialPublishRecord {
  id: string;
  channel: 'FACEBOOK' | 'INSTAGRAM' | 'WHATSAPP';
  productId?: string;
  caption: string;
  linkUrl: string;
  status: 'SCHEDULED' | 'PUBLISHED';
  scheduledFor: string | null;
  publishedAt: string | null;
  createdAt: string;
}

export interface NewsletterSubscriberRecord {
  id: string;
  email: string;
  name: string;
  source: 'storefront-footer' | 'checkout' | 'admin';
  status: 'SUBSCRIBED' | 'UNSUBSCRIBED';
  subscribedAt: string;
}

export interface NewsletterCampaignRecord {
  id: string;
  subject: string;
  previewText: string;
  bodyText: string;
  status: 'DRAFT' | 'QUEUED_PROVIDER_REQUIRED' | 'SENT' | 'FAILED';
  recipientCount: number;
  sentAt: string | null;
  lastError?: string;
  createdAt: string;
}

export function createDefaultSeoConfig(nowIso = new Date().toISOString()): SeoConfig {
  return {
    canonicalBaseUrl: 'https://baharimart.com',
    siteTitleTemplate: '%title% — BahariMart Bangladesh',
    defaultMetaDescEn:
      'Shop authentic Bangladeshi organic honey, cold-pressed mustard oil, classic Bengali hardcover books, and editable digital forms with 64-district delivery.',
    defaultMetaDescBn:
      'সুন্দরবনের মধু, সরিষার তেল, বাংলা ধ্রুপদী বই ও তাৎক্ষণিক ডিজিটাল ফাইল — ৬৪ জেলায় হোম ডেলিভারি।',
    googleSiteVerification: '',
    bingSiteVerification: '',
    enableJsonLdProduct: true,
    enableJsonLdOrganization: true,
    robotsTxtExtra: 'Disallow: /wp-admin\nDisallow: /api/',
    llmsTxtSummary:
      'BahariMart is a multi-vendor Bangladeshi e-commerce platform offering authentic pantry essentials, printed books/e-books, and instant digital templates/forms across 64 districts.',
    updatedAt: nowIso,
  };
}

export function createDefaultMarketingConfig(nowIso = new Date().toISOString()): MarketingConfig {
  return {
    facebookPixelId: '',
    facebookCatalogEnabled: false,
    instagramShopEnabled: false,
    googleMerchantId: '',
    googleMerchantEnabled: true,
    whatsappBusinessNumber: '01970447979',
    whatsappGreetingBn: 'আসসালামু আলাইকুম! বাহারি-মার্ট সম্পর্কে জানতে মেসেজ করুন।',
    whatsappGreetingEn: 'Hello! Welcome to BahariMart Support & Order Desk.',
    updatedAt: nowIso,
  };
}

export function normalizeRedirectPath(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '/';
  const noOrigin = trimmed.replace(/^https?:\/\/[^/]+/i, '');
  const withSlash = noOrigin.startsWith('/') ? noOrigin : `/${noOrigin}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : '/';
}

export function resolveRedirectRule(
  pathname: string,
  rules: RedirectionRule[]
): RedirectionRule | null {
  const clean = normalizeRedirectPath(pathname);
  if (clean.startsWith('/api/') || clean.startsWith('/wp-admin')) {
    return null;
  }
  const match = rules.find(
    (r) =>
      r.active &&
      normalizeRedirectPath(r.sourcePath) === clean &&
      normalizeRedirectPath(r.targetPath) !== clean
  );
  return match || null;
}

function escapeXml(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateSitemapXml(
  baseUrl: string,
  products: ProductRecord[],
  posts: PostRecord[],
  pages: PageRecord[],
  topicSlugs: string[],
  options?: {
    sellers?: SellerRecord[];
    categories?: Array<{ slug: string; updatedAt?: string }>;
    brands?: Array<{ slug: string; updatedAt?: string }>;
    collections?: Array<{ slug: string; seoIndexable?: boolean; status?: string; updatedAt?: string }>;
    promotions?: Array<{ slug: string; publicVisible?: boolean; status?: string; updatedAt?: string }>;
    bundles?: Array<{ slug: string; status?: string; updatedAt?: string }>;
  }
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const urls: Array<{ loc: string; lastmod?: string; priority: string }> = [
    { loc: `${cleanBase}/`, priority: '1.0' },
    { loc: `${cleanBase}/books`, priority: '0.9' },
    { loc: `${cleanBase}/digital`, priority: '0.9' },
    { loc: `${cleanBase}/physical`, priority: '0.9' },
    { loc: `${cleanBase}/offers`, priority: '0.8' },
    { loc: `${cleanBase}/blog`, priority: '0.8' },
  ];

  const seenLoc = new Set(urls.map((u) => u.loc));
  const addUrl = (loc: string, priority: string, lastmod?: string) => {
    if (seenLoc.has(loc)) return;
    seenLoc.add(loc);
    urls.push({ loc, priority, lastmod });
  };

  for (const slug of topicSlugs) {
    addUrl(`${cleanBase}/topic/${encodeURIComponent(slug)}`, '0.7');
  }

  if (Array.isArray(options?.categories)) {
    for (const cat of options.categories) {
      if (!cat.slug) continue;
      addUrl(
        `${cleanBase}/category/${encodeURIComponent(cat.slug)}`,
        '0.8',
        cat.updatedAt?.slice(0, 10)
      );
    }
  }

  if (Array.isArray(options?.brands)) {
    for (const b of options.brands) {
      if (!b.slug) continue;
      addUrl(`${cleanBase}/brand/${encodeURIComponent(b.slug)}`, '0.7', b.updatedAt?.slice(0, 10));
    }
  }

  if (Array.isArray(options?.collections)) {
    for (const col of options.collections) {
      if (!col.slug || col.status !== 'ACTIVE' || col.seoIndexable === false) continue;
      addUrl(
        `${cleanBase}/collection/${encodeURIComponent(col.slug)}`,
        '0.8',
        col.updatedAt?.slice(0, 10)
      );
    }
  }

  if (Array.isArray(options?.promotions)) {
    for (const pr of options.promotions) {
      if (!pr.slug || pr.status !== 'ACTIVE' || pr.publicVisible === false) continue;
      addUrl(`${cleanBase}/offer/${encodeURIComponent(pr.slug)}`, '0.7', pr.updatedAt?.slice(0, 10));
    }
  }

  if (Array.isArray(options?.bundles)) {
    for (const bn of options.bundles) {
      if (!bn.slug || bn.status !== 'ACTIVE') continue;
      addUrl(`${cleanBase}/bundle/${encodeURIComponent(bn.slug)}`, '0.7', bn.updatedAt?.slice(0, 10));
    }
  }

  if (Array.isArray(options?.sellers)) {
    for (const seller of options.sellers) {
      if (seller.status !== 'ACTIVE' || !seller.slug) continue;
      addUrl(
        `${cleanBase}/vendor/${encodeURIComponent(seller.slug)}`,
        '0.7',
        seller.joinedAt?.slice(0, 10)
      );
    }
  }

  for (const p of products) {
    if (!isProductPublishable(p, options?.sellers)) continue;
    addUrl(
      `${cleanBase}/product/${encodeURIComponent(p.slug)}`,
      '0.8',
      p.createdAt?.slice(0, 10)
    );
  }
  for (const post of posts) {
    if (post.status !== 'PUBLISHED') continue;
    addUrl(
      `${cleanBase}/post/${encodeURIComponent(post.slug)}`,
      '0.7',
      (post.updatedAt || post.createdAt)?.slice(0, 10)
    );
  }
  for (const pg of pages) {
    if (pg.status !== 'PUBLISHED') continue;
    addUrl(
      `${cleanBase}/page/${encodeURIComponent(pg.slug)}`,
      '0.6',
      (pg.updatedAt || pg.createdAt)?.slice(0, 10)
    );
  }

  const nodes = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>${
          u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''
        }\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${nodes}\n</urlset>\n`;
}

export function generateRobotsTxt(baseUrl: string, seo: SeoConfig): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const lines = [
    'User-agent: *',
    'Allow: /',
    seo.robotsTxtExtra?.trim() || 'Disallow: /wp-admin\nDisallow: /api/',
    `Sitemap: ${cleanBase}/sitemap.xml`,
  ];
  return `${lines.join('\n')}\n`;
}

export function generateLlmsTxt(
  baseUrl: string,
  products: ProductRecord[],
  posts: PostRecord[],
  pages: PageRecord[],
  seo: SeoConfig,
  sellers?: SellerRecord[]
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const activeProducts = products.filter((p) => isProductPublishable(p, sellers)).slice(0, 25);
  const pubPosts = posts.filter((p) => p.status === 'PUBLISHED').slice(0, 10);
  const pubPages = pages.filter((p) => p.status === 'PUBLISHED').slice(0, 10);

  return [
    '# BahariMart',
    '',
    `> ${seo.llmsTxtSummary}`,
    '',
    `Canonical URL: ${cleanBase}`,
    '',
    '## Key Catalog Channels',
    `- [Books & E-Books](${cleanBase}/books)`,
    `- [Digital Products & Forms](${cleanBase}/digital)`,
    `- [Physical Superstore](${cleanBase}/physical)`,
    `- [Active Offers](${cleanBase}/offers)`,
    '',
    '## Featured Products',
    ...activeProducts.map(
      (p) =>
        `- [${p.titleEn}](${cleanBase}/product/${encodeURIComponent(p.slug)}): ৳${p.variants[0]?.priceBdt ?? 0} (${p.categoryEn})`
    ),
    '',
    '## Editorial & Guides',
    ...pubPosts.map((p) => `- [${p.titleEn}](${cleanBase}/post/${encodeURIComponent(p.slug)})`),
    ...pubPages.map((p) => `- [${p.titleEn}](${cleanBase}/page/${encodeURIComponent(p.slug)})`),
    '',
  ].join('\n');
}

export function generateGoogleMerchantFeedXml(
  baseUrl: string,
  products: ProductRecord[],
  sellers?: SellerRecord[]
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const items = products
    .filter((p) => isProductPublishable(p, sellers) && p.variants.length > 0)
    .map((p) => {
      const v0 = p.variants[0];
      const available =
        v0.unlimitedStock || v0.stock - v0.reservedStock > 0 ? 'in_stock' : 'out_of_stock';
      const link = `${cleanBase}/product/${encodeURIComponent(p.slug)}`;
      const img = p.imageUrl
        ? p.imageUrl.startsWith('http')
          ? p.imageUrl
          : `${cleanBase}${p.imageUrl}`
        : `${cleanBase}/favicon.ico`;

      return [
        '    <item>',
        `      <g:id>${escapeXml(v0.sku || p.id)}</g:id>`,
        `      <g:title>${escapeXml(p.titleEn)}</g:title>`,
        `      <g:description>${escapeXml(p.descriptionEn || p.subtitleEn)}</g:description>`,
        `      <g:link>${escapeXml(link)}</g:link>`,
        `      <g:image_link>${escapeXml(img)}</g:image_link>`,
        `      <g:availability>${available}</g:availability>`,
        `      <g:price>${v0.priceBdt} BDT</g:price>`,
        `      <g:brand>${escapeXml(p.sellerName || 'BahariMart')}</g:brand>`,
        `      <g:condition>new</g:condition>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    '  <channel>',
    '    <title>BahariMart Google Merchant Product Feed</title>',
    `    <link>${escapeXml(cleanBase)}</link>`,
    '    <description>Live BDT catalog feed from BahariMart Bangladesh</description>',
    items,
    '  </channel>',
    '</rss>',
  ].join('\n');
}

export function runCatalogSeoAudit(
  products: ProductRecord[],
  posts: PostRecord[],
  pages: PageRecord[],
  seo: SeoConfig,
  nowIso = new Date().toISOString()
): SeoAuditReport {
  const issues: SeoAuditIssue[] = [];
  let penalties = 0;

  // Duplicate slugs check
  const slugCount = new Map<string, number>();
  for (const p of products) {
    slugCount.set(p.slug, (slugCount.get(p.slug) ?? 0) + 1);
  }
  for (const [slug, count] of slugCount.entries()) {
    if (count > 1) {
      penalties += 6;
      issues.push({
        id: `dup-slug-${slug}`,
        severity: 'error',
        entityType: 'product',
        entityId: slug,
        entityTitle: slug,
        message: `Duplicate product slug "${slug}" (${count} items)`,
        recommendation: 'Give each product a distinct URL slug to avoid canonical collisions.',
      });
    }
  }

  for (const p of products.filter((item) => item.active)) {
    if (!p.descriptionEn || p.descriptionEn.trim().length < 40) {
      penalties += 2;
      issues.push({
        id: `desc-${p.id}`,
        severity: 'warning',
        entityType: 'product',
        entityId: p.id,
        entityTitle: p.titleEn,
        message: 'Product description is shorter than 40 characters.',
        recommendation: 'Expand descriptionEn/descriptionBn to 120–160 characters for rich snippets.',
      });
    }
    if (!p.imageUrl) {
      penalties += 2;
      issues.push({
        id: `img-${p.id}`,
        severity: 'warning',
        entityType: 'product',
        entityId: p.id,
        entityTitle: p.titleEn,
        message: 'Missing primary product image (Google Merchant & OG card impact).',
        recommendation: 'Assign a product image via Product Editor or Media Library.',
      });
    }
    if (p.productType === 'book' && (!p.bookMeta?.isbn || !p.bookMeta?.authorName)) {
      penalties += 1;
      issues.push({
        id: `book-meta-${p.id}`,
        severity: 'info',
        entityType: 'product',
        entityId: p.id,
        entityTitle: p.titleEn,
        message: 'Book is missing ISBN or Author structured schema fields.',
        recommendation: 'Add ISBN and Author name in Book Meta so Google Books JSON-LD is complete.',
      });
    }
  }

  for (const post of posts.filter((item) => item.status === 'PUBLISHED')) {
    if (!post.excerptEn || post.excerptEn.trim().length < 30) {
      penalties += 2;
      issues.push({
        id: `post-excerpt-${post.id}`,
        severity: 'warning',
        entityType: 'post',
        entityId: post.id,
        entityTitle: post.titleEn,
        message: 'Published blog post has short or missing meta excerpt.',
        recommendation: 'Write a 90–150 char excerptEn for search engine snippets.',
      });
    }
  }

  if (!seo.googleSiteVerification) {
    penalties += 3;
    issues.push({
      id: 'gsc-missing',
      severity: 'info',
      entityType: 'system',
      entityId: 'seo-config',
      entityTitle: 'Google Search Console',
      message: 'Google Search Console verification token is not configured.',
      recommendation: 'Paste your HTML meta verification code in Search Console settings.',
    });
  }

  // Internal link opportunities: match blog posts to active product keywords
  const internalLinkSuggestions: SeoAuditReport['internalLinkSuggestions'] = [];
  for (const post of posts.filter((x) => x.status === 'PUBLISHED').slice(0, 12)) {
    const haystack = `${post.titleEn} ${post.contentEn}`.toLowerCase();
    for (const prod of products.filter((x) => x.active)) {
      if (post.relatedProductIds.includes(prod.id)) continue;
      const kw = prod.keywords.find((k) => k.length >= 4 && haystack.includes(k.toLowerCase()));
      if (kw) {
        internalLinkSuggestions.push({
          fromTitle: post.titleEn,
          fromSlug: post.slug,
          suggestedTargetTitle: prod.titleEn,
          suggestedTargetPath: `/product/${prod.slug}`,
          matchedKeyword: kw,
        });
        if (internalLinkSuggestions.length >= 10) break;
      }
    }
    if (internalLinkSuggestions.length >= 10) break;
  }

  const checkedCount = products.length + posts.length + pages.length;
  const score = Math.max(35, Math.min(100, 100 - Math.min(60, penalties)));

  return {
    score,
    checkedCount,
    errorsCount: issues.filter((i) => i.severity === 'error').length,
    warningsCount: issues.filter((i) => i.severity === 'warning').length,
    issues: issues.slice(0, 40),
    internalLinkSuggestions,
    auditedAt: nowIso,
  };
}

export function sanitizeCustomCss(rawCss: string): string {
  return (rawCss || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<\/?style[^>]*>/gi, '')
    .replace(/<\/?script[^>]*>/gi, '')
    .replace(/@import\b[^;\n]*;?/gi, '')
    .replace(/@charset\b[^;\n]*;?/gi, '')
    .replace(/url\s*\([^)]*\)/gi, 'none')
    .replace(/expression\s*\(/gi, '')
    .replace(/-moz-binding\s*:[^;\n}]*/gi, '')
    .replace(/behavior\s*:[^;\n}]*/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/data:/gi, '')
    .slice(0, 12000);
}
