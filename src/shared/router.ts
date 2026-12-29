import type { Language, ProductRecord, ProductType } from './commerce';
import { getProductType, scoreCatalogMatch } from './commerce';

export type AdminTabRoute =
  | 'dashboard'
  | 'products'
  | 'product-new'
  | 'pim-hub'
  | 'brands'
  | 'categories'
  | 'attributes'
  | 'size-guides'
  | 'reviews'
  | 'wishlists'
  | 'operations'
  | 'fraud-check'
  | 'invoices'
  | 'couriers'
  | 'customers'
  | 'vendors'
  | 'finance'
  | 'studio'
  | 'posts'
  | 'pages'
  | 'media'
  | 'comments'
  | 'projects'
  | 'forms'
  | 'tags'
  | 'topics'
  | 'events'
  | 'offers'
  | 'marketing'
  | 'seo'
  | 'analytics'
  | 'access'
  | 'integrations'
  | 'branding'
  | 'settings'
  | 'profile'
  | 'migration'
  | 'cron';

export type AppRoute =
  | { kind: 'home' }
  | { kind: 'shop' }
  | { kind: 'product-type'; productType: ProductType }
  | { kind: 'author'; slug: string }
  | { kind: 'publisher'; slug: string }
  | { kind: 'category'; slug: string }
  | { kind: 'tag'; slug: string }
  | { kind: 'topic'; slug: string }
  | { kind: 'event'; slug: string }
  | { kind: 'vendor'; slug: string }
  | { kind: 'product'; slug: string }
  | { kind: 'blog' }
  | { kind: 'post'; slug: string }
  | { kind: 'page'; slug: string }
  | { kind: 'offers' }
  | { kind: 'search'; query: string }
  | { kind: 'checkout' }
  | { kind: 'track'; orderNumber?: string; phone?: string }
  | {
      kind: 'account';
      tab?: 'overview' | 'orders' | 'invoices' | 'downloads' | 'saved' | 'profile';
      phone?: string;
    }
  | { kind: 'seller' }
  | { kind: 'admin'; tab: AdminTabRoute };

export interface TopicDefinition {
  slug: string;
  titleBn: string;
  titleEn: string;
  descBn: string;
  descEn: string;
  categorySlugs: string[];
  keywords: string[];
}

export interface EventDefinition {
  slug: string;
  kickerBn: string;
  kickerEn: string;
  titleBn: string;
  titleEn: string;
  descBn: string;
  descEn: string;
  ctaBn: string;
  ctaEn: string;
  dateLabelBn: string;
  dateLabelEn: string;
  image: string;
  imageAlt: string;
  categorySlugs: string[];
  keywords: string[];
}

