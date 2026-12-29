export interface MediaAssetRecord {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  altText: string;
  folder: 'products' | 'editorial' | 'branding' | 'documents';
  uploadedBy: string;
  createdAt: string;
}

export interface CommentRecord {
  id: string;
  targetType: 'product' | 'post';
  targetId: string;
  targetTitle: string;
  authorName: string;
  authorEmail: string;
  content: string;
  status: 'APPROVED' | 'PENDING' | 'SPAM';
  replyText: string;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  slug: string;
  titleBn: string;
  titleEn: string;
  clientName: string;
  category: string;
  summaryBn: string;
  summaryEn: string;
  coverImage: string | null;
  externalUrl: string;
  status: 'PUBLISHED' | 'DRAFT';
  featured: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FormFieldDef {
  id: string;
  label: string;
  name: string;
  type: 'text' | 'email' | 'phone' | 'textarea' | 'select';
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface FormDefinition {
  id: string;
  slug: string;
  titleBn: string;
  titleEn: string;
  description: string;
  submitLabel: string;
  notifyEmail: string;
  fields: FormFieldDef[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FormSubmissionRecord {
  id: string;
  formId: string;
  formSlug: string;
  formTitle: string;
  data: Record<string, string>;
  status: 'NEW' | 'REVIEWED' | 'ARCHIVED';
  submittedAt: string;
}

export interface ExtensionRecord {
  id: string;
  slug: string;
  name: string;
  category: 'payment' | 'shipping' | 'marketing' | 'seo' | 'automation';
  version: string;
  description: string;
  enabled: boolean;
  configSummary: string;
  updatedAt: string;
}

export interface WebhookEndpointRecord {
  id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  secretPreview: string;
  lastDeliveryStatus: string | null;
  lastDeliveredAt: string | null;
  createdAt: string;
}

export interface CustomCodeConfig {
  enabled: boolean;
  headCss: string;
  storefrontBannerText: string;
  footerNoteText: string;
  updatedAt: string;
}

export interface TelemetryStats {
  pageViews: number;
  productViews: number;
  addToCartCount: number;
  checkoutStarts: number;
  completedOrders: number;
  topSearchQueries: Array<{ query: string; count: number; lastSearchedAt: string }>;
  dailyTraffic: Array<{ dateKey: string; views: number; searches: number; orders: number }>;
  updatedAt: string;
}

export type BrandFontPreset = 'editorial-forest' | 'modern-sans' | 'classic-bangla';

export interface BrandingSettings {
  storeNameEn: string;
  storeNameBn: string;
  shortName: string;
  taglineEn: string;
  taglineBn: string;
  primaryLogoUrl: string;
  primaryLogoMediaId: string;
  darkLogoUrl: string;
  darkLogoMediaId: string;
  compactLogoUrl: string;
  compactLogoMediaId: string;
  faviconUrl: string;
  faviconMediaId: string;
  pwaIconUrl: string;
  pwaIconMediaId: string;
  socialShareImageUrl: string;
  socialShareImageMediaId: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  inkColor: string;
  fontPreset: BrandFontPreset;
  legalBusinessName: string;
  tradeLicenseNo: string;
  binVatNumber: string;
  invoiceHeaderNote: string;
  invoiceFooterNote: string;
  supportPhone: string;
  supportEmail: string;
  whatsappNumber: string;
  businessAddressEn: string;
  businessAddressBn: string;
  facebookUrl: string;
  instagramUrl: string;
  youtubeUrl: string;
  copyrightTextEn: string;
  copyrightTextBn: string;
  updatedAt: string;
}

export const APPROVED_BRAND_PALETTES: Array<{
  id: string;
  label: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  inkColor: string;
}> = [
  {
    id: 'bahari-forest',
    label: 'Bahari Forest & Amber (Default)',
    primaryColor: '#14532D',
    accentColor: '#B45309',
    backgroundColor: '#FAFAF8',
    surfaceColor: '#FFFFFF',
    inkColor: '#18181B',
  },
  {
    id: 'bengal-emerald',
    label: 'Bengal Emerald & Terracotta',
    primaryColor: '#065F46',
    accentColor: '#C2410C',
    backgroundColor: '#FAF9F6',
    surfaceColor: '#FFFFFF',
    inkColor: '#1C1917',
  },
  {
    id: 'dhaka-indigo',
    label: 'Dhaka Slate & Gold',
    primaryColor: '#1E3A5F',
    accentColor: '#B45309',
    backgroundColor: '#F8FAFC',
    surfaceColor: '#FFFFFF',
    inkColor: '#0F172A',
  },
  {
    id: 'jamdani-crimson',
    label: 'Jamdani Maroon & Brass',
    primaryColor: '#7F1D1D',
    accentColor: '#A16207',
    backgroundColor: '#FDFBF7',
    surfaceColor: '#FFFFFF',
    inkColor: '#18181B',
  },
];

export const APPROVED_FONT_PRESETS: Array<{
  id: BrandFontPreset;
  labelEn: string;
  labelBn: string;
  headingFont: string;
  bodyFont: string;
}> = [
  {
    id: 'editorial-forest',
    labelEn: 'Manrope + Noto Serif Bengali (Editorial)',
    labelBn: 'Manrope + Noto Serif Bengali (এডিটোরিয়াল)',
    headingFont: '"Noto Serif Bengali", "Manrope", Georgia, serif',
    bodyFont: '"Manrope", "Noto Sans Bengali", system-ui, sans-serif',
  },
  {
    id: 'modern-sans',
    labelEn: 'Manrope + Noto Sans Bengali (Clean UI)',
    labelBn: 'Manrope + Noto Sans Bengali (মডার্ন UI)',
    headingFont: '"Manrope", "Noto Sans Bengali", system-ui, sans-serif',
    bodyFont: '"Manrope", "Noto Sans Bengali", system-ui, sans-serif',
  },
  {
    id: 'classic-bangla',
    labelEn: 'Noto Serif Bengali + Manrope (Bookhouse)',
    labelBn: 'Noto Serif Bengali + Manrope (বুকহাউস)',
    headingFont: '"Noto Serif Bengali", Georgia, serif',
    bodyFont: '"Noto Sans Bengali", "Manrope", system-ui, sans-serif',
  },
];

export function isValidHexColor(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test((value || '').trim());
}

export function sanitizeBrandAssetUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return '';
  if (/\.svg(\?.*)?$/i.test(trimmed)) return '';
  if (trimmed.startsWith('/')) return trimmed.slice(0, 500);
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return '';
  }
  return '';
}

export function sanitizeBrandSocialUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 300);
    }
  } catch {
    return '';
  }
  return '';
}

