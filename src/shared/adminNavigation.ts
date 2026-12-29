import type { PermissionKey } from './financeAndAccess';
import type { AdminTabRoute } from './router';

export type AdminDestinationId =
  | 'dashboard'
  | 'orders'
  | 'catalog'
  | 'customers'
  | 'sellers'
  | 'finance'
  | 'marketing'
  | 'website'
  | 'settings';

export interface AdminSubTabItem {
  tab: AdminTabRoute;
  labelEn: string;
  labelBn: string;
  requiredAnyPermissions?: PermissionKey[];
}

export interface AdminDestinationConfig {
  id: AdminDestinationId;
  defaultTab: AdminTabRoute;
  labelEn: string;
  labelBn: string;
  descriptionEn: string;
  descriptionBn: string;
  requiredAnyPermissions: PermissionKey[];
  subTabs: AdminSubTabItem[];
}

/**
 * Canonical 9-destination permission-aware Admin Sidebar Architecture.
 * Personal Profile (/wp-admin/profile) lives exclusively in the top-right Personal Menu
 * so the primary sidebar remains cleanly bounded to 9 high-clarity operational hubs.
 */
export const ADMIN_DESTINATIONS: AdminDestinationConfig[] = [
  {
    id: 'dashboard',
    defaultTab: 'dashboard',
    labelEn: 'Dashboard',
    labelBn: 'ড্যাশবোর্ড',
    descriptionEn: 'Action inbox, daily sales health, and live operational metrics',
    descriptionBn: 'অ্যাকশন ইনবক্স, দৈনিক বিক্রয় ও অপারেশনাল ড্যাশবোর্ড',
    requiredAnyPermissions: ['dashboard.view', 'analytics.view'],
    subTabs: [
      { tab: 'dashboard', labelEn: 'Overview & Action Inbox', labelBn: 'ওভারভিউ ও অ্যাকশন ইনবক্স' },
      {
        tab: 'analytics',
        labelEn: 'Analytics & Reports',
        labelBn: 'অ্যানালিটিক্স ও রিপোর্ট',
        requiredAnyPermissions: ['analytics.view', 'dashboard.view'],
      },
    ],
  },
  {
    id: 'orders',
    defaultTab: 'operations',
    labelEn: 'Orders',
    labelBn: 'অর্ডার',
    descriptionEn: 'Order fulfillment, incomplete checkouts, returns, couriers, invoices, and fraud check',
    descriptionBn: 'অর্ডার প্রসেসিং, ইনকমপ্লিট চেকআউট, রিটার্ন, কুরিয়ার, ইনভয়েস ও ফ্রড চেক',
    requiredAnyPermissions: ['commerce.read', 'commerce.write', 'logistics.manage'],
    subTabs: [
      { tab: 'operations', labelEn: 'Orders & Fulfillment', labelBn: 'সকল অর্ডার ও রিটার্ন' },
      {
        tab: 'couriers',
        labelEn: 'Shipments & Couriers',
        labelBn: 'শিপমেন্ট ও কুরিয়ার',
        requiredAnyPermissions: ['logistics.manage', 'commerce.write'],
      },
      {
        tab: 'invoices',
        labelEn: 'Invoices & Labels',
        labelBn: 'ইনভয়েস ও লেবেল',
        requiredAnyPermissions: ['logistics.manage', 'commerce.read'],
      },
      { tab: 'fraud-check', labelEn: 'Fraud Check', labelBn: 'ফ্রড চেক' },
    ],
  },
  {
    id: 'catalog',
    defaultTab: 'products',
    labelEn: 'Catalog',
    labelBn: 'ক্যাটালগ',
    descriptionEn: 'Unified product editor, categories, brands, attributes, bundles, and import',
    descriptionBn: 'প্রোডাক্ট, ক্যাটাগরি, ব্র্যান্ড, অ্যাট্রিবিউট, বান্ডেল ও ইমপোর্ট',
    requiredAnyPermissions: ['commerce.read', 'commerce.write'],
    subTabs: [
      { tab: 'products', labelEn: 'Products', labelBn: 'পণ্য তালিকা' },
      { tab: 'categories', labelEn: 'Categories', labelBn: 'ক্যাটাগরি' },
      { tab: 'brands', labelEn: 'Brands', labelBn: 'ব্র্যান্ড' },
      { tab: 'tags', labelEn: 'Tags', labelBn: 'ট্যাগ' },
      { tab: 'topics', labelEn: 'Topics', labelBn: 'টপিক' },
      { tab: 'pim-hub', labelEn: 'Attributes, Bundles & PIM', labelBn: 'অ্যাট্রিবিউট ও PIM' },
      { tab: 'size-guides', labelEn: 'Size Guides', labelBn: 'সাইজ গাইড' },
      { tab: 'migration', labelEn: 'Bulk Import', labelBn: 'বাল্ক ইমপোর্ট' },
    ],
  },
  {
    id: 'customers',
    defaultTab: 'customers',
    labelEn: 'Customers',
    labelBn: 'কাস্টমার',
    descriptionEn: 'Customer directory, wishlists, product reviews, questions, and forms',
    descriptionBn: 'কাস্টমার তালিকা, উইশলিস্ট, রিভিউ, প্রশ্নোত্তর ও ফর্ম',
    requiredAnyPermissions: ['commerce.read', 'commerce.write', 'content.manage'],
    subTabs: [
      { tab: 'customers', labelEn: 'Directory', labelBn: 'কাস্টমার তালিকা' },
      { tab: 'wishlists', labelEn: 'Wishlists', labelBn: 'উইশলিস্ট' },
      { tab: 'reviews', labelEn: 'Reviews', labelBn: 'রিভিউ' },
      { tab: 'comments', labelEn: 'Questions', labelBn: 'প্রশ্নোত্তর' },
      { tab: 'forms', labelEn: 'Forms & Leads', labelBn: 'ফর্ম ও লিডস' },
    ],
  },
  {
    id: 'sellers',
    defaultTab: 'vendors',
    labelEn: 'Sellers',
    labelBn: 'ভেন্ডর',
    descriptionEn: 'Vendor stores, KYC verification, commission rates, and payouts',
    descriptionBn: 'ভেন্ডর স্টোর, KYC ভেরিফিকেশন, কমিশন ও পেআউট',
    requiredAnyPermissions: ['marketplace.manage', 'commerce.read'],
    subTabs: [
      { tab: 'vendors', labelEn: 'Stores & Verification', labelBn: 'ভেন্ডর স্টোর ও ভেরিফিকেশন' },
    ],
  },
  {
    id: 'finance',
    defaultTab: 'finance',
    labelEn: 'Finance',
    labelBn: 'ফাইন্যান্স',
    descriptionEn: 'Payments, double-entry ledger, COD reconciliation, tax rules, and settlements',
    descriptionBn: 'পেমেন্ট, লেজার, COD রিকনসিলিয়েশন, ট্যাক্স ও সেটেলমেন্ট',
    requiredAnyPermissions: ['finance.manage', 'marketplace.manage'],
    subTabs: [
      { tab: 'finance', labelEn: 'Payments, Ledger & Settlements', labelBn: 'পেমেন্ট, লেজার ও সেটেলমেন্ট' },
    ],
  },
  {
    id: 'marketing',
    defaultTab: 'offers',
    labelEn: 'Marketing',
    labelBn: 'মার্কেটিং',
    descriptionEn: 'Promotions, discount simulator, campaigns, newsletter, and seasonal events',
    descriptionBn: 'অফার, কুপন, ক্যাম্পেইন, নিউজলেটার ও সিজনাল ইভেন্ট',
    requiredAnyPermissions: ['marketing.manage', 'commerce.write'],
    subTabs: [
      { tab: 'offers', labelEn: 'Promotions & Coupons', labelBn: 'অফার ও কুপন' },
      { tab: 'marketing', labelEn: 'Campaigns & Newsletter', labelBn: 'ক্যাম্পেইন ও নিউজলেটার' },
      { tab: 'events', labelEn: 'Seasonal Events', labelBn: 'সিজনাল ইভেন্ট' },
    ],
  },
  {
    id: 'website',
    defaultTab: 'studio',
    labelEn: 'Website',
    labelBn: 'ওয়েবসাইট',
    descriptionEn: 'Storefront layout studio, CMS pages, blog posts, media library, and SEO',
    descriptionBn: 'স্টোরফ্রন্ট স্টুডিও, পেজ, ব্লগ, মিডিয়া লাইব্রেরি ও SEO',
    requiredAnyPermissions: ['studio.manage', 'content.manage', 'seo.manage'],
    subTabs: [
      {
        tab: 'studio',
        labelEn: 'Storefront Studio',
        labelBn: 'স্টোরফ্রন্ট স্টুডিও',
        requiredAnyPermissions: ['studio.manage'],
      },
      {
        tab: 'pages',
        labelEn: 'Pages',
        labelBn: 'পেজসমূহ',
        requiredAnyPermissions: ['content.manage'],
      },
      {
        tab: 'posts',
        labelEn: 'Blog Posts',
        labelBn: 'ব্লগ পোস্ট',
        requiredAnyPermissions: ['content.manage'],
      },
      {
        tab: 'projects',
        labelEn: 'Lookbooks',
        labelBn: 'লুকবুক',
        requiredAnyPermissions: ['content.manage'],
      },
      {
        tab: 'media',
        labelEn: 'Media Library',
        labelBn: 'মিডিয়া লাইব্রেরি',
        requiredAnyPermissions: ['content.manage', 'studio.manage'],
      },
      {
        tab: 'seo',
        labelEn: 'SEO, Redirects & AI',
        labelBn: 'SEO, রিডাইরেক্ট ও AI',
        requiredAnyPermissions: ['seo.manage', 'content.manage'],
      },
    ],
  },
  {
    id: 'settings',
    defaultTab: 'branding',
    labelEn: 'Settings',
    labelBn: 'সেটিংস',
    descriptionEn: 'Business & Branding identity, system settings, integrations, team & RBAC, and jobs',
    descriptionBn: 'বিজনেস ও ব্র্যান্ডিং, সিস্টেম সেটিংস, ইন্টিগ্রেশন, টিম ও সিকিউরিটি',
    requiredAnyPermissions: [
      'system.manage',
      'access.manage',
      'integrations.manage',
      'studio.manage',
    ],
    subTabs: [
      {
        tab: 'branding',
        labelEn: 'Business & Branding',
        labelBn: 'বিজনেস ও ব্র্যান্ডিং',
        requiredAnyPermissions: ['system.manage', 'studio.manage'],
      },
      {
        tab: 'settings',
        labelEn: 'General, Backup & Consolidation',
        labelBn: 'জেনারেল, ব্যাকআপ ও কনসোলিডেশন',
        requiredAnyPermissions: ['system.manage'],
      },
      {
        tab: 'integrations',
        labelEn: 'Integrations & Webhooks',
        labelBn: 'ইন্টিগ্রেশন ও ওয়েবহুক',
        requiredAnyPermissions: ['integrations.manage', 'system.manage'],
      },
      {
        tab: 'access',
        labelEn: 'Team, Roles & Audit',
        labelBn: 'টিম, রোল ও অডিট লগ',
        requiredAnyPermissions: ['access.manage', 'system.manage'],
      },
      {
        tab: 'cron',
        labelEn: 'Background Jobs',
        labelBn: 'ব্যাকগ্রাউন্ড জবস',
        requiredAnyPermissions: ['system.manage'],
      },
    ],
  },
];