export const TOPICS: TopicDefinition[] = [
  {
    slug: 'sundarbans-pantry',
    titleBn: 'সুন্দরবন ও গ্রাম-বাংলার খাঁটি খাদ্য',
    titleEn: 'Sundarbans & Village Organic Pantry',
    descBn:
      'সাতক্ষীরার খলিশা মধু, সিরাজগঞ্জের কাঠের ঘানির সরিষার তেল, বগুড়ার দানাদার গাওয়া ঘি ও রাজশাহীর রোদে শুকানো আমের আচার।',
    descEn:
      'Single-origin raw honey from Satkhira, cold-pressed mustard oil, Bogura cultured cow ghee, and sun-cured mango achar.',
    categorySlugs: ['organic-pantry'],
    keywords: ['honey', 'modhu', 'mustard', 'ghee', 'achar'],
  },
  {
    slug: 'bangla-literature',
    titleBn: 'বাংলা ধ্রুপদী সাহিত্য ও প্রকাশনা',
    titleEn: 'Classic Bengali Literature & Editions',
    descBn:
      'বাংলাবাজার থেকে প্রকাশিত সংগ্রাহক হার্ডকভার সংস্করণ, চিরায়ত উপন্যাস ও শিক্ষামূলক প্রকাশনা।',
    descEn:
      'Collector cloth-bound Bengali literature editions and publishing house releases from Banglabazar.',
    categorySlugs: ['books'],
    keywords: ['book', 'boi', 'literature', 'বই'],
  },
  {
    slug: 'school-mpo-forms',
    titleBn: 'স্কুল-কলেজ এমপিও ও অফিস ফরম',
    titleEn: 'School, College MPO & Official Forms',
    descBn:
      'মাউশি এমপিও আবেদন ফাইল, উপবৃত্তি ফরম, বোর্ড রেজিস্ট্রেশন ও শিক্ষক রেজিস্টারের রেডি-টু-ইউজ এডিটেবল ডকুমেন্ট।',
    descEn:
      'Editable MS Word, Excel, and PDF packs for DSHE MPO applications, board registrations, stipends, and school registers.',
    categorySlugs: ['documents-forms', 'e-products'],
    keywords: ['mpo', 'form', 'document', 'register', 'এমপিও', 'ফরম'],
  },
  {
    slug: 'home-health-care',
    titleBn: 'হোম সেফটি, হেলথ ও ভেন্টিলেশন',
    titleEn: 'Home Safety, Health & Ventilation',
    descBn:
      'স্মার্ট ওয়াইফাই ক্যামেরা, ব্লাড গ্লুকোজ মনিটর, মশা নিধন ইউভি ল্যাম্প ও কিচেন-বাথরুম এক্সহস্ট ফ্যান।',
    descEn:
      'Smart WiFi security cameras, blood glucose monitoring meters, UV mosquito lamps, and rust-free exhaust fans.',
    categorySlugs: ['electronics-care'],
    keywords: ['fan', 'camera', 'glucose', 'mosquito', 'exhaust'],
  },
  {
    slug: 'tea-dates-gift',
    titleBn: 'শ্রীমঙ্গল চা ও প্রিমিয়াম খেজুর সংগ্রহ',
    titleEn: 'Sreemangal Estate Tea & Premium Dates',
    descBn:
      'সিলেটের সেকেন্ড-ফ্লাশ অর্থোডক্স পাতা চা এবং প্রিমিয়াম জাম্বো ক্রাউন মেডজুল খেজুর।',
    descEn:
      'Second-flush whole-leaf orthodox tea from Sreemangal paired with jumbo Medjool dates.',
    categorySlugs: ['tea-botanicals', 'dates-dryfruits'],
    keywords: ['tea', 'cha', 'dates', 'khejur'],
  },
];