export function createDefaultBrandingSettings(nowIso = new Date().toISOString()): BrandingSettings {
  return {
    storeNameEn: 'BahariMart',
    storeNameBn: 'বাহারি মার্ট',
    shortName: 'BahariMart',
    taglineEn: 'Multi-Vendor Superstore Bangladesh',
    taglineBn: 'বাংলাদেশের আধুনিক মাল্টি-ভেন্ডর সুপারস্টোর',
    primaryLogoUrl: '',
    primaryLogoMediaId: '',
    darkLogoUrl: '',
    darkLogoMediaId: '',
    compactLogoUrl: '',
    compactLogoMediaId: '',
    faviconUrl: '',
    faviconMediaId: '',
    pwaIconUrl: '',
    pwaIconMediaId: '',
    socialShareImageUrl: '',
    socialShareImageMediaId: '',
    primaryColor: '#14532D',
    accentColor: '#B45309',
    backgroundColor: '#FAFAF8',
    surfaceColor: '#FFFFFF',
    inkColor: '#18181B',
    fontPreset: 'editorial-forest',
    legalBusinessName: 'BahariMart Commerce',
    tradeLicenseNo: '',
    binVatNumber: '',
    invoiceHeaderNote: 'Verified Marketplace Invoice — Bangladesh',
    invoiceFooterNote: 'Thank you for shopping with BahariMart. Keep this invoice for warranty and returns.',
    supportPhone: '01970447979',
    supportEmail: 'baharimart.sales@gmail.com',
    whatsappNumber: '8801970447979',
    businessAddressEn: 'Boxgonj Bazar, Nangalkot, Cumilla',
    businessAddressBn: 'বক্সগঞ্জ বাজার, নাঙ্গলকোট, কুমিল্লা',
    facebookUrl: 'https://www.facebook.com/baharimart',
    instagramUrl: '',
    youtubeUrl: '',
    copyrightTextEn: '© BahariMart. All rights reserved.',
    copyrightTextBn: '© বাহারি মার্ট। সর্বস্বত্ব সংরক্ষিত।',
    updatedAt: nowIso,
  };
}

