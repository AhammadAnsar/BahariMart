import type { PaymentMethod, ProductType } from './commerce';

export interface PaymentGatewayConfig {
  id: PaymentMethod;
  nameEn: string;
  nameBn: string;
  channelType: 'CASH' | 'MFS' | 'CARD_GATEWAY';
  enabled: boolean;
  sandboxMode: boolean;
  minOrderBdt: number;
  maxOrderBdt: number | null;
  surchargePct: number;
  merchantLabel: string;
  instructionsEn: string;
  instructionsBn: string;
  hasCredentials: boolean;
  updatedAt: string;
}

export interface TaxRuleRecord {
  id: string;
  name: string;
  ratePct: number;
  appliesTo: 'all' | ProductType;
  division: string; // 'ALL' or division name
  taxInclusive: boolean;
  enabled: boolean;
  createdAt: string;
}

export interface ShippingZoneRecord {
  id: string;
  name: string;
  regions: string[]; // e.g. ['Dhaka Metro'] or ['*']
  baseFeeBdt: number;
  freeOverBdt: number;
  estimatedDays: string;
  codAllowed: boolean;
  active: boolean;
  sortOrder: number;
}

export type TransactionType = 'CHARGE' | 'COD_PENDING' | 'REFUND' | 'COMMISSION' | 'SETTLEMENT';
export type TransactionStatus = 'CLEARED' | 'PENDING' | 'REFUNDED' | 'FAILED';

export interface FinancialTransactionRecord {
  id: string;
  txNumber: string;
  orderId?: string;
  orderNumber?: string;
  gatewayMethod: PaymentMethod | 'BANK_SETTLEMENT';
  type: TransactionType;
  amountBdt: number;
  feeBdt: number;
  netAmountBdt: number;
  status: TransactionStatus;
  reference: string;
  note: string;
  createdAt: string;
}

export interface DigitalLicenseKeyRecord {
  id: string;
  keyCode: string;
  orderNumber: string;
  productId: string;
  productTitle: string;
  customerPhone: string;
  customerEmail: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  activationsUsed: number;
  maxActivations: number;
  issuedAt: string;
  expiresAt: string | null;
}

export type PermissionKey =
  | 'dashboard.view'
  | 'commerce.read'
  | 'commerce.write'
  | 'marketplace.manage'
  | 'finance.manage'
  | 'logistics.manage'
  | 'studio.manage'
  | 'content.manage'
  | 'marketing.manage'
  | 'seo.manage'
  | 'analytics.view'
  | 'access.manage'
  | 'integrations.manage'
  | 'system.manage';

export const ALL_PERMISSIONS: Array<{ key: PermissionKey; label: string; group: string }> = [
  { key: 'dashboard.view', label: 'View Executive Dashboard', group: 'Dashboard' },
  { key: 'commerce.read', label: 'Read Products, Orders & Customers', group: 'Commerce' },
  { key: 'commerce.write', label: 'Edit Products, Orders & Refunds', group: 'Commerce' },
  { key: 'marketplace.manage', label: 'Manage Vendors & Settlements', group: 'Marketplace' },
  { key: 'finance.manage', label: 'Manage Gateways, Taxes & Ledger', group: 'Finance' },
  { key: 'logistics.manage', label: 'Manage Couriers & Shipping Zones', group: 'Logistics' },
  { key: 'studio.manage', label: 'Edit & Publish Storefront Studio', group: 'Studio' },
  { key: 'content.manage', label: 'Manage CMS Pages, Posts, Media & Forms', group: 'Content' },
  { key: 'marketing.manage', label: 'Manage Offers, Campaigns & Newsletter', group: 'Marketing' },
  { key: 'seo.manage', label: 'Manage SEO, Redirects & AI Tools', group: 'SEO & AI' },
  { key: 'analytics.view', label: 'Inspect Sales & Traffic Analytics', group: 'Analytics' },
  { key: 'access.manage', label: 'Manage Staff, Roles & Audit Logs', group: 'Access' },
  { key: 'integrations.manage', label: 'Manage Extensions, Webhooks & Licenses', group: 'Integrations' },
  { key: 'system.manage', label: 'Manage Backups, Import & System Health', group: 'System' },
];