export const EVENTS: EventDefinition[] = [
  {
    slug: 'organic-superstore',
    kickerBn: 'বাহারিমার্ট সুপারস্টোর ইভেন্ট · ৬৪ জেলায় হোম ডেলিভারি',
    kickerEn: 'BahariMart Superstore Event · 64-District Home Delivery',
    titleBn: 'খাঁটি দেশীয় অর্গানিক খাদ্য ও ধ্রুপদী বইয়ের নির্ভরযোগ্য ঠিকানা',
    titleEn: 'Authentic Bangladeshi Organic Pantry & Classic Books',
    descBn:
      'সুন্দরবনের মধু, কাঠের ঘানির সরিষার তেল, বগুড়ার দানাদার ঘি এবং বাংলা সাহিত্যের হার্ডকভার সংস্করণ—সরাসরি যাচাইকৃত উৎপাদক থেকে।',
    descEn:
      'Sundarbans raw honey, cold-pressed mustard oil, Bogura cow ghee, and classic Bengali hardcover editions directly from verified producers.',
    ctaBn: 'ইভেন্ট পেইজ দেখুন',
    ctaEn: 'Open Event Page',
    dateLabelBn: 'চলমান সিজনাল ক্যাম্পেইন · ৳১,৫০০+ অর্ডারে ফ্রি ডেলিভারি',
    dateLabelEn: 'Active Seasonal Campaign · Free Delivery over ৳1,500',
    image: '/src/assets/images/hero_bahari_editorial_1796528093056.jpg',
    imageAlt: 'Sundarbans wildflower honey, mustard seeds, and classic Bengali hardcover editions',
    categorySlugs: ['organic-pantry', 'books'],
    keywords: ['honey', 'oil', 'ghee', 'achar', 'book'],
  },
  {
    slug: 'boimela-classic-editions',
    kickerBn: 'বইমেলা ও প্রকাশনা ইভেন্ট · বাংলাবাজার ডাইরেক্ট',
    kickerEn: 'Book Fair & Publishing Event · Banglabazar Direct',
    titleBn: 'বাংলা ধ্রুপদী সাহিত্য ও সংগ্রাহক হার্ডকভার বইয়ের তাক',
    titleEn: 'Collector Hardcover Books & Literary Editions',
    descBn:
      'বাংলা সাহিত্য প্রেস থেকে প্রকাশিত সংগ্রাহক সংস্করণ ও শিক্ষাপ্রতিষ্ঠানের প্রয়োজনীয় ডকুমেন্টস—ঢাকা মেট্রোতে মাত্র ৳৬০ ডেলিভারি।',
    descEn:
      'Collector literary box sets and institutional academic editions with ৳60 Dhaka Metro delivery.',
    ctaBn: 'বইমেলা ইভেন্ট দেখুন',
    ctaEn: 'Explore Book Event',
    dateLabelBn: 'প্রকাশনা উৎসব · বিশেষ ছাড়ে সংগ্রাহক সংস্করণ',
    dateLabelEn: 'Publishing Showcase · Collector Editions on Offer',
    image: '/src/assets/images/banner_rokomari_books_1796557206760.jpg',
    imageAlt: 'Classic hardcover literature editions neatly stacked on a sunlit reading desk',
    categorySlugs: ['books', 'documents-forms'],
    keywords: ['book', 'boi', 'register', 'form'],
  },
  {
    slug: 'tea-harvest-festival',
    kickerBn: 'সিলেট এস্টেট বোটানিক্যালস ও বাহারিমার্ট অফিসিয়াল ইভেন্ট',
    kickerEn: 'Sylhet Estate Botanicals & BahariMart Official Event',
    titleBn: 'শ্রীমঙ্গলের অর্থোডক্স চা, খেজুর ও হোম-অফিস স্মার্ট সংগ্রহ',
    titleEn: 'Sreemangal Orthodox Tea, Dates & Home Essentials Fest',
    descBn:
      'একই কার্টে চা, খেজুর ও স্মার্ট হোম অ্যাপ্লায়েন্স অর্ডার করুন; স্বয়ংক্রিয় ভেন্ডর স্প্লিট ও ক্যাশ অন ডেলিভারিতে ঝামেলামুক্ত ডেলিভারি।',
    descEn:
      'Order estate tea, Medjool dates, and smart home electronics in one checkout with automated multi-vendor courier split.',
    ctaBn: 'উৎসব পেইজ দেখুন',
    ctaEn: 'View Festival Deals',
    dateLabelBn: 'এস্টেট হারভেস্ট ও হোম কেয়ার ফেস্ট',
    dateLabelEn: 'Estate Harvest & Home Care Fest',
    image: '/src/assets/images/prod_sylhet_tea_1796528093371.jpg',
    imageAlt: 'Sreemangal orthodox whole-leaf black tea served in a ceramic cup',
    categorySlugs: ['tea-botanicals', 'dates-dryfruits', 'electronics-care'],
    keywords: ['tea', 'dates', 'camera', 'fan', 'glucose'],
  },
];