export function normalizeBrandingSettings(
  input?: Partial<BrandingSettings> | null,
  fallback?: Partial<SystemSettings['general']> | null
): BrandingSettings {
  const base = createDefaultBrandingSettings();
  const src = input || {};
  const validPreset = APPROVED_FONT_PRESETS.some((p) => p.id === src.fontPreset)
    ? (src.fontPreset as BrandFontPreset)
    : base.fontPreset;
  const pickStr = (v: unknown, fb: string, maxLen = 180) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, maxLen) : fb;
  const pickOptStr = (v: unknown, fb: string, maxLen = 240) =>
    typeof v === 'string' ? v.trim().slice(0, maxLen) : fb;
  const pickHex = (v: unknown, fb: string) =>
    typeof v === 'string' && isValidHexColor(v) ? v.trim().toUpperCase() : fb;

  return {
    storeNameEn: pickStr(src.storeNameEn, fallback?.storeName || base.storeNameEn, 80),
    storeNameBn: pickStr(src.storeNameBn, base.storeNameBn, 80),
    shortName: pickStr(src.shortName, fallback?.storeName || base.shortName, 40),
    taglineEn: pickStr(src.taglineEn, fallback?.storeTaglineEn || base.taglineEn, 160),
    taglineBn: pickStr(src.taglineBn, fallback?.storeTaglineBn || base.taglineBn, 160),
    primaryLogoUrl: sanitizeBrandAssetUrl(src.primaryLogoUrl ?? base.primaryLogoUrl),
    primaryLogoMediaId: pickOptStr(src.primaryLogoMediaId, base.primaryLogoMediaId, 80),
    darkLogoUrl: sanitizeBrandAssetUrl(src.darkLogoUrl ?? base.darkLogoUrl),
    darkLogoMediaId: pickOptStr(src.darkLogoMediaId, base.darkLogoMediaId, 80),
    compactLogoUrl: sanitizeBrandAssetUrl(src.compactLogoUrl ?? base.compactLogoUrl),
    compactLogoMediaId: pickOptStr(src.compactLogoMediaId, base.compactLogoMediaId, 80),
    faviconUrl: sanitizeBrandAssetUrl(src.faviconUrl ?? base.faviconUrl),
    faviconMediaId: pickOptStr(src.faviconMediaId, base.faviconMediaId, 80),
    pwaIconUrl: sanitizeBrandAssetUrl(src.pwaIconUrl ?? base.pwaIconUrl),
    pwaIconMediaId: pickOptStr(src.pwaIconMediaId, base.pwaIconMediaId, 80),
    socialShareImageUrl: sanitizeBrandAssetUrl(src.socialShareImageUrl ?? base.socialShareImageUrl),
    socialShareImageMediaId: pickOptStr(src.socialShareImageMediaId, base.socialShareImageMediaId, 80),
    primaryColor: pickHex(src.primaryColor, base.primaryColor),
    accentColor: pickHex(src.accentColor, base.accentColor),
    backgroundColor: pickHex(src.backgroundColor, base.backgroundColor),
    surfaceColor: pickHex(src.surfaceColor, base.surfaceColor),
    inkColor: pickHex(src.inkColor, base.inkColor),
    fontPreset: validPreset,
    legalBusinessName: pickOptStr(src.legalBusinessName, base.legalBusinessName, 120),
    tradeLicenseNo: pickOptStr(src.tradeLicenseNo, base.tradeLicenseNo, 80),
    binVatNumber: pickOptStr(src.binVatNumber, base.binVatNumber, 80),
    invoiceHeaderNote: pickOptStr(src.invoiceHeaderNote, base.invoiceHeaderNote, 200),
    invoiceFooterNote: pickOptStr(src.invoiceFooterNote, base.invoiceFooterNote, 280),
    supportPhone: pickStr(src.supportPhone, fallback?.supportPhone || base.supportPhone, 40),
    supportEmail: pickStr(src.supportEmail, fallback?.supportEmail || base.supportEmail, 120),
    whatsappNumber: pickOptStr(src.whatsappNumber, base.whatsappNumber, 40),
    businessAddressEn: pickStr(src.businessAddressEn, fallback?.businessAddress || base.businessAddressEn, 240),
    businessAddressBn: pickStr(src.businessAddressBn, base.businessAddressBn, 240),
    facebookUrl: sanitizeBrandSocialUrl(src.facebookUrl ?? base.facebookUrl),
    instagramUrl: sanitizeBrandSocialUrl(src.instagramUrl ?? base.instagramUrl),
    youtubeUrl: sanitizeBrandSocialUrl(src.youtubeUrl ?? base.youtubeUrl),
    copyrightTextEn: pickStr(src.copyrightTextEn, base.copyrightTextEn, 160),
    copyrightTextBn: pickStr(src.copyrightTextBn, base.copyrightTextBn, 160),
    updatedAt: typeof src.updatedAt === 'string' && src.updatedAt ? src.updatedAt : base.updatedAt,
  };
}

