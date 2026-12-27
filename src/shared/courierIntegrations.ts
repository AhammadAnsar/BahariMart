import type { OrderStatus } from './commerce';

export type CourierProviderType =
  | 'steadfast'
  | 'pathao'
  | 'redx'
  | 'paperfly'
  | 'ecourier'
  | 'sundarban'
  | 'custom';

export type CourierEnvironment = 'production' | 'sandbox';

export interface CourierExtraFieldSpec {
  key: string;
  label: string;
  placeholder: string;
  helperText: string;
  required?: boolean;
  secret?: boolean;
}

export interface CourierProviderPreset {
  providerType: CourierProviderType;
  defaultName: string;
  defaultSlug: string;
  shortLabel: string;
  coverageLabel: string;
  apiBaseUrl: string;
  sandboxBaseUrl: string;
  docsHint: string;
  primaryKeyLabel: string;
  primaryKeyRequired: boolean;
  primaryKeyEnvVar: string | null;
  secondaryKeyLabel: string | null;
  secondaryKeyRequired: boolean;
  secondaryKeyEnvVar: string | null;
  webhookTokenEnvVar: string | null;
  webhookPathType: 'steadfast-wp' | 'standard';
  extraFields: CourierExtraFieldSpec[];
}

export interface CourierCredentials {
  apiKey: string;
  secretKey: string;
  webhookSecretToken: string;
  extraConfig: Record<string, string>;
  extraSecrets: Record<string, string>;
}