export interface RoleRecord {
  id: string;
  name: string;
  description: string;
  permissions: Array<PermissionKey | '*'>;
  isSystem: boolean;
  createdAt: string;
}

export interface StaffUserRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  roleId: string;
  status: 'ACTIVE' | 'SUSPENDED';
  lastLoginAt: string | null;
  createdAt: string;
  avatarUrl?: string;
  avatarMediaId?: string;
  locale?: 'bn' | 'en';
}

export interface AdminPrincipalProfile {
  actorType: 'ADMIN' | 'STAFF';
  actorId: string;
  displayName: string;
  email: string;
  phone: string;
  avatarUrl: string;
  avatarMediaId: string;
  locale: 'bn' | 'en';
  roleId: string;
  roleName: string;
  isSuperAdmin: boolean;
  permissions: Array<PermissionKey | '*'>;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  updatedAt: string;
}

export interface AdminSessionView {
  jti: string;
  ip: string | null;
  userAgent: string | null;
  mfaVerified: boolean;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  isCurrent: boolean;
}

export interface ActivityLogRecord {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  resource: string;
  resourceId?: string;
  summary: string;
  at: string;
}

export function createDefaultPaymentGateways(nowIso = new Date().toISOString()): PaymentGatewayConfig[] {
  return [
    {
      id: 'COD',
      nameEn: 'Cash on Delivery (64 Districts)',
      nameBn: 'ক্যাশ অন ডেলিভারি (সারাদেশ)',
      channelType: 'CASH',
      enabled: true,
      sandboxMode: false,
      minOrderBdt: 0,
      maxOrderBdt: 25000,
      surchargePct: 0,
      merchantLabel: 'Courier COD Collection',
      instructionsEn: 'Pay cash to the courier rider after checking parcel seal.',
      instructionsBn: 'পণ্য হাতে পেয়ে কুরিয়ার রাইডারের কাছে নগদ পরিশোধ করুন।',
      hasCredentials: true,
      updatedAt: nowIso,
    },
    {
      id: 'BKASH',
      nameEn: 'bKash Merchant Checkout',
      nameBn: 'বিকাশ মার্চেন্ট পেমেন্ট',
      channelType: 'MFS',
      enabled: false,
      sandboxMode: true,
      minOrderBdt: 10,
      maxOrderBdt: null,
      surchargePct: 0,
      merchantLabel: 'bKash Tokenized PGW',
      instructionsEn: 'Instant approval for printed books, digital files, and physical orders.',
      instructionsBn: 'বিকাশ ওয়ালেট দিয়ে তাৎক্ষণিক ও নিরাপদ পেমেন্ট।',
      hasCredentials: false,
      updatedAt: nowIso,
    },
    {
      id: 'NAGAD',
      nameEn: 'Nagad Digital Wallet',
      nameBn: 'নগদ পেমেন্ট গেটওয়ে',
      channelType: 'MFS',
      enabled: false,
      sandboxMode: true,
      minOrderBdt: 10,
      maxOrderBdt: null,
      surchargePct: 0,
      merchantLabel: 'Nagad Online Checkout',
      instructionsEn: 'Fast mobile wallet payment with zero extra charge.',
      instructionsBn: 'অতিরিক্ত চার্জ ছাড়াই নগদ একাউন্টে পেমেন্ট।',
      hasCredentials: false,
      updatedAt: nowIso,
    },
    {
      id: 'SSLCOMMERZ',
      nameEn: 'Cards / SSLCommerz Gateway',
      nameBn: 'কার্ড ও এসএসএল-কমার্জ',
      channelType: 'CARD_GATEWAY',
      enabled: false,
      sandboxMode: true,
      minOrderBdt: 50,
      maxOrderBdt: null,
      surchargePct: 0,
      merchantLabel: 'Visa, Mastercard, NexusPay & NetBanking',
      instructionsEn: '3D-Secure card & local internet banking gateway.',
      instructionsBn: 'ভিসা, মাস্টারকার্ড ও ব্যাংক কার্ডে নিরাপদ পেমেন্ট।',
      hasCredentials: false,
      updatedAt: nowIso,
    },
  ];
}