export interface SystemSettings {
  general: {
    storeName: string;
    storeTaglineBn: string;
    storeTaglineEn: string;
    supportEmail: string;
    supportPhone: string;
    businessAddress: string;
    currencyCode: 'BDT';
    currencySymbol: '৳';
    defaultLanguage: 'bn' | 'en';
  };
  branding?: BrandingSettings;
  localization: {
    enableBilingualToggle: boolean;
    timezone: string;
    dateFormat: 'DD MMM YYYY' | 'YYYY-MM-DD';
    numberLocale: 'en-US' | 'bn-BD';
  };
  security: {
    sessionTtlHours: number;
    enforceStrongStaffPasswords: boolean;
    requireReviewModeration: boolean;
    allowGuestCheckout: boolean;
  };
  maintenance: {
    enabled: boolean;
    titleBn: string;
    titleEn: string;
    messageBn: string;
    messageEn: string;
    allowAdminBypass: boolean;
  };
  performance: {
    catalogCacheMaxEntries: number;
    enableCompressionHeaders: boolean;
  };
  updatedAt: string;
}

export interface HelpArticle {
  id: string;
  category: string;
  title: string;
  summary: string;
  steps: string[];
}

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: 'help-steadfast',
    category: 'Shipping & Logistics',
    title: 'Connect SteadFast Courier & Dispatch Orders in One Click',
    summary:
      'Configure your SteadFast API Key, Secret Key, and Webhook Token inside Shipping & Logistics, then dispatch directly from Commerce Orders.',
    steps: [
      'Open Shipping & Logistics → Courier Settings and select SteadFast Courier.',
      'Paste your API Key and Secret Key from SteadFast Merchant Portal and click Test Connection.',
      'Copy the generated Webhook Callback URL & Secret Token back into SteadFast to receive real-time delivery updates.',
      'Inside Commerce → Orders, click Send to Courier on any order to book a consignment immediately.',
    ],
  },
  {
    id: 'help-studio',
    category: 'Storefront Studio',
    title: 'Customize Colors, Header, Menus & Homepage Sections Safely',
    summary:
      'Edit layout presets, theme tokens, and sections in Draft mode, preview before publishing, and roll back via Version History anytime.',
    steps: [
      'Open Storefront Studio and pick a template preset or customize colors and typography.',
      'Reorder or toggle homepage shelves, reusable blocks, announcement bars, and header/footer links.',
      'Click Save Draft to store edits without affecting shoppers, then click Publish Live when ready.',
    ],
  },
  {
    id: 'help-zones-payments',
    category: 'Finance & Payments',
    title: 'Manage Bangladesh Payment Channels, Tax Rules & Delivery Zones',
    summary:
      'Enable/disable COD, bKash, Nagad, or SSLCommerz and adjust division delivery fees and VAT rules synced directly to checkout.',
    steps: [
      'Open Finance & Payments to configure minimum/maximum order bounds or toggle sandbox vs live modes.',
      'Configure VAT/Tax rules per product type (Physical Goods, Books, Digital Kits).',
      'Adjust shipping rates and free-delivery thresholds under Shipping & Logistics → Shipping Zones.',
    ],
  },
  {
    id: 'help-backup',
    category: 'System & Settings',
    title: 'Export Full JSON Backup & Restore Store State',
    summary:
      'Download a complete snapshot of products, orders, CMS content, Studio layouts, and courier settings before bulk imports or maintenance.',
    steps: [
      'Navigate to System & Settings → Backup & Restore.',
      'Click Download Full JSON Backup to save a timestamped snapshot.',
      'To restore, select a valid BahariMart backup JSON file and run validated restore.',
    ],
  },
];

