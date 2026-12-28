import { z } from 'zod';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function hasPrototypePollutionKeys(value: unknown, depth = 0): boolean {
  if (depth > 12 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasPrototypePollutionKeys(item, depth + 1));
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) return true;
    if (hasPrototypePollutionKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

export const systemSettingsUpdateSchema = z
  .object({
    general: z
      .object({
        storeNameEn: z.string().trim().min(1).max(120).optional(),
        storeNameBn: z.string().trim().min(1).max(120).optional(),
        taglineEn: z.string().trim().max(240).optional(),
        taglineBn: z.string().trim().max(240).optional(),
        supportEmail: z.string().trim().email().max(160).optional(),
        supportPhone: z.string().trim().min(6).max(32).optional(),
        addressEn: z.string().trim().max(300).optional(),
        addressBn: z.string().trim().max(300).optional(),
        timezone: z.string().trim().max(64).optional(),
        currencyCode: z.enum(['BDT']).optional(),
      })
      .strict()
      .optional(),
    localization: z
      .object({
        defaultLanguage: z.enum(['bn', 'en']).optional(),
        enableBilingualToggle: z.boolean().optional(),
        currencySymbol: z.string().trim().min(1).max(6).optional(),
        timezone: z.string().trim().min(2).max(64).optional(),
        dateFormat: z.enum(['DD MMM YYYY', 'YYYY-MM-DD']).optional(),
        numberLocale: z.enum(['bn-BD', 'en-US']).optional(),
      })
      .strict()
      .optional(),
    security: z
      .object({
        sessionTtlHours: z.number().int().min(1).max(168).optional(),
        enforceStrongStaffPasswords: z.boolean().optional(),
        requireReviewModeration: z.boolean().optional(),
        allowGuestCheckout: z.boolean().optional(),
      })
      .strict()
      .optional(),
    maintenance: z
      .object({
        enabled: z.boolean().optional(),
        messageEn: z.string().trim().max(400).optional(),
        messageBn: z.string().trim().max(400).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

// Strict allowlist of restorable non-credential business collections (fixes HIGH-03)
export const backupRestorePayloadSchema = z
  .object({
    products: z.array(z.record(z.string(), z.unknown())).max(10000),
    sellers: z.array(z.record(z.string(), z.unknown())).max(5000),
    orders: z.array(z.record(z.string(), z.unknown())).max(50000),
    subOrders: z.array(z.record(z.string(), z.unknown())).max(100000).optional(),
    customers: z.array(z.record(z.string(), z.unknown())).max(50000).optional(),
    returns: z.array(z.record(z.string(), z.unknown())).max(20000).optional(),
    settlements: z.array(z.record(z.string(), z.unknown())).max(20000).optional(),
    tags: z.array(z.record(z.string(), z.unknown())).optional(),
    topics: z.array(z.record(z.string(), z.unknown())).optional(),
    events: z.array(z.record(z.string(), z.unknown())).optional(),
    offers: z.array(z.record(z.string(), z.unknown())).optional(),
    posts: z.array(z.record(z.string(), z.unknown())).optional(),
    pages: z.array(z.record(z.string(), z.unknown())).optional(),
    brands: z.array(z.record(z.string(), z.unknown())).optional(),
    categories: z.array(z.record(z.string(), z.unknown())).optional(),
    attributes: z.array(z.record(z.string(), z.unknown())).optional(),
    sizeGuides: z.array(z.record(z.string(), z.unknown())).optional(),
    reviews: z.array(z.record(z.string(), z.unknown())).optional(),
    wishlists: z.array(z.record(z.string(), z.unknown())).optional(),
    taxRules: z.array(z.record(z.string(), z.unknown())).optional(),
    shippingZones: z.array(z.record(z.string(), z.unknown())).optional(),
    studioState: z.record(z.string(), z.unknown()).optional(),
    mediaLibrary: z.array(z.record(z.string(), z.unknown())).optional(),
    comments: z.array(z.record(z.string(), z.unknown())).optional(),
    projects: z.array(z.record(z.string(), z.unknown())).optional(),
    cmsForms: z.array(z.record(z.string(), z.unknown())).optional(),
    formSubmissions: z.array(z.record(z.string(), z.unknown())).optional(),
    marketingConfig: z.record(z.string(), z.unknown()).optional(),
    campaigns: z.array(z.record(z.string(), z.unknown())).optional(),
    socialPosts: z.array(z.record(z.string(), z.unknown())).optional(),
    newsletterSubscribers: z.array(z.record(z.string(), z.unknown())).optional(),
    newsletterCampaigns: z.array(z.record(z.string(), z.unknown())).optional(),
    seoConfig: z.record(z.string(), z.unknown()).optional(),
    redirections: z.array(z.record(z.string(), z.unknown())).optional(),
    telemetryStats: z.record(z.string(), z.unknown()).optional(),
    transactions: z.array(z.record(z.string(), z.unknown())).optional(),
    licenseKeys: z.array(z.record(z.string(), z.unknown())).optional(),
    paymentGateways: z.array(z.record(z.string(), z.unknown())).optional(),
    courierInvoiceSettings: z.record(z.string(), z.unknown()).optional(),
    courierDispatches: z.array(z.record(z.string(), z.unknown())).optional(),
    courierReturnRequests: z.array(z.record(z.string(), z.unknown())).optional(),
    courierPayments: z.array(z.record(z.string(), z.unknown())).optional(),
    courierPickupRequests: z.array(z.record(z.string(), z.unknown())).optional(),
    extensions: z.array(z.record(z.string(), z.unknown())).optional(),
    activityLogs: z.array(z.record(z.string(), z.unknown())).optional(),
    jobs: z.array(z.record(z.string(), z.unknown())).optional(),
    meta: z.record(z.string(), z.unknown()).optional(),
    flashSalesSeeded: z.boolean().optional(),
    incompleteCheckouts: z.array(z.record(z.string(), z.unknown())).optional(),
    fraudBlocklist: z.array(z.record(z.string(), z.unknown())).optional(),
    fraudTrustedPhones: z.array(z.record(z.string(), z.unknown())).optional(),
    fraudRules: z.record(z.string(), z.unknown()).optional(),
    bundleOffers: z.array(z.record(z.string(), z.unknown())).optional(),
    // Explicitly ignored/stripped if present in legacy exports
    adminPasswordHash: z.unknown().optional(),
    sellerCredentials: z.unknown().optional(),
    staffCredentials: z.unknown().optional(),
    customerCredentials: z.unknown().optional(),
    staffUsers: z.unknown().optional(),
    roles: z.unknown().optional(),
    webhooks: z.unknown().optional(),
    customCode: z.unknown().optional(),
    couriers: z.unknown().optional(),
    systemSettings: z.unknown().optional(),
    exportedAt: z.string().optional(),
    version: z.union([z.string(), z.number()]).optional(),
  })
  .strict();