export interface CourierIntegrationRecord {
  id: string;
  slug: string;
  name: string;
  providerType: CourierProviderType;
  isBuiltIn: boolean;
  enabled: boolean;
  environment: CourierEnvironment;
  sendCustomerNotes: boolean;
  apiBaseUrl: string;
  credentials: CourierCredentials;
  lastSignalReceivedAt: string | null;
  lastSignalStatus: string | null;
  lastSignalConsignmentId: string | null;
  lastConnectionCheckAt: string | null;
  lastConnectionStatus: 'untested' | 'connected' | 'error';
  lastConnectionMessage: string | null;
  lastKnownBalanceBdt: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CourierEnvOverrides {
  apiKey?: string;
  secretKey?: string;
  webhookSecretToken?: string;
  extraSecrets?: Record<string, string>;
}

export interface CourierPublicView {
  id: string;
  slug: string;
  name: string;
  providerType: CourierProviderType;
  isBuiltIn: boolean;
  enabled: boolean;
  environment: CourierEnvironment;
  sendCustomerNotes: boolean;
  apiBaseUrl: string;
  webhookPath: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  apiKeyEnvManaged: boolean;
  apiKeyEnvVar: string | null;
  hasSecretKey: boolean;
  secretKeyMasked: string;
  secretKeyEnvManaged: boolean;
  secretKeyEnvVar: string | null;
  hasWebhookSecretToken: boolean;
  webhookSecretTokenMasked: string;
  webhookTokenEnvManaged: boolean;
  webhookTokenEnvVar: string | null;
  extraConfig: Record<string, string>;
  extraSecretsStatus: Record<
    string,
    {
      configured: boolean;
      masked: string;
      envManaged: boolean;
    }
  >;
  lastSignalReceivedAt: string | null;
  lastSignalStatus: string | null;
  lastSignalConsignmentId: string | null;
  lastConnectionCheckAt: string | null;
  lastConnectionStatus: 'untested' | 'connected' | 'error';
  lastConnectionMessage: string | null;
  lastKnownBalanceBdt: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CourierInvoiceSettings {
  businessName: string;
  businessAddress: string;
  businessEmail: string;
  businessNumber: string;
  termsAndConditions: string;
  businessLogoUrl: string | null;
  businessLogoName: string | null;
  updatedAt: string;
}

export interface CourierDispatchRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  subOrderId: string;
  subOrderNumber: string;
  courierId: string;
  courierSlug: string;
  courierName: string;
  consignmentId: string;
  trackingCode: string;
  mode: 'live' | 'sandbox';
  recipientName: string;
  recipientPhone: string;
  alternativePhone?: string;
  recipientEmail?: string;
  recipientAddress: string;
  codAmountBdt: number;
  deliveryChargeBdt?: number;
  settlementStatus?: 'pending' | 'cleared';
  deliveryType?: 0 | 1;
  itemDescription?: string;
  totalLot?: number;
  note: string;
  status: string;
  lastSyncedAt?: string | null;
  statusHistory?: Array<{
    status: string;
    note: string;
    at: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export const BANGLADESH_COURIER_PRESETS: Record<CourierProviderType, CourierProviderPreset> = {
  steadfast: {
    providerType: 'steadfast',
    defaultName: 'SteadFast Courier',
    defaultSlug: 'steadfast',
    shortLabel: 'SteadFast',
    coverageLabel: 'Nationwide 64 Districts · COD & Same-Day Dhaka',
    apiBaseUrl: 'https://portal.packzy.com/api/v1',
    sandboxBaseUrl: 'https://portal.packzy.com/api/v1',
    docsHint: 'Packzy / SteadFast Merchant Portal API v1',
    primaryKeyLabel: 'API Key',
    primaryKeyRequired: true,
    primaryKeyEnvVar: 'STEADFAST_API_KEY',
    secondaryKeyLabel: 'Secret Key',
    secondaryKeyRequired: true,
    secondaryKeyEnvVar: 'STEADFAST_SECRET_KEY',
    webhookTokenEnvVar: 'STEADFAST_WEBHOOK_TOKEN',
    webhookPathType: 'steadfast-wp',
    extraFields: [],
  },
  pathao: {
    providerType: 'pathao',
    defaultName: 'Pathao Courier',
    defaultSlug: 'pathao',
    shortLabel: 'Pathao',
    coverageLabel: 'Dhaka Express & Nationwide Hub Network',
    apiBaseUrl: 'https://api-hermes.pathao.com',
    sandboxBaseUrl: 'https://courier-api-sandbox.pathao.com',
    docsHint: 'Pathao Merchant OAuth2 Client Credentials API',
    primaryKeyLabel: 'Client ID',
    primaryKeyRequired: true,
    primaryKeyEnvVar: 'PATHAO_CLIENT_ID',
    secondaryKeyLabel: 'Client Secret',
    secondaryKeyRequired: true,
    secondaryKeyEnvVar: 'PATHAO_CLIENT_SECRET',
    webhookTokenEnvVar: 'PATHAO_WEBHOOK_TOKEN',
    webhookPathType: 'standard',
    extraFields: [
      {
        key: 'storeId',
        label: 'Store ID',
        placeholder: 'e.g. 142098',
        helperText: 'Pickup Store ID from Pathao Merchant Dashboard.',
        required: true,
      },
      {
        key: 'username',
        label: 'Merchant Email / Username',
        placeholder: 'merchant@baharimart.com',
        helperText: 'Registered Pathao Merchant login email.',
        required: false,
      },
      {
        key: 'password',
        label: 'Merchant Password',
        placeholder: 'Enter Pathao API password',
        helperText: 'Stored encrypted/masked on server only.',
        required: false,
        secret: true,
      },
    ],
  },
  redx: {
    providerType: 'redx',
    defaultName: 'RedX Logistics',
    defaultSlug: 'redx',
    shortLabel: 'RedX',
    coverageLabel: 'Nationwide Parcel Delivery & Return Shield',
    apiBaseUrl: 'https://openapi.redx.com.bd/v1.0.0-beta',
    sandboxBaseUrl: 'https://sandbox.redx.com.bd/v1.0.0-beta',
    docsHint: 'RedX Open API JWT Access Token',
    primaryKeyLabel: 'Access Token',
    primaryKeyRequired: true,
    primaryKeyEnvVar: 'REDX_ACCESS_TOKEN',
    secondaryKeyLabel: null,
    secondaryKeyRequired: false,
    secondaryKeyEnvVar: null,
    webhookTokenEnvVar: 'REDX_WEBHOOK_TOKEN',
    webhookPathType: 'standard',
    extraFields: [
      {
        key: 'pickupStoreId',
        label: 'Pickup Store ID',
        placeholder: 'e.g. 20451',
        helperText: 'Default RedX pickup hub/store identifier.',
        required: false,
      },
    ],
  },
  paperfly: {
    providerType: 'paperfly',
    defaultName: 'Paperfly Courier',
    defaultSlug: 'paperfly',
    shortLabel: 'Paperfly',
    coverageLabel: 'Doorstep Delivery across 4,554 Unions',
    apiBaseUrl: 'https://api.paperfly.com.bd/merchant/api/service',
    sandboxBaseUrl: 'https://sandbox.paperfly.com.bd/merchant/api/service',
    docsHint: 'Paperfly Merchant Wing API (API Key + Basic Auth)',
    primaryKeyLabel: 'API Key',
    primaryKeyRequired: true,
    primaryKeyEnvVar: 'PAPERFLY_API_KEY',
    secondaryKeyLabel: 'API Password',
    secondaryKeyRequired: false,
    secondaryKeyEnvVar: 'PAPERFLY_API_PASSWORD',
    webhookTokenEnvVar: 'PAPERFLY_WEBHOOK_TOKEN',
    webhookPathType: 'standard',
    extraFields: [
      {
        key: 'username',
        label: 'Merchant Username',
        placeholder: 'baharimart_pf',
        helperText: 'Paperfly Merchant API username.',
        required: true,
      },
    ],
  },
  ecourier: {
    providerType: 'ecourier',
    defaultName: 'eCourier',
    defaultSlug: 'ecourier',
    shortLabel: 'eCourier',
    coverageLabel: 'Eco-Friendly Last-Mile & Warehouse Fulfillment',
    apiBaseUrl: 'https://backoffice.ecourier.com.bd/api',
    sandboxBaseUrl: 'https://staging.ecourier.com.bd/api',
    docsHint: 'eCourier Backoffice API (API-KEY, API-SECRET, USER-ID)',
    primaryKeyLabel: 'API Key',
    primaryKeyRequired: true,
    primaryKeyEnvVar: 'ECOURIER_API_KEY',
    secondaryKeyLabel: 'API Secret',
    secondaryKeyRequired: true,
    secondaryKeyEnvVar: 'ECOURIER_API_SECRET',
    webhookTokenEnvVar: 'ECOURIER_WEBHOOK_TOKEN',
    webhookPathType: 'standard',
    extraFields: [
      {
        key: 'userId',
        label: 'User ID',
        placeholder: 'e.g. B8492',
        helperText: 'eCourier merchant USER-ID header value.',
        required: true,
      },
    ],
  },
  sundarban: {
    providerType: 'sundarban',
    defaultName: 'Sundarban Courier Service',
    defaultSlug: 'sundarban',
    shortLabel: 'Sundarban',
    coverageLabel: 'Traditional District Hub & Bulk Cargo Network',
    apiBaseUrl: 'https://api.sundarbancourierltd.com/v1',
    sandboxBaseUrl: 'https://api.sundarbancourierltd.com/v1',
    docsHint: 'Sundarban Corporate Parcel API / Hub Dispatch',
    primaryKeyLabel: 'API Key',
    primaryKeyRequired: true,
    primaryKeyEnvVar: 'SUNDARBAN_API_KEY',
    secondaryKeyLabel: 'Secret Key',
    secondaryKeyRequired: false,
    secondaryKeyEnvVar: 'SUNDARBAN_SECRET_KEY',
    webhookTokenEnvVar: null,
    webhookPathType: 'standard',
    extraFields: [
      {
        key: 'merchantId',
        label: 'Corporate Merchant ID',
        placeholder: 'e.g. SCS-CUM-104',
        helperText: 'Corporate account code assigned by Sundarban branch.',
        required: false,
      },
      {
        key: 'branchCode',
        label: 'Origin Branch Code',
        placeholder: 'e.g. CUM-01',
        helperText: 'Dispatch branch code (e.g., Cumilla / Dhaka Motijheel).',
        required: false,
      },
    ],
  },
  custom: {
    providerType: 'custom',
    defaultName: 'Custom Courier',
    defaultSlug: 'custom-courier',
    shortLabel: 'Custom',
    coverageLabel: 'Custom REST API & Webhook Integration',
    apiBaseUrl: '',
    sandboxBaseUrl: '',
    docsHint: 'Custom Bangladesh Courier API Integration',
    primaryKeyLabel: 'API Key',
    primaryKeyRequired: true,
    primaryKeyEnvVar: null,
    secondaryKeyLabel: 'Secret Key',
    secondaryKeyRequired: false,
    secondaryKeyEnvVar: null,
    webhookTokenEnvVar: null,
    webhookPathType: 'standard',
    extraFields: [
      {
        key: 'merchantCode',
        label: 'Merchant / Account Code',
        placeholder: 'Optional account ID',
        helperText: 'Optional merchant code sent with dispatch payloads.',
        required: false,
      },
    ],
  },
};

export const ALLOWED_COURIER_API_HOSTS: Record<
  Exclude<CourierProviderType, 'custom'>,
  readonly string[]
> = {
  steadfast: ['portal.packzy.com', 'portal.steadfast.com.bd'],
  pathao: ['api-hermes.pathao.com', 'courier-api-sandbox.pathao.com'],
  redx: ['openapi.redx.com.bd', 'sandbox.redx.com.bd'],
  paperfly: ['api.paperfly.com.bd', 'sandbox.paperfly.com.bd'],
  ecourier: ['backoffice.ecourier.com.bd', 'staging.ecourier.com.bd'],
  sundarban: ['api.sundarbancourierltd.com'],
};

const PRIVATE_OR_LOCAL_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/i,
  /^\[?fe80:/i,
  /^\[?fc/i,
  /^\[?fd/i,
];

export function isPrivateOrLocalHostname(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase();
  if (!clean) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) {
    return true;
  }
  return PRIVATE_OR_LOCAL_HOST_PATTERNS.some((pattern) => pattern.test(clean));
}

export function validateOutboundCourierUrl(
  rawUrl: string,
  providerType: CourierProviderType
): { valid: true; normalizedUrl: string } | { valid: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Courier API Base URL is required.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Courier API Base URL must be a valid HTTPS URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Courier API Base URL must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Credentials must not be embedded inside the URL.' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { valid: false, error: 'Non-standard ports are not allowed for outbound courier URLs.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrLocalHostname(host)) {
    return { valid: false, error: 'Private, loopback, or IP-literal hosts are blocked.' };
  }

  if (providerType !== 'custom') {
    const allowedHosts = ALLOWED_COURIER_API_HOSTS[providerType];
    if (!allowedHosts.includes(host)) {
      return {
        valid: false,
        error: `Host "${host}" is not an approved ${BANGLADESH_COURIER_PRESETS[providerType].defaultName} API endpoint.`,
      };
    }
  } else if (!host.includes('.')) {
    return { valid: false, error: 'Custom courier URL must use a valid public domain name.' };
  }

  return {
    valid: true,
    normalizedUrl: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, ''),
  };
}

export function maskSecretValue(secret: string | null | undefined): string {
  const clean = (secret ?? '').trim();
  if (!clean) return '';
  if (clean.length <= 6) {
    return '••••••••';
  }
  const tail = clean.slice(-4);
  const head = clean.length >= 12 ? clean.slice(0, 4) : '';
  return head ? `${head}••••••••${tail}` : `••••••••${tail}`;
}

export function slugifyCourierName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function buildCourierWebhookPath(courier: {
  slug: string;
  providerType: CourierProviderType;
}): string {
  if (courier.providerType === 'steadfast' && courier.slug === 'steadfast') {
    return '/wp-json/stdf-api/v1/webhook';
  }
  const safeSlug = slugifyCourierName(courier.slug) || 'courier';
  return `/api/v1/webhooks/courier/${safeSlug}`;
}

export function buildCourierWebhookUrl(
  origin: string,
  courier: { slug: string; providerType: CourierProviderType }
): string {
  const cleanOrigin = (origin || 'https://baharimart.com').trim().replace(/\/+$/, '');
  return `${cleanOrigin}${buildCourierWebhookPath(courier)}`;
}

export function mapSteadfastWebhookStatusToFulfillment(
  rawStatus: string
): OrderStatus | null {
  const normalized = rawStatus.trim().toLowerCase();
  if (!normalized) return null;
  if (normalized === 'delivered' || normalized === 'partial_delivered') {
    return 'DELIVERED';
  }
  if (normalized === 'cancelled' || normalized === 'cancelled_approval_pending') {
    return 'CANCELLED';
  }
  if (
    normalized === 'in_review' ||
    normalized === 'delivered_approval_pending' ||
    normalized === 'partial_delivered_approval_pending' ||
    normalized === 'in_transit' ||
    normalized === 'out_for_delivery'
  ) {
    return 'SHIPPED';
  }
  if (normalized === 'pending' || normalized === 'hold') {
    return 'PACKED';
  }
  return null;
}

export function sanitizeCourierForClient(
  record: CourierIntegrationRecord,
  envOverrides: CourierEnvOverrides = {}
): CourierPublicView {
  const preset = BANGLADESH_COURIER_PRESETS[record.providerType];
  const effectiveApiKey = (envOverrides.apiKey ?? '').trim() || record.credentials.apiKey.trim();
  const effectiveSecretKey =
    (envOverrides.secretKey ?? '').trim() || record.credentials.secretKey.trim();
  const effectiveWebhookToken =
    (envOverrides.webhookSecretToken ?? '').trim() ||
    record.credentials.webhookSecretToken.trim();

  const extraSecretsStatus: CourierPublicView['extraSecretsStatus'] = {};
  for (const field of preset.extraFields) {
    if (!field.secret) continue;
    const envVal = (envOverrides.extraSecrets?.[field.key] ?? '').trim();
    const storedVal = (record.credentials.extraSecrets[field.key] ?? '').trim();
    const effective = envVal || storedVal;
    extraSecretsStatus[field.key] = {
      configured: Boolean(effective),
      masked: maskSecretValue(effective),
      envManaged: Boolean(envVal),
    };
  }

  return {
    id: record.id,
    slug: record.slug,
    name: record.name,
    providerType: record.providerType,
    isBuiltIn: record.isBuiltIn,
    enabled: record.enabled,
    environment: record.environment,
    sendCustomerNotes: record.sendCustomerNotes,
    apiBaseUrl: record.apiBaseUrl,
    webhookPath: buildCourierWebhookPath(record),
    hasApiKey: Boolean(effectiveApiKey),
    apiKeyMasked: maskSecretValue(effectiveApiKey),
    apiKeyEnvManaged: Boolean((envOverrides.apiKey ?? '').trim()),
    apiKeyEnvVar: preset.primaryKeyEnvVar,
    hasSecretKey: Boolean(effectiveSecretKey),
    secretKeyMasked: maskSecretValue(effectiveSecretKey),
    secretKeyEnvManaged: Boolean((envOverrides.secretKey ?? '').trim()),
    secretKeyEnvVar: preset.secondaryKeyEnvVar,
    hasWebhookSecretToken: Boolean(effectiveWebhookToken),
    webhookSecretTokenMasked: maskSecretValue(effectiveWebhookToken),
    webhookTokenEnvManaged: Boolean((envOverrides.webhookSecretToken ?? '').trim()),
    webhookTokenEnvVar: preset.webhookTokenEnvVar,
    extraConfig: { ...record.credentials.extraConfig },
    extraSecretsStatus,
    lastSignalReceivedAt: record.lastSignalReceivedAt,
    lastSignalStatus: record.lastSignalStatus,
    lastSignalConsignmentId: record.lastSignalConsignmentId,
    lastConnectionCheckAt: record.lastConnectionCheckAt,
    lastConnectionStatus: record.lastConnectionStatus,
    lastConnectionMessage: record.lastConnectionMessage,
    lastKnownBalanceBdt: record.lastKnownBalanceBdt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function validateCourierUpdateRequirements(params: {
  providerType: CourierProviderType;
  enabled: boolean;
  hasEffectiveApiKey: boolean;
  hasEffectiveSecretKey: boolean;
}): { valid: true } | { valid: false; fieldErrors: Record<string, string> } {
  const preset = BANGLADESH_COURIER_PRESETS[params.providerType];
  const fieldErrors: Record<string, string> = {};

  if (params.enabled) {
    if (preset.primaryKeyRequired && !params.hasEffectiveApiKey) {
      fieldErrors.apiKey = `${preset.primaryKeyLabel} is required to enable ${preset.defaultName}.`;
    }
    if (preset.secondaryKeyRequired && !params.hasEffectiveSecretKey) {
      fieldErrors.secretKey = `${preset.secondaryKeyLabel ?? 'Secret Key'} is required to enable ${preset.defaultName}.`;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, fieldErrors };
  }
  return { valid: true };
}

export function validateCourierInvoiceSettingsInput(input: {
  businessName: string;
  businessAddress: string;
  businessEmail: string;
  businessNumber: string;
  termsAndConditions?: string;
}): { valid: true } | { valid: false; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};

  if (input.businessName.trim().length < 2) {
    fieldErrors.businessName = 'Please enter your business name.';
  }
  if (input.businessAddress.trim().length < 5) {
    fieldErrors.businessAddress = 'Please enter your business address.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.businessEmail.trim())) {
    fieldErrors.businessEmail = 'Please enter a valid business email.';
  }
  const digits = input.businessNumber.replace(/[^\d+]/g, '');
  if (digits.length < 10 || digits.length > 16) {
    fieldErrors.businessNumber = 'Please enter a valid business contact number.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, fieldErrors };
  }
  return { valid: true };
}

export function buildDefaultCourierInvoiceSettings(nowIso: string): CourierInvoiceSettings {
  return {
    businessName: 'BahariMart',
    businessAddress: 'Boxgonj Bazar, Nangalkot, Cumilla',
    businessEmail: 'baharimart.sales@gmail.com',
    businessNumber: '01970447979',
    termsAndConditions:
      'Please verify parcel condition in front of the delivery agent before paying COD. For exchange or support, contact BahariMart within 48 hours of delivery.',
    businessLogoUrl: null,
    businessLogoName: null,
    updatedAt: nowIso,
  };
}

export function buildInitialBangladeshCouriers(nowIso: string): CourierIntegrationRecord[] {
  const orderedTypes: Exclude<CourierProviderType, 'custom'>[] = [
    'steadfast',
    'pathao',
    'redx',
    'paperfly',
    'ecourier',
    'sundarban',
  ];

  return orderedTypes.map((providerType) => {
    const preset = BANGLADESH_COURIER_PRESETS[providerType];
    return {
      id: `courier-${preset.defaultSlug}`,
      slug: preset.defaultSlug,
      name: preset.defaultName,
      providerType,
      isBuiltIn: true,
      enabled: false,
      environment: 'production',
      sendCustomerNotes: true,
      apiBaseUrl: preset.apiBaseUrl,
      credentials: {
        apiKey: '',
        secretKey: '',
        webhookSecretToken: '',
        extraConfig: {},
        extraSecrets: {},
      },
      lastSignalReceivedAt: null,
      lastSignalStatus: null,
      lastSignalConsignmentId: null,
      lastConnectionCheckAt: null,
      lastConnectionStatus: 'untested',
      lastConnectionMessage: null,
      lastKnownBalanceBdt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });
}