export function createDefaultSystemSettings(nowIso = new Date().toISOString()): SystemSettings {
  return {
    general: {
      storeName: 'BahariMart',
      storeTaglineBn: 'বাংলাদেশের আধুনিক মাল্টি-ভেন্ডর সুপারস্টোর',
      storeTaglineEn: 'Multi-Vendor Superstore Bangladesh',
      supportEmail: 'baharimart.sales@gmail.com',
      supportPhone: '01970447979',
      businessAddress: 'Boxgonj Bazar, Nangalkot, Cumilla',
      currencyCode: 'BDT',
      currencySymbol: '৳',
      defaultLanguage: 'bn',
    },
    branding: createDefaultBrandingSettings(nowIso),
    localization: {
      enableBilingualToggle: true,
      timezone: 'Asia/Dhaka',
      dateFormat: 'DD MMM YYYY',
      numberLocale: 'en-US',
    },
    security: {
      sessionTtlHours: 12,
      enforceStrongStaffPasswords: true,
      requireReviewModeration: true,
      allowGuestCheckout: true,
    },
    maintenance: {
      enabled: false,
      titleBn: 'স্টোরফ্রন্ট মেইনটেন্যান্স চলছে',
      titleEn: 'Scheduled Storefront Maintenance',
      messageBn:
        'আমরা দ্রুত ক্যাটালগ ও সার্ভার আপডেট করছি। অনুগ্রহ করে কিছুক্ষণ পর আবার ভিজিট করুন অথবা হেল্পলাইনে যোগাযোগ করুন।',
      messageEn:
        'We are performing a quick catalog and server upgrade. Please check back shortly or contact support.',
      allowAdminBypass: true,
    },
    performance: {
      catalogCacheMaxEntries: 400,
      enableCompressionHeaders: true,
    },
    updatedAt: nowIso,
  };
}

export function createDefaultExtensions(nowIso = new Date().toISOString()): ExtensionRecord[] {
  return [
    {
      id: 'ext-steadfast-bd',
      slug: 'steadfast-courier-bd',
      name: 'SteadFast Courier Bangladesh',
      category: 'shipping',
      version: '2.4.0',
      description: 'Live parcel booking, bulk CSV/API dispatch, balance checks, pickup requests & webhooks.',
      enabled: true,
      configSummary: '64-District Parcel Dispatch & Webhook Sync',
      updatedAt: nowIso,
    },
    {
      id: 'ext-bd-geo-tree',
      slug: 'bd-division-upazila-address',
      name: 'Bangladesh 4-Tier Address Tree',
      category: 'shipping',
      version: '1.8.0',
      description: 'Cascading Division → District → Upazila → Union selector for accurate courier routing.',
      enabled: true,
      configSummary: '8 Divisions · 64 Districts · 495+ Upazilas',
      updatedAt: nowIso,
    },
    {
      id: 'ext-gmc-feed',
      slug: 'google-merchant-xml-feed',
      name: 'Google Merchant Center XML Feed',
      category: 'marketing',
      version: '1.3.0',
      description: 'Auto-updating RSS 2.0 / g:price BDT product catalog feed for Google Shopping.',
      enabled: true,
      configSummary: '/api/v1/public/merchant-feed.xml',
      updatedAt: nowIso,
    },
    {
      id: 'ext-ai-seo',
      slug: 'ai-seo-visibility-suite',
      name: 'SEO & AI Visibility Suite (llms.txt + Schema)',
      category: 'seo',
      version: '2.0.0',
      description: 'Dynamic sitemap.xml, robots.txt, llms.txt, 301/302 redirections & AI meta assistant.',
      enabled: true,
      configSummary: '/sitemap.xml · /llms.txt',
      updatedAt: nowIso,
    },
    {
      id: 'ext-digital-licenses',
      slug: 'digital-license-vault',
      name: 'Digital License & Instant Deliverable Vault',
      category: 'automation',
      version: '1.5.0',
      description: 'Issues verified activation keys & instant download tokens for Books/Digital kits.',
      enabled: true,
      configSummary: 'Auto-issued on paid digital/e-book orders',
      updatedAt: nowIso,
    },
  ];
}