const ADMIN_TAB_SEGMENTS: Record<string, AdminTabRoute> = {
  dashboard: 'dashboard',
  overview: 'dashboard',
  catalog: 'products',
  products: 'products',
  'product-new': 'product-new',
  'add-product': 'product-new',
  'pim-hub': 'pim-hub',
  pim: 'pim-hub',
  brands: 'brands',
  categories: 'categories',
  attributes: 'attributes',
  'size-guides': 'size-guides',
  reviews: 'reviews',
  wishlists: 'wishlists',
  orders: 'operations',
  operations: 'operations',
  returns: 'operations',
  'incomplete-checkouts': 'operations',
  'fraud-check': 'fraud-check',
  fraud: 'fraud-check',
  invoice: 'invoices',
  invoices: 'invoices',
  courier: 'couriers',
  couriers: 'couriers',
  shipping: 'couriers',
  logistics: 'couriers',
  customers: 'customers',
  sellers: 'vendors',
  vendors: 'vendors',
  marketplace: 'vendors',
  finance: 'finance',
  payments: 'finance',
  website: 'studio',
  studio: 'studio',
  builder: 'studio',
  posts: 'posts',
  pages: 'pages',
  media: 'media',
  comments: 'comments',
  projects: 'projects',
  forms: 'forms',
  tags: 'tags',
  topics: 'topics',
  events: 'events',
  offers: 'offers',
  promotions: 'offers',
  marketing: 'marketing',
  campaigns: 'marketing',
  seo: 'seo',
  analytics: 'analytics',
  reports: 'analytics',
  access: 'access',
  users: 'access',
  roles: 'access',
  integrations: 'integrations',
  plugins: 'integrations',
  webhooks: 'integrations',
  branding: 'branding',
  settings: 'settings',
  system: 'settings',
  profile: 'profile',
  me: 'profile',
  account: 'profile',
  import: 'migration',
  migration: 'migration',
  cron: 'cron',
};

const ADMIN_TAB_TO_SEGMENT: Record<AdminTabRoute, string> = {
  dashboard: '',
  products: 'products',
  'product-new': 'product-new',
  'pim-hub': 'pim-hub',
  brands: 'brands',
  categories: 'categories',
  attributes: 'attributes',
  'size-guides': 'size-guides',
  reviews: 'reviews',
  wishlists: 'wishlists',
  operations: 'orders',
  'fraud-check': 'fraud-check',
  invoices: 'invoices',
  couriers: 'couriers',
  customers: 'customers',
  vendors: 'vendors',
  finance: 'finance',
  studio: 'studio',
  posts: 'posts',
  pages: 'pages',
  media: 'media',
  comments: 'comments',
  projects: 'projects',
  forms: 'forms',
  tags: 'tags',
  topics: 'topics',
  events: 'events',
  offers: 'offers',
  marketing: 'marketing',
  seo: 'seo',
  analytics: 'analytics',
  access: 'access',
  integrations: 'integrations',
  branding: 'branding',
  settings: 'settings',
  profile: 'profile',
  migration: 'import',
  cron: 'cron',
};

