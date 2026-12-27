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