export function createDefaultCustomCode(nowIso = new Date().toISOString()): CustomCodeConfig {
  return {
    enabled: false,
    headCss: '',
    storefrontBannerText: '',
    footerNoteText: '',
    updatedAt: nowIso,
  };
}

export function createDefaultTelemetry(nowIso = new Date().toISOString()): TelemetryStats {
  return {
    pageViews: 0,
    productViews: 0,
    addToCartCount: 0,
    checkoutStarts: 0,
    completedOrders: 0,
    topSearchQueries: [],
    dailyTraffic: [],
    updatedAt: nowIso,
  };
}

export function createDefaultForms(nowIso = new Date().toISOString()): FormDefinition[] {
  return [
    {
      id: 'form-contact-wholesale',
      slug: 'contact-wholesale',
      titleBn: 'পাইকারি অর্ডার ও সাধারণ যোগাযোগ',
      titleEn: 'Wholesale Inquiry & Customer Contact',
      description: 'Reach BahariMart desk for bulk corporate, school, or wholesale pantry orders.',
      submitLabel: 'Send Inquiry',
      notifyEmail: 'baharimart.sales@gmail.com',
      fields: [
        { id: 'f-name', label: 'Full Name', name: 'name', type: 'text', required: true, placeholder: 'Your name' },
        { id: 'f-phone', label: 'Mobile Number', name: 'phone', type: 'phone', required: true, placeholder: '01XXXXXXXXX' },
        { id: 'f-email', label: 'Email (Optional)', name: 'email', type: 'email', required: false, placeholder: 'you@example.com' },
        {
          id: 'f-topic',
          label: 'Inquiry Type',
          name: 'topic',
          type: 'select',
          required: true,
          options: ['Wholesale Order', 'School / MPO Digital Pack', 'Vendor Partnership', 'Order Support'],
        },
        { id: 'f-msg', label: 'Message', name: 'message', type: 'textarea', required: true, placeholder: 'Share quantities or requirements...' },
      ],
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createDefaultProjects(nowIso = new Date().toISOString()): ProjectRecord[] {
  return [
    {
      id: 'proj-school-digitization',
      slug: 'cumilla-school-mpo-archive',
      titleBn: 'স্কুল-কলেজ ডিজিটাল ডকুমেন্ট ও এমপিও প্যাক ২০২৬',
      titleEn: 'Bangladesh School & College MPO Document Archive 2026',
      clientName: '1,200+ Secondary & Madrasa Institutions',
      category: 'Institutional Digital Kit',
      summaryBn: 'সারাদেশের মাধ্যমিক বিদ্যালয় ও কলেজের জন্য ইউনিকোড-সমর্থিত রেডি ফরম ও রেজিস্টার প্যাক।',
      summaryEn:
        'Standardized Bangla Unicode editable Word & Excel registers deployed to over 1,200 schools.',
      coverImage: null,
      externalUrl: '/digital',
      status: 'PUBLISHED',
      featured: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function validateBackupSnapshot(raw: unknown): {
  valid: boolean;
  error?: string;
  summary?: { products: number; orders: number; customers: number; sellers: number };
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Backup payload must be a valid JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const data = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;

  if (!Array.isArray(data.products) || !Array.isArray(data.sellers) || !Array.isArray(data.orders)) {
    return {
      valid: false,
      error: 'Invalid BahariMart backup: missing required products, sellers, or orders arrays.',
    };
  }

  return {
    valid: true,
    summary: {
      products: data.products.length,
      orders: data.orders.length,
      customers: Array.isArray(data.customers) ? data.customers.length : 0,
      sellers: data.sellers.length,
    },
  };
}
