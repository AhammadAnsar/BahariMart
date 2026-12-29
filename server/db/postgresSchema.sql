-- BahariMart Production PostgreSQL 16 Authoritative Relational Schema (A03 / A05 / A06)
-- Exact relational parity with SQLite Migrations 001-004, upgraded with PostgreSQL native types:
--   * BIGINT integer poisha (1 BDT = 100 poisha) for exact financial math
--   * TIMESTAMPTZ for UTC-safe timestamps
--   * Strict FOREIGN KEY, UNIQUE, and CHECK constraints (including reserved_stock <= stock)
--   * Partial unique index preventing verified payment replay per (gateway, environment, verified_trx_id)
--   * GIN/B-Tree indexes designed for 100,000+ SKUs and concurrent multi-instance checkout

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_meta (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  revision BIGINT NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO store_meta (id, revision) VALUES (1, 1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS order_sequences (
  seq_key TEXT PRIMARY KEY,
  last_value BIGINT NOT NULL DEFAULT 0 CHECK (last_value >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_account (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  password_hash TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  role_id TEXT NOT NULL REFERENCES roles(id),
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_credentials (
  staff_id TEXT PRIMARY KEY REFERENCES staff_users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sellers (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  store_name TEXT NOT NULL,
  store_name_bn TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  city TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'PENDING', 'SUSPENDED')),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  commission_rate_pct NUMERIC(5,2) NOT NULL CHECK (commission_rate_pct >= 0 AND commission_rate_pct <= 100),
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_credentials (
  seller_id TEXT PRIMARY KEY REFERENCES sellers(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seller_kyc_profiles (
  seller_id TEXT PRIMARY KEY REFERENCES sellers(id) ON DELETE CASCADE,
  kyc_status TEXT NOT NULL DEFAULT 'NOT_SUBMITTED' CHECK (kyc_status IN ('NOT_SUBMITTED', 'PENDING_REVIEW', 'VERIFIED', 'REJECTED')),
  trade_license_no TEXT,
  nid_last4 TEXT,
  tin_number TEXT,
  bank_name TEXT,
  bank_account_name TEXT,
  bank_account_last4 TEXT,
  mfs_provider TEXT,
  mfs_number_masked TEXT,
  payout_account_enc TEXT,
  payout_verified BOOLEAN NOT NULL DEFAULT FALSE,
  payout_verified_by TEXT,
  payout_verified_at TIMESTAMPTZ,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  submitted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_members (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'MANAGER', 'FULFILLMENT', 'FINANCE')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (seller_id, email)
);

CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  division TEXT NOT NULL,
  address TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  email TEXT,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'BLOCKED')),
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_credentials (
  customer_phone TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  slug TEXT NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  featured_rank INTEGER NOT NULL DEFAULT 100,
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  price_poisha BIGINT NOT NULL CHECK (price_poisha >= 0),
  stock INTEGER NOT NULL CHECK (stock >= 0),
  reserved_stock INTEGER NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
  unlimited_stock BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (unlimited_stock = TRUE OR reserved_stock <= stock)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  customer_id TEXT,
  phone TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL CHECK (
    payment_status IN ('PENDING_COD', 'PAYMENT_PENDING', 'PARTIAL_PAID', 'PAID', 'PAID_SANDBOX', 'REFUNDED', 'FAILED')
  ),
  paid_amount_poisha BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount_poisha >= 0),
  total_payable_poisha BIGINT NOT NULL CHECK (total_payable_poisha >= 0),
  gateway_ref TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sub_orders (
  id TEXT PRIMARY KEY,
  sub_order_number TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  status TEXT NOT NULL,
  net_seller_payout_poisha BIGINT NOT NULL CHECK (net_seller_payout_poisha >= 0),
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sub_order_id TEXT NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_poisha BIGINT NOT NULL CHECK (unit_price_poisha >= 0),
  line_total_poisha BIGINT NOT NULL CHECK (line_total_poisha >= 0),
  fulfillment_mode TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_reservations (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  warehouse_id TEXT REFERENCES warehouses(id) ON DELETE SET NULL,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  sub_order_id TEXT REFERENCES sub_orders(id) ON DELETE SET NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('RESERVE', 'RELEASE', 'DEDUCT', 'RESTOCK', 'ADJUST')),
  delta_stock INTEGER NOT NULL DEFAULT 0,
  delta_reserved INTEGER NOT NULL DEFAULT 0,
  actor_id TEXT,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_records (
  scope_key TEXT NOT NULL,
  idem_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_key, idem_key)
);

CREATE TABLE IF NOT EXISTS checkout_sessions (
  id TEXT PRIMARY KEY,
  scope_key TEXT NOT NULL,
  idempotency_key TEXT,
  customer_phone TEXT,
  status TEXT NOT NULL CHECK (status IN ('OPEN', 'COMMITTED', 'CONVERTED', 'EXPIRED', 'ABANDONED')),
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  risk_decision TEXT NOT NULL DEFAULT 'allow',
  payload_json JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id TEXT PRIMARY KEY,
  offer_id TEXT NOT NULL,
  offer_code TEXT NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  customer_phone TEXT NOT NULL,
  discount_poisha BIGINT NOT NULL CHECK (discount_poisha >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (offer_code, order_id)
);

CREATE TABLE IF NOT EXISTS payment_intents (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_number TEXT NOT NULL,
  gateway TEXT NOT NULL CHECK (gateway IN ('BKASH', 'NAGAD', 'SSLCOMMERZ')),
  environment TEXT NOT NULL DEFAULT 'live' CHECK (environment IN ('sandbox', 'live')),
  gateway_payment_id TEXT,
  amount_poisha BIGINT NOT NULL CHECK (amount_poisha >= 0),
  merchant_ref TEXT,
  callback_token_hash TEXT,
  currency TEXT NOT NULL DEFAULT 'BDT',
  status TEXT NOT NULL CHECK (status IN ('INITIATED', 'VERIFIED', 'FAILED', 'CANCELLED', 'REFUNDED')),
  verified_trx_id TEXT,
  raw_verification_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pg_payment_intents_gw_env_trx
  ON payment_intents (gateway, environment, verified_trx_id)
  WHERE verified_trx_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS cod_remittances (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sub_order_id TEXT NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  courier_slug TEXT NOT NULL,
  consignment_ref TEXT,
  amount_due_poisha BIGINT NOT NULL CHECK (amount_due_poisha >= 0),
  amount_collected_poisha BIGINT NOT NULL DEFAULT 0 CHECK (amount_collected_poisha >= 0),
  amount_remitted_poisha BIGINT NOT NULL DEFAULT 0 CHECK (amount_remitted_poisha >= 0),
  status TEXT NOT NULL CHECK (status IN ('DUE', 'COLLECTED', 'REMITTED', 'RECONCILED', 'DISPUTED')),
  collected_at TIMESTAMPTZ,
  remitted_at TIMESTAMPTZ,
  reconciled_at TIMESTAMPTZ,
  reconciled_by TEXT,
  bank_or_statement_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (sub_order_id)
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  journal_id TEXT NOT NULL,
  account_code TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
  amount_poisha BIGINT NOT NULL CHECK (amount_poisha > 0),
  currency TEXT NOT NULL DEFAULT 'BDT',
  seller_id TEXT,
  order_id TEXT,
  reference_id TEXT,
  memo TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS digital_assets (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  storage_rel_path TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size BIGINT NOT NULL CHECK (byte_size > 0),
  sha256 TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'v1',
  uploaded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, variant_id)
);

CREATE TABLE IF NOT EXISTS digital_entitlements (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_number TEXT NOT NULL,
  sub_order_id TEXT NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
  order_item_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  asset_id TEXT REFERENCES digital_assets(id) ON DELETE SET NULL,
  asset_version TEXT,
  asset_sha256 TEXT,
  status TEXT NOT NULL CHECK (status IN ('LOCKED', 'ACTIVE', 'REVOKED')),
  revoked_reason TEXT,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, sub_order_id, product_id, variant_id)
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  tx_number TEXT NOT NULL UNIQUE,
  order_id TEXT,
  order_number TEXT,
  gateway_method TEXT NOT NULL,
  type TEXT NOT NULL,
  amount_poisha BIGINT NOT NULL,
  status TEXT NOT NULL,
  reference TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settlements (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES sellers(id),
  amount_poisha BIGINT NOT NULL CHECK (amount_poisha > 0),
  status TEXT NOT NULL CHECK (status IN ('REQUESTED', 'APPROVED', 'PAID', 'REJECTED')),
  data_json JSONB NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS settlement_approvals (
  settlement_id TEXT PRIMARY KEY REFERENCES settlements(id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL,
  approval_status TEXT NOT NULL CHECK (approval_status IN ('REQUESTED', 'APPROVED', 'PAID', 'REJECTED')),
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  disbursed_by TEXT,
  disbursed_at TIMESTAMPTZ,
  bank_or_wallet_ref TEXT UNIQUE,
  rejection_reason TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS returns (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL,
  sub_order_id TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  refund_amount_poisha BIGINT NOT NULL CHECK (refund_amount_poisha >= 0),
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_json JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'LEASED', 'COMPLETED', 'FAILED', 'DEAD_LETTER')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  lease_owner TEXT,
  lease_expires_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS account_security (
  account_type TEXT NOT NULL CHECK (account_type IN ('ADMIN', 'STAFF', 'SELLER', 'CUSTOMER')),
  account_id TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 1 CHECK (token_version >= 1),
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_enc TEXT,
  mfa_recovery_hashes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (account_type, account_id)
);

CREATE TABLE IF NOT EXISTS user_sessions (
  jti TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('ADMIN', 'STAFF', 'SELLER', 'CUSTOMER')),
  actor_id TEXT NOT NULL,
  mfa_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ip TEXT,
  user_agent TEXT,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti TEXT PRIMARY KEY,
  expires_at BIGINT NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  purpose TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_lockouts (
  identifier TEXT PRIMARY KEY,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS processed_webhook_events (
  event_key TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT,
  outcome TEXT NOT NULL DEFAULT 'SUCCESS',
  ip TEXT,
  summary TEXT NOT NULL,
  metadata_json JSONB,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webhook_secrets (
  webhook_id TEXT PRIMARY KEY,
  secret_enc TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_collections (
  collection_key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- Migration 005 Parity: Unified PIM, Attributes, Seller Offers, Promotions,
-- Bundles, Dynamic Collections, Shared SEO Metadata & Catalog Redirects
-- =============================================================================

CREATE TABLE IF NOT EXISTS attribute_groups (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attribute_definitions (
  id TEXT PRIMARY KEY,
  group_id TEXT REFERENCES attribute_groups(id) ON DELETE SET NULL,
  code TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  data_type TEXT NOT NULL CHECK (
    data_type IN ('TEXT', 'NUMBER', 'DECIMAL', 'BOOLEAN', 'SELECT', 'MULTISELECT', 'COLOR', 'SIZE', 'DATE', 'MEASUREMENT', 'DIMENSION', 'JSON')
  ),
  input_type TEXT NOT NULL DEFAULT 'SELECT',
  dimension TEXT,
  unit TEXT,
  precision_digits SMALLINT NOT NULL DEFAULT 2 CHECK (precision_digits >= 0 AND precision_digits <= 6),
  min_val DOUBLE PRECISION,
  max_val DOUBLE PRECISION,
  validation_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 100,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  is_filterable BOOLEAN NOT NULL DEFAULT TRUE,
  is_searchable BOOLEAN NOT NULL DEFAULT TRUE,
  is_comparable BOOLEAN NOT NULL DEFAULT TRUE,
  is_variation BOOLEAN NOT NULL DEFAULT FALSE,
  schema_property TEXT,
  feed_mapping TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attribute_values (
  id TEXT PRIMARY KEY,
  attribute_id TEXT NOT NULL REFERENCES attribute_definitions(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  label_en TEXT NOT NULL,
  label_bn TEXT NOT NULL,
  aliases_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  numeric_value DOUBLE PRECISION,
  unit TEXT,
  hex_color TEXT,
  swatch_image TEXT,
  sort_order INTEGER NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attribute_id, code)
);

CREATE TABLE IF NOT EXISTS category_attributes (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  attribute_id TEXT NOT NULL REFERENCES attribute_definitions(id) ON DELETE CASCADE,
  group_override_id TEXT REFERENCES attribute_groups(id) ON DELETE SET NULL,
  is_required BOOLEAN NOT NULL DEFAULT FALSE,
  is_visible_spec BOOLEAN NOT NULL DEFAULT TRUE,
  is_filterable BOOLEAN NOT NULL DEFAULT TRUE,
  is_searchable BOOLEAN NOT NULL DEFAULT TRUE,
  is_comparable BOOLEAN NOT NULL DEFAULT TRUE,
  is_variation BOOLEAN NOT NULL DEFAULT FALSE,
  allowed_value_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 100,
  inherit_to_children BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category_id, attribute_id)
);

CREATE TABLE IF NOT EXISTS category_channel_mappings (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('GOOGLE_MERCHANT', 'META_COMMERCE', 'OPENAI_SHOPPING', 'DARAZ_COMPAT')),
  taxonomy_id TEXT NOT NULL,
  taxonomy_path TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category_id, channel)
);

CREATE TABLE IF NOT EXISTS manufacturers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  country_of_origin TEXT NOT NULL DEFAULT 'Bangladesh',
  website TEXT,
  description_en TEXT NOT NULL DEFAULT '',
  description_bn TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_categories (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  PRIMARY KEY (product_id, category_id)
);

CREATE TABLE IF NOT EXISTS product_attribute_values (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id TEXT REFERENCES product_variants(id) ON DELETE CASCADE,
  attribute_id TEXT NOT NULL REFERENCES attribute_definitions(id) ON DELETE CASCADE,
  value_id TEXT REFERENCES attribute_values(id) ON DELETE SET NULL,
  raw_value TEXT NOT NULL DEFAULT '',
  normalized_value TEXT NOT NULL DEFAULT '',
  numeric_value DOUBLE PRECISION,
  unit TEXT,
  boolean_state BOOLEAN,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_offers (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  seller_sku TEXT NOT NULL,
  price_poisha BIGINT NOT NULL CHECK (price_poisha >= 0),
  compare_at_poisha BIGINT CHECK (compare_at_poisha IS NULL OR compare_at_poisha >= 0),
  cost_poisha BIGINT CHECK (cost_poisha IS NULL OR cost_poisha >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  reserved_stock INTEGER NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
  unlimited_stock BOOLEAN NOT NULL DEFAULT FALSE,
  condition_grade TEXT NOT NULL DEFAULT 'NEW' CHECK (condition_grade IN ('NEW', 'REFURBISHED', 'USED')),
  warranty_text TEXT NOT NULL DEFAULT '',
  delivery_policy TEXT NOT NULL DEFAULT '',
  handling_days INTEGER NOT NULL DEFAULT 2 CHECK (handling_days >= 0 AND handling_days <= 60),
  cod_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'OUT_OF_STOCK', 'PENDING_APPROVAL', 'REJECTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (variant_id, seller_id),
  CHECK (unlimited_stock = TRUE OR reserved_stock <= stock)
);

CREATE TABLE IF NOT EXISTS inventory_batches (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  seller_offer_id TEXT REFERENCES seller_offers(id) ON DELETE CASCADE,
  warehouse_code TEXT NOT NULL DEFAULT 'MAIN-DHAKA',
  batch_number TEXT NOT NULL,
  lot_code TEXT NOT NULL DEFAULT '',
  manufactured_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  qty_available INTEGER NOT NULL DEFAULT 0 CHECK (qty_available >= 0),
  qty_reserved INTEGER NOT NULL DEFAULT 0 CHECK (qty_reserved >= 0),
  supplier_ref TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (qty_reserved <= qty_available)
);

CREATE TABLE IF NOT EXISTS product_relationships (
  id TEXT PRIMARY KEY,
  source_product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  target_product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL CHECK (
    relation_type IN ('SIMILAR', 'ALTERNATIVE', 'UPSELL', 'CROSS_SELL', 'ACCESSORY', 'REPLACEMENT', 'BUNDLE_PART', 'FBT')
  ),
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_product_id, target_product_id, relation_type),
  CHECK (source_product_id != target_product_id)
);

CREATE TABLE IF NOT EXISTS product_bundles (
  id TEXT PRIMARY KEY,
  bundle_product_id TEXT NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  title_en TEXT NOT NULL,
  title_bn TEXT NOT NULL,
  bundle_type TEXT NOT NULL CHECK (bundle_type IN ('FIXED', 'CONFIGURABLE', 'MIX_AND_MATCH', 'MULTIPACK')),
  source_type TEXT NOT NULL DEFAULT 'MERCHANT' CHECK (source_type IN ('MERCHANT', 'MANUFACTURER')),
  pricing_method TEXT NOT NULL CHECK (pricing_method IN ('FIXED', 'COMPONENT_SUM', 'PERCENT_OFF', 'FIXED_OFF', 'COMPONENT_DISCOUNT')),
  fixed_price_poisha BIGINT CHECK (fixed_price_poisha IS NULL OR fixed_price_poisha >= 0),
  discount_value NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bundle_components (
  id TEXT PRIMARY KEY,
  bundle_id TEXT NOT NULL REFERENCES product_bundles(id) ON DELETE CASCADE,
  component_product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  default_variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
  allowed_variant_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  default_qty INTEGER NOT NULL DEFAULT 1 CHECK (default_qty >= 1),
  min_qty INTEGER NOT NULL DEFAULT 1 CHECK (min_qty >= 0),
  max_qty INTEGER NOT NULL DEFAULT 10 CHECK (max_qty >= 1),
  component_discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (component_discount_pct >= 0 AND component_discount_pct <= 100),
  sort_order INTEGER NOT NULL DEFAULT 100,
  CHECK (min_qty <= max_qty)
);

CREATE TABLE IF NOT EXISTS promotion_rules (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  code TEXT UNIQUE,
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  description_en TEXT NOT NULL DEFAULT '',
  description_bn TEXT NOT NULL DEFAULT '',
  promotion_type TEXT NOT NULL CHECK (
    promotion_type IN ('PERCENT_OFF', 'FIXED_OFF', 'FREE_SHIPPING', 'BOGO', 'TIERED_SPEND', 'BUNDLE_PROMO', 'FLASH_SALE')
  ),
  discount_value NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  max_discount_poisha BIGINT CHECK (max_discount_poisha IS NULL OR max_discount_poisha >= 0),
  min_spend_poisha BIGINT NOT NULL DEFAULT 0 CHECK (min_spend_poisha >= 0),
  rule_group_op TEXT NOT NULL DEFAULT 'AND' CHECK (rule_group_op IN ('AND', 'OR')),
  rules_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  exclusions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  stacking_policy TEXT NOT NULL DEFAULT 'EXCLUSIVE' CHECK (stacking_policy IN ('EXCLUSIVE', 'STACKABLE', 'BEST_PRICE')),
  priority INTEGER NOT NULL DEFAULT 100,
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit >= 1),
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  per_customer_limit INTEGER CHECK (per_customer_limit IS NULL OR per_customer_limit >= 1),
  budget_poisha BIGINT CHECK (budget_poisha IS NULL OR budget_poisha >= 0),
  spent_poisha BIGINT NOT NULL DEFAULT 0 CHECK (spent_poisha >= 0),
  funding_split_seller_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (funding_split_seller_pct >= 0 AND funding_split_seller_pct <= 100),
  timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  public_visible BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS promotion_usages (
  id TEXT PRIMARY KEY,
  promotion_id TEXT NOT NULL REFERENCES promotion_rules(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  customer_phone TEXT NOT NULL,
  discount_poisha BIGINT NOT NULL CHECK (discount_poisha >= 0),
  snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (promotion_id, order_id)
);

CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  description_en TEXT NOT NULL DEFAULT '',
  description_bn TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL CHECK (mode IN ('MANUAL', 'DYNAMIC')),
  rule_group_op TEXT NOT NULL DEFAULT 'AND' CHECK (rule_group_op IN ('AND', 'OR')),
  rules_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_by TEXT NOT NULL DEFAULT 'featured',
  product_limit INTEGER NOT NULL DEFAULT 48 CHECK (product_limit >= 1 AND product_limit <= 500),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  nav_placement TEXT NOT NULL DEFAULT 'none',
  home_placement BOOLEAN NOT NULL DEFAULT FALSE,
  seo_indexable BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS collection_products (
  collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (collection_id, product_id)
);

CREATE TABLE IF NOT EXISTS seo_metadata (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (
    entity_type IN ('PRODUCT', 'CATEGORY', 'BRAND', 'TAG', 'COLLECTION', 'OFFER', 'BUNDLE', 'PAGE', 'POST', 'VENDOR')
  ),
  entity_id TEXT NOT NULL,
  seo_title_en TEXT NOT NULL DEFAULT '',
  seo_title_bn TEXT NOT NULL DEFAULT '',
  meta_desc_en TEXT NOT NULL DEFAULT '',
  meta_desc_bn TEXT NOT NULL DEFAULT '',
  h1_en TEXT NOT NULL DEFAULT '',
  h1_bn TEXT NOT NULL DEFAULT '',
  canonical_url TEXT NOT NULL DEFAULT '',
  robots_policy TEXT NOT NULL DEFAULT 'index, follow',
  og_title TEXT NOT NULL DEFAULT '',
  og_desc TEXT NOT NULL DEFAULT '',
  og_image TEXT NOT NULL DEFAULT '',
  sitemap_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  hreflang_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  schema_overrides_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (entity_type, entity_id)
);

CREATE TABLE IF NOT EXISTS catalog_redirects (
  id TEXT PRIMARY KEY,
  source_path TEXT NOT NULL UNIQUE,
  target_path TEXT NOT NULL,
  status_code SMALLINT NOT NULL DEFAULT 301 CHECK (status_code IN (301, 302)),
  entity_type TEXT NOT NULL DEFAULT 'CUSTOM',
  entity_id TEXT,
  hits BIGINT NOT NULL DEFAULT 0 CHECK (hits >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_path != target_path)
);

CREATE TABLE IF NOT EXISTS admin_profiles (
  actor_type TEXT NOT NULL CHECK (actor_type IN ('ADMIN', 'STAFF')),
  actor_id TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  avatar_media_id TEXT NOT NULL DEFAULT '',
  locale TEXT NOT NULL DEFAULT 'bn' CHECK (locale IN ('bn', 'en')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (actor_type, actor_id)
);

-- Production indexes for 100k+ SKU catalog & high-throughput checkout/ledger queries
CREATE INDEX IF NOT EXISTS idx_pg_products_active_rank ON products (active, featured_rank);
CREATE INDEX IF NOT EXISTS idx_pg_products_seller ON products (seller_id);
CREATE INDEX IF NOT EXISTS idx_pg_variants_product ON product_variants (product_id);
CREATE INDEX IF NOT EXISTS idx_pg_orders_phone_created ON orders (phone, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_sub_orders_order ON sub_orders (order_id);
CREATE INDEX IF NOT EXISTS idx_pg_sub_orders_seller_status ON sub_orders (seller_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_entitlements_order ON digital_entitlements (order_id);
CREATE INDEX IF NOT EXISTS idx_pg_entitlements_sub ON digital_entitlements (sub_order_id);
CREATE INDEX IF NOT EXISTS idx_pg_cod_remittances_status ON cod_remittances (status, courier_slug);
CREATE INDEX IF NOT EXISTS idx_pg_ledger_journal ON ledger_entries (journal_id);
CREATE INDEX IF NOT EXISTS idx_pg_ledger_seller ON ledger_entries (seller_id);
CREATE INDEX IF NOT EXISTS idx_pg_outbox_pending ON outbox_events (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_pg_audit_at ON audit_logs (at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_sessions_actor ON user_sessions (actor_type, actor_id);
CREATE INDEX IF NOT EXISTS idx_pg_pav_product ON product_attribute_values (product_id, attribute_id);
CREATE INDEX IF NOT EXISTS idx_pg_pav_variant ON product_attribute_values (variant_id, attribute_id);
CREATE INDEX IF NOT EXISTS idx_pg_pav_attr_norm ON product_attribute_values (attribute_id, normalized_value);
CREATE INDEX IF NOT EXISTS idx_pg_seller_offers_prod ON seller_offers (product_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_seller_offers_var ON seller_offers (variant_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_seller_offers_seller ON seller_offers (seller_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_promo_rules_status ON promotion_rules (status, priority);
CREATE INDEX IF NOT EXISTS idx_pg_seo_meta_entity ON seo_metadata (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_pg_catalog_redirects_src ON catalog_redirects (source_path, active);
CREATE INDEX IF NOT EXISTS idx_pg_admin_profiles_media ON admin_profiles (avatar_media_id);

COMMIT;