export function createDefaultTaxRules(nowIso = new Date().toISOString()): TaxRuleRecord[] {
  return [
    {
      id: 'tax-bd-vat-physical',
      name: 'Bangladesh Standard E-Commerce VAT (Included)',
      ratePct: 0,
      appliesTo: 'physical',
      division: 'ALL',
      taxInclusive: true,
      enabled: false,
      createdAt: nowIso,
    },
    {
      id: 'tax-books-exempt',
      name: 'Printed & Academic Books VAT Exempt',
      ratePct: 0,
      appliesTo: 'book',
      division: 'ALL',
      taxInclusive: true,
      enabled: true,
      createdAt: nowIso,
    },
  ];
}

export function createDefaultShippingZones(): ShippingZoneRecord[] {
  return [
    {
      id: 'zone-dhaka-metro',
      name: 'Dhaka Metro Express',
      regions: ['Dhaka Metro', 'Dhaka'],
      baseFeeBdt: 60,
      freeOverBdt: 1500,
      estimatedDays: '1-2 business days',
      codAllowed: true,
      active: true,
      sortOrder: 1,
    },
    {
      id: 'zone-dhaka-suburban',
      name: 'Dhaka Sub-Urban (Savar, Gazipur, Narayanganj)',
      regions: ['Dhaka Sub-Urban'],
      baseFeeBdt: 90,
      freeOverBdt: 1500,
      estimatedDays: '2-3 business days',
      codAllowed: true,
      active: true,
      sortOrder: 2,
    },
    {
      id: 'zone-nationwide',
      name: 'Outside Dhaka (All Divisions)',
      regions: ['Chattogram', 'Sylhet', 'Rajshahi', 'Khulna', 'Barishal', 'Rangpur', 'Mymensingh', '*'],
      baseFeeBdt: 120,
      freeOverBdt: 1500,
      estimatedDays: '3-5 business days',
      codAllowed: true,
      active: true,
      sortOrder: 3,
    },
  ];
}

export function resolveShippingZoneFee(
  division: string,
  physicalSubtotalAfterPromoBdt: number,
  zones: ShippingZoneRecord[]
): {
  zoneId: string;
  zoneName: string;
  feeBdt: number;
  freeDeliveryApplied: boolean;
  freeDeliveryThresholdBdt: number;
  estimatedDays: string;
  codAllowed: boolean;
} {
  const cleanDiv = (division || '').trim().toLowerCase();
  const activeZones = [...zones].filter((z) => z.active).sort((a, b) => a.sortOrder - b.sortOrder);

  const dedicatedExact = activeZones
    .filter((z) => !z.regions.includes('*'))
    .find((z) => z.regions.some((r) => r.trim().toLowerCase() === cleanDiv));
  const exact =
    dedicatedExact ||
    activeZones.find((z) => z.regions.some((r) => r.trim().toLowerCase() === cleanDiv));
  const wildcard = activeZones.find((z) => z.regions.includes('*'));
  const zone = exact || wildcard;

  if (!zone) {
    const isDhakaMetro = cleanDiv === 'dhaka metro';
    const isSub = cleanDiv === 'dhaka sub-urban';
    const base = isDhakaMetro ? 60 : isSub ? 90 : 120;
    const free = physicalSubtotalAfterPromoBdt >= 1500;
    return {
      zoneId: 'default-bd',
      zoneName: isDhakaMetro ? 'Dhaka Metro' : isSub ? 'Dhaka Sub-Urban' : 'Nationwide',
      feeBdt: free ? 0 : base,
      freeDeliveryApplied: free,
      freeDeliveryThresholdBdt: 1500,
      estimatedDays: isDhakaMetro ? '1-2 business days' : isSub ? '2-3 business days' : '3-5 business days',
      codAllowed: true,
    };
  }

  const freeApplied = zone.freeOverBdt > 0 && physicalSubtotalAfterPromoBdt >= zone.freeOverBdt;
  return {
    zoneId: zone.id,
    zoneName: zone.name,
    feeBdt: freeApplied ? 0 : Math.max(0, Math.round(zone.baseFeeBdt)),
    freeDeliveryApplied: freeApplied,
    freeDeliveryThresholdBdt: zone.freeOverBdt,
    estimatedDays: zone.estimatedDays,
    codAllowed: zone.codAllowed,
  };
}