export interface ResolvedAdminRoute {
  destination: AdminDestinationId | 'profile';
  activeSubTab: AdminTabRoute;
}

/**
 * Maps every canonical AND legacy AdminTabRoute (all 38 segments) cleanly into the
 * 9 unified destinations (or the top-right Personal Profile hub) without breaking bookmarks.
 */
export function resolveCanonicalAdminRoute(tab: AdminTabRoute): ResolvedAdminRoute {
  switch (tab) {
    case 'profile':
      return { destination: 'profile', activeSubTab: 'profile' };

    case 'dashboard':
    case 'analytics':
      return { destination: 'dashboard', activeSubTab: tab };

    case 'operations':
    case 'couriers':
    case 'invoices':
    case 'fraud-check':
      return { destination: 'orders', activeSubTab: tab };

    case 'products':
    case 'product-new':
      return { destination: 'catalog', activeSubTab: 'products' };
    case 'categories':
    case 'brands':
    case 'tags':
    case 'topics':
    case 'size-guides':
    case 'migration':
      return { destination: 'catalog', activeSubTab: tab };
    case 'attributes':
    case 'pim-hub':
      return { destination: 'catalog', activeSubTab: 'pim-hub' };

    case 'customers':
    case 'wishlists':
    case 'reviews':
    case 'comments':
    case 'forms':
      return { destination: 'customers', activeSubTab: tab };

    case 'vendors':
      return { destination: 'sellers', activeSubTab: 'vendors' };

    case 'finance':
      return { destination: 'finance', activeSubTab: 'finance' };

    case 'offers':
    case 'marketing':
    case 'events':
      return { destination: 'marketing', activeSubTab: tab };

    case 'studio':
    case 'pages':
    case 'posts':
    case 'projects':
    case 'media':
    case 'seo':
      return { destination: 'website', activeSubTab: tab };

    case 'branding':
    case 'settings':
    case 'integrations':
    case 'access':
    case 'cron':
      return { destination: 'settings', activeSubTab: tab };

    default:
      return { destination: 'dashboard', activeSubTab: 'dashboard' };
  }
}

export function hasAnyAdminPermission(
  granted: ReadonlyArray<string> | undefined,
  required?: ReadonlyArray<PermissionKey>
): boolean {
  if (!required || required.length === 0) return true;
  if (!granted || granted.length === 0) return false;
  if (granted.includes('*')) return true;
  return required.some((perm) => granted.includes(perm));
}

export function getVisibleAdminDestinations(
  granted: ReadonlyArray<string> | undefined
): AdminDestinationConfig[] {
  return ADMIN_DESTINATIONS.filter((dest) =>
    hasAnyAdminPermission(granted, dest.requiredAnyPermissions)
  );
}