export function slugifyTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/['"`]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

export function extractProductTags(
  products: ProductRecord[]
): Array<{ slug: string; label: string; count: number }> {
  const counts = new Map<string, { label: string; count: number }>();

  for (const product of products) {
    const seenForProduct = new Set<string>();
    const rawTags = [...product.keywords];
    for (const raw of rawTags) {
      const cleaned = raw.trim();
      if (!cleaned || cleaned.length < 2) continue;
      const slug = slugifyTag(cleaned);
      if (!slug || seenForProduct.has(slug)) continue;
      seenForProduct.add(slug);

      const existing = counts.get(slug);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(slug, { label: cleaned, count: 1 });
      }
    }
  }

  return Array.from(counts.entries())
    .map(([slug, info]) => ({ slug, label: info.label, count: info.count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function filterProductsByTag(products: ProductRecord[], tagSlug: string): ProductRecord[] {
  const normalizedTarget = slugifyTag(decodeURIComponent(tagSlug));
  if (!normalizedTarget) return [];
  return products.filter((p) => {
    const keywordMatch = p.keywords.some((kw) => slugifyTag(kw) === normalizedTarget);
    if (keywordMatch) return true;
    return scoreCatalogMatch(p, normalizedTarget.replace(/-/g, ' ')) > 0;
  });
}

export function filterProductsByTopic(
  products: ProductRecord[],
  topic: TopicDefinition
): ProductRecord[] {
  const catSet = new Set(topic.categorySlugs);
  const kwSet = new Set(topic.keywords.map((kw) => slugifyTag(kw)).filter(Boolean));
  return products.filter((p) => {
    if (catSet.has(p.categorySlug)) return true;
    return p.keywords.some((kw) => kwSet.has(slugifyTag(kw)));
  });
}

export function filterProductsByEvent(
  products: ProductRecord[],
  event: EventDefinition
): ProductRecord[] {
  const catSet = new Set(event.categorySlugs);
  const kwSet = new Set(event.keywords.map((kw) => slugifyTag(kw)).filter(Boolean));
  return products.filter((p) => {
    if (catSet.has(p.categorySlug)) return true;
    return p.keywords.some((kw) => kwSet.has(slugifyTag(kw)));
  });
}

export interface BookAuthorSummary {
  slug: string;
  nameEn: string;
  nameBn: string;
  bioEn?: string;
  bioBn?: string;
  count: number;
}

export interface BookPublisherSummary {
  slug: string;
  nameEn: string;
  nameBn: string;
  descEn?: string;
  descBn?: string;
  count: number;
}

export function extractBookAuthors(products: ProductRecord[]): BookAuthorSummary[] {
  const map = new Map<string, BookAuthorSummary>();
  for (const p of products) {
    if (getProductType(p) !== 'book' || !p.bookMeta?.authorSlug) continue;
    const key = p.bookMeta.authorSlug;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, {
        slug: key,
        nameEn: p.bookMeta.authorName,
        nameBn: p.bookMeta.authorNameBn || p.bookMeta.authorName,
        bioEn: p.bookMeta.authorBioEn,
        bioBn: p.bookMeta.authorBioBn,
        count: 1,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.nameEn.localeCompare(b.nameEn));
}

export function extractBookPublishers(products: ProductRecord[]): BookPublisherSummary[] {
  const map = new Map<string, BookPublisherSummary>();
  for (const p of products) {
    if (getProductType(p) !== 'book' || !p.bookMeta?.publisherSlug) continue;
    const key = p.bookMeta.publisherSlug;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, {
        slug: key,
        nameEn: p.bookMeta.publisherName,
        nameBn: p.bookMeta.publisherNameBn || p.bookMeta.publisherName,
        descEn: p.bookMeta.publisherDescEn,
        descBn: p.bookMeta.publisherDescBn,
        count: 1,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.nameEn.localeCompare(b.nameEn));
}

export function filterProductsByAuthor(products: ProductRecord[], authorSlug: string): ProductRecord[] {
  const target = slugifyTag(decodeURIComponent(authorSlug));
  return products.filter(
    (p) => getProductType(p) === 'book' && p.bookMeta && slugifyTag(p.bookMeta.authorSlug) === target
  );
}

export function filterProductsByPublisher(products: ProductRecord[], publisherSlug: string): ProductRecord[] {
  const target = slugifyTag(decodeURIComponent(publisherSlug));
  return products.filter(
    (p) => getProductType(p) === 'book' && p.bookMeta && slugifyTag(p.bookMeta.publisherSlug) === target
  );
}

export function filterProductsByType(products: ProductRecord[], productType: ProductType): ProductRecord[] {
  return products.filter((p) => getProductType(p) === productType);
}

export function parseAppRoute(pathname: string, search = ''): AppRoute {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const segments = cleanPath.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  const params = new URLSearchParams(search);

  if (segments.length === 0) {
    const q = params.get('q')?.trim();
    if (q) return { kind: 'search', query: q };
    return { kind: 'home' };
  }

  const [first, second] = segments;

  if (first === 'shop' || first === 'catalog' || first === 'store') {
    return { kind: 'shop' };
  }
  if (first === 'books') {
    return { kind: 'product-type', productType: 'book' };
  }
  if (first === 'digital' || first === 'digital-products') {
    return { kind: 'product-type', productType: 'digital' };
  }
  if (first === 'physical' || first === 'physical-products') {
    return { kind: 'product-type', productType: 'physical' };
  }
  if (first === 'author' && second) {
    return { kind: 'author', slug: second };
  }
  if (first === 'publisher' && second) {
    return { kind: 'publisher', slug: second };
  }
  if (first === 'category' && second) {
    return { kind: 'category', slug: second };
  }
  if (first === 'tag' && second) {
    return { kind: 'tag', slug: second };
  }
  if (first === 'topic' && second) {
    return { kind: 'topic', slug: second };
  }
  if (first === 'event' && second) {
    return { kind: 'event', slug: second };
  }
  if (first === 'vendor' && second) {
    return { kind: 'vendor', slug: second };
  }
  if (first === 'product' && second) {
    return { kind: 'product', slug: second };
  }
  if (first === 'blog' || first === 'posts') {
    return second ? { kind: 'post', slug: second } : { kind: 'blog' };
  }
  if (first === 'post' && second) {
    return { kind: 'post', slug: second };
  }
  if (first === 'page' && second) {
    return { kind: 'page', slug: second };
  }
  if (first === 'offers' || first === 'offer') {
    return { kind: 'offers' };
  }
  if (first === 'search') {
    return { kind: 'search', query: params.get('q')?.trim() || '' };
  }
  if (first === 'checkout') {
    return { kind: 'checkout' };
  }
  if (first === 'track-order' || first === 'track') {
    return {
      kind: 'track',
      orderNumber: params.get('orderNumber') || undefined,
      phone: params.get('phone') || undefined,
    };
  }
  if (first === 'account' || first === 'my-account' || first === 'customer') {
    const rawTab = (second || params.get('tab') || '').toLowerCase();
    const validTabs = new Set(['overview', 'orders', 'invoices', 'downloads', 'saved', 'profile']);
    return {
      kind: 'account',
      tab: validTabs.has(rawTab)
        ? (rawTab as 'overview' | 'orders' | 'invoices' | 'downloads' | 'saved' | 'profile')
        : undefined,
      phone: params.get('phone') || undefined,
    };
  }
  if (first === 'seller-center' || first === 'seller') {
    return { kind: 'seller' };
  }
  if (first === 'wp-admin' || first === 'admin') {
    const mapped = second ? ADMIN_TAB_SEGMENTS[second.toLowerCase()] : 'dashboard';
    return { kind: 'admin', tab: mapped || 'dashboard' };
  }

  return { kind: 'home' };
}

export function buildRoutePath(route: AppRoute): string {
  switch (route.kind) {
    case 'home':
      return '/';
    case 'shop':
      return '/shop';
    case 'product-type':
      return route.productType === 'book'
        ? '/books'
        : route.productType === 'digital'
          ? '/digital'
          : '/physical';
    case 'author':
      return `/author/${encodeURIComponent(route.slug)}`;
    case 'publisher':
      return `/publisher/${encodeURIComponent(route.slug)}`;
    case 'category':
      return `/category/${encodeURIComponent(route.slug)}`;
    case 'tag':
      return `/tag/${encodeURIComponent(route.slug)}`;
    case 'topic':
      return `/topic/${encodeURIComponent(route.slug)}`;
    case 'event':
      return `/event/${encodeURIComponent(route.slug)}`;
    case 'vendor':
      return `/vendor/${encodeURIComponent(route.slug)}`;
    case 'product':
      return `/product/${encodeURIComponent(route.slug)}`;
    case 'blog':
      return '/blog';
    case 'post':
      return `/post/${encodeURIComponent(route.slug)}`;
    case 'page':
      return `/page/${encodeURIComponent(route.slug)}`;
    case 'offers':
      return '/offers';
    case 'search': {
      const qs = new URLSearchParams();
      if (route.query.trim()) qs.set('q', route.query.trim());
      const qStr = qs.toString();
      return qStr ? `/search?${qStr}` : '/search';
    }
    case 'checkout':
      return '/checkout';
    case 'track': {
      const qs = new URLSearchParams();
      if (route.orderNumber) qs.set('orderNumber', route.orderNumber);
      if (route.phone) qs.set('phone', route.phone);
      const qStr = qs.toString();
      return qStr ? `/track-order?${qStr}` : '/track-order';
    }
    case 'account': {
      const qs = new URLSearchParams();
      if (route.phone) qs.set('phone', route.phone);
      const base = route.tab && route.tab !== 'overview' ? `/account/${route.tab}` : '/account';
      const qStr = qs.toString();
      return qStr ? `${base}?${qStr}` : base;
    }
    case 'seller':
      return '/seller-center';
    case 'admin': {
      const seg = ADMIN_TAB_TO_SEGMENT[route.tab];
      return seg ? `/wp-admin/${seg}` : '/wp-admin';
    }
  }
}

export function getRouteDocumentTitle(
  route: AppRoute,
  lang: Language,
  context?: {
    categoryName?: string;
    productTitle?: string;
    vendorName?: string;
    tagLabel?: string;
    authorName?: string;
    publisherName?: string;
    topicTitle?: string;
    eventTitle?: string;
    postTitle?: string;
    pageTitle?: string;
  }
): string {
  const brand = lang === 'bn' ? 'বাহারি-মার্ট' : 'BahariMart';
  switch (route.kind) {
    case 'home':
      return lang === 'bn'
        ? `${brand} — বাংলাদেশের আধুনিক মাল্টি-ভেন্ডর সুপারস্টোর`
        : `${brand} — Multi-Vendor Superstore Bangladesh`;
    case 'shop':
      return lang === 'bn' ? `শপ — সব পণ্য | ${brand}` : `Shop All Products — ${brand}`;
    case 'product-type':
      if (route.productType === 'book') {
        return lang === 'bn' ? `বই ও ই-বুক স্টোর — ${brand}` : `Books & E-Books Store — ${brand}`;
      }
      if (route.productType === 'digital') {
        return lang === 'bn'
          ? `ডিজিটাল প্রোডাক্ট ও ফরম — ${brand}`
          : `Digital Products & Downloads — ${brand}`;
      }
      return lang === 'bn' ? `ফিজিক্যাল পণ্য ও সুপারস্টোর — ${brand}` : `Physical Products — ${brand}`;
    case 'author':
      return `${context?.authorName || route.slug} (${lang === 'bn' ? 'লেখক' : 'Author'}) — ${brand}`;
    case 'publisher':
      return `${context?.publisherName || route.slug} (${lang === 'bn' ? 'প্রকাশনী' : 'Publisher'}) — ${brand}`;
    case 'category':
      return `${context?.categoryName || route.slug} — ${brand}`;
    case 'tag':
      return `#${context?.tagLabel || route.slug} — ${brand}`;
    case 'topic': {
      const fallbackTopic = TOPICS.find((item) => item.slug === route.slug);
      return `${context?.topicTitle || (fallbackTopic ? (lang === 'bn' ? fallbackTopic.titleBn : fallbackTopic.titleEn) : route.slug)} — ${brand}`;
    }
    case 'event': {
      const fallbackEv = EVENTS.find((item) => item.slug === route.slug);
      return `${context?.eventTitle || (fallbackEv ? (lang === 'bn' ? fallbackEv.titleBn : fallbackEv.titleEn) : route.slug)} — ${brand}`;
    }
    case 'vendor':
      return `${context?.vendorName || route.slug} — ${brand}`;
    case 'product':
      return `${context?.productTitle || route.slug} — ${brand}`;
    case 'blog':
      return lang === 'bn' ? `ব্লগ ও আর্টিকেল — ${brand}` : `Editorial Blog & Guides — ${brand}`;
    case 'post':
      return `${context?.postTitle || route.slug} — ${brand}`;
    case 'page':
      return `${context?.pageTitle || route.slug} — ${brand}`;
    case 'offers':
      return lang === 'bn' ? `অফার ও প্রোমো কোড — ${brand}` : `Live Offers & Promos — ${brand}`;
    case 'search':
      return route.query
        ? `${lang === 'bn' ? 'সার্চ' : 'Search'}: ${route.query} — ${brand}`
        : `${lang === 'bn' ? 'সার্চ' : 'Search'} — ${brand}`;
    case 'checkout':
      return `${lang === 'bn' ? 'চেকআউট' : 'Checkout'} — ${brand}`;
    case 'track':
      return `${lang === 'bn' ? 'অর্ডার ট্র্যাকিং' : 'Track Order'} — ${brand}`;
    case 'account':
      return `${lang === 'bn' ? 'আমার অ্যাকাউন্ট' : 'My Account'} — ${brand}`;
    case 'seller':
      return `${lang === 'bn' ? 'সেলার সেন্টার' : 'Seller Center'} — ${brand}`;
    case 'admin':
      return `${brand} Admin`;
  }
}