export function calculateOrderTax(
  lines: Array<{ productType: ProductType; netAmountBdt: number }>,
  division: string,
  rules: TaxRuleRecord[]
): {
  taxAmountBdt: number;
  inclusiveTaxBdt: number;
  appliedRuleNames: string[];
} {
  const cleanDiv = (division || '').trim().toLowerCase();
  const enabledRules = rules.filter(
    (r) =>
      r.enabled &&
      r.ratePct > 0 &&
      (r.division === 'ALL' || r.division.trim().toLowerCase() === cleanDiv)
  );

  let exclusiveTax = 0;
  let inclusiveTax = 0;
  const appliedSet = new Set<string>();

  for (const line of lines) {
    const matchingRule =
      enabledRules.find((r) => r.appliesTo === line.productType) ||
      enabledRules.find((r) => r.appliesTo === 'all');
    if (!matchingRule) continue;
    appliedSet.add(matchingRule.name);
    if (matchingRule.taxInclusive) {
      const extracted = Math.round(
        line.netAmountBdt - line.netAmountBdt / (1 + matchingRule.ratePct / 100)
      );
      inclusiveTax += Math.max(0, extracted);
    } else {
      exclusiveTax += Math.round((line.netAmountBdt * matchingRule.ratePct) / 100);
    }
  }

  return {
    taxAmountBdt: exclusiveTax,
    inclusiveTaxBdt: inclusiveTax,
    appliedRuleNames: Array.from(appliedSet),
  };
}

export function generateLicenseKeyCode(prefix = 'BM'): string {
  const seg = () => Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X');
  return `${prefix.toUpperCase().slice(0, 4)}-${seg()}-${seg()}-${seg()}`;
}

export function createDefaultRoles(nowIso = new Date().toISOString()): RoleRecord[] {
  return [
    {
      id: 'role-super-admin',
      name: 'Super Administrator',
      description: 'Unrestricted access across commerce, finance, studio, RBAC, and system tools.',
      permissions: ['*'],
      isSystem: true,
      createdAt: nowIso,
    },
    {
      id: 'role-store-manager',
      name: 'Store & Catalog Manager',
      description: 'Manage products, orders, invoices, vendors, and store analytics.',
      permissions: [
        'dashboard.view',
        'commerce.read',
        'commerce.write',
        'marketplace.manage',
        'logistics.manage',
        'analytics.view',
      ],
      isSystem: true,
      createdAt: nowIso,
    },
    {
      id: 'role-content-editor',
      name: 'Studio, Content & SEO Editor',
      description: 'Edit Storefront Studio layouts, CMS posts/pages, media, marketing offers, and SEO.',
      permissions: [
        'dashboard.view',
        'commerce.read',
        'studio.manage',
        'content.manage',
        'marketing.manage',
        'seo.manage',
      ],
      isSystem: true,
      createdAt: nowIso,
    },
    {
      id: 'role-fulfillment-ops',
      name: 'Fulfillment & Courier Operator',
      description: 'Dispatch orders to SteadFast/BD couriers, track parcels, and print invoices.',
      permissions: ['dashboard.view', 'commerce.read', 'commerce.write', 'logistics.manage'],
      isSystem: true,
      createdAt: nowIso,
    },
    {
      id: 'role-support-agent',
      name: 'Customer Support Agent',
      description: 'View orders, resolve customer inquiries, moderate comments/reviews, view forms.',
      permissions: ['dashboard.view', 'commerce.read', 'content.manage'],
      isSystem: true,
      createdAt: nowIso,
    },
  ];
}

export function hasPermission(userPermissions: string[] | undefined, required: PermissionKey): boolean {
  if (!Array.isArray(userPermissions)) return false;
  if (userPermissions.includes('*')) return true;
  return userPermissions.includes(required);
}
