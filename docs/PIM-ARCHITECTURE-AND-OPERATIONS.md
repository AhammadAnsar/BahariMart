# BahariMart Unified PIM, Catalog, Merchandising, Native SEO & AI Commerce Architecture

## 1. Architecture Overview

BahariMart uses a **single relational source of truth** (SQLite ACID WAL via `node:sqlite` with mirrored PostgreSQL schema in `server/db/postgresSchema.sql` and migration verifier `scripts/migrate-sqlite-to-postgres.ts`). One normalized catalog record drives:

1. **Storefront PDP & Technical Specifications** (`GET /api/v1/catalog/products/:slug/pim`)
2. **Faceted Discovery & Same-Variant Multi-Attribute Filtering** (`GET /api/v1/catalog/products`)
3. **Category-Aware Product Comparison** (`GET /api/v1/catalog/compare`)
4. **Atomic Multi-Vendor Checkout** (`POST /api/v1/checkout/quote`, `POST /api/v1/orders`)
5. **Server-Side Rendered SEO, Bilingual `hreflang`, & Schema.org `@graph` JSON-LD** (`server/seo/ssrHtml.ts`)
6. **Multi-Channel Merchant Feeds & Validation** (Google Merchant XML, OpenAI Shopping JSON, Meta Catalog CSV)
7. **Versioned Agentic Commerce Protocol (ACP/UCP) Manifest & Quote API** (`/api/v1/agent-commerce/*`)

---

## 2. Database Schema & Migrations (Migration 005)

Migration `005_unified_pim_catalog_merchandising_seo` in `server/db/sqlDatabase.ts` (mirrored identically in `server/db/postgresSchema.sql`) adds 19 relational tables:

- **Global Attributes & Governance**: `attribute_groups`, `attribute_definitions`, `attribute_values`, `category_attributes`, `category_channel_mappings`, `product_attribute_values`
- **Brand, Category & Product Metadata**: `manufacturers`, `product_categories`, `inventory_batches`, `product_relationships`
- **Multi-Vendor Seller Offers**: `seller_offers` (enforced by SQLite triggers `trg_seller_offers_stock_ins` / `trg_seller_offers_stock_upd` ensuring `stock_quantity >= 0`, `reserved_quantity >= 0`, `reserved_quantity <= stock_quantity`)
- **Merchandising**: `product_bundles`, `bundle_components`, `promotion_rules`, `promotion_usages`, `collections`, `collection_products`
- **Native SEO & Redirects**: `seo_metadata`, `catalog_redirects`

`SqlDatabase.writeFullState()` uses diff-upsert semantics for `products` and `product_variants` so PIM foreign-key child rows are never cascade-wiped during store mutations.

---

## 3. Core Domain Engines

### Attribute Normalization & Governance (`src/shared/pimEngine.ts`, `server/db/pimRepository.ts`)
- Converts Bengali digits (`০-৯`) to ASCII, parses numeric measurements with unit conversion (e.g. `0.5 kg` ↔ `500 g`, `1000 ml` ↔ `1 L`, `8GB` / `8 GB` / `৮ জিবি` → canonical `8`), and resolves bilingual aliases (`Black` / `কালো` → canonical value ID).
- Blocks destructive deletion of attribute definitions/values currently referenced by active products, and blocks incompatible `dataType` changes when values exist.

### Category Hierarchy & Attribute Inheritance
- `wouldCreateCategoryCycle` blocks self-parenting and multi-level cycles (`A -> B -> C -> A`).
- `resolveCategoryAttributeTemplate` walks ancestors root-to-leaf, inheriting parent attributes marked `inheritToChildren=true` while allowing child categories and primary categories to take precedence.
- Category, product, and brand slug updates automatically insert `301` records into `catalog_redirects`.

### Variations & Same-Variant Multi-Attribute Filtering
- `matchesSameVariantFilters` evaluates OR within a single attribute (e.g. `Color: Black OR Blue`) and AND across attributes (e.g. `Color: Black AND Size: XL`).
- When filtering on variant-level axes, a product matches ONLY if a **single in-stock variant** satisfies all requested variant-level filters simultaneously (e.g. a product with `Black-M` and `Blue-XL` does **not** match `Black & XL`).

### Multi-Vendor Master Product → Variant → Seller Offer Separation
- Competing verified sellers can create offers on the same master product/variant with independent price (integer poisha), stock, warranty, condition, and handling days.
- Seller endpoints (`/api/v1/seller/offers*`) strictly enforce vendor isolation (`req.session.sellerId === offer.sellerId`) — cross-seller modification returns HTTP `403`.
- Checkout (`POST /api/v1/orders`) validates selected `sellerOfferId` stock, attributes revenue & sub-order split to the selected seller, and reserves seller offer stock inside the single `BEGIN IMMEDIATE` ACID transaction.

### Centralized Promotion Engine & Simulator Parity (`src/shared/merchandisingEngine.ts`)
- Both Checkout (`POST /api/v1/orders`, `POST /api/v1/checkout/quote`) and the Admin Eligibility Simulator (`POST /api/v1/admin/pim/promotions/simulate`) execute the exact same `calculatePromotionsForCart` function.
- Supports AND/OR include/exclude condition groups, Asia/Dhaka schedules, stacking/priority policies, integer-poisha min-subtotal and max-discount caps, and atomic `recordPromotionUsageInTx` enforcement of global usage, per-customer usage, and campaign budget caps.

### Component-Backed Bundles & Virtual Stock
- `wouldCreateBundleCycle` rejects circular bundle graphs (`A -> B -> A`).
- `computeBundleAvailabilityAndPricing` computes live virtual stock from minimum component availability (`floor(componentAvailable / requiredQty)`) and integer-poisha bundle savings.
- Checkout blocks orders exceeding virtual stock and reserves every component variant inside the same `BEGIN IMMEDIATE` transaction (recording `inventory_reservations` and `stock_movements`).

### Manual & Dynamic Collections
- `evaluateCollectionProducts` evaluates manual pins or dynamic rule predicates (category, brand, tags, attributes, price range, discount %, stock status, real order sales counts) against live catalog state.

### Catalog Readiness Checker
- `evaluateProductReadiness` inspects title, description, media, price, SKU, stock, required category attributes, and SEO completeness, returning **Blocking Errors**, **Advisory Warnings**, **Passed Checks**, and an **Internal Data-Quality Score (0–100)**.
- **Explicit Policy**: This score is strictly an internal data-completeness metric and does not claim or guarantee search engine or AI shopping ranking outcomes.

---

## 4. Native SEO, JSON-LD, Merchant Feeds & Agentic Commerce

- **SSR & Crawl Hygiene (`server/seo/ssrHtml.ts`)**:
  - Canonical URLs, bilingual `hreflang` (`en`, `bn`, `x-default`), OpenGraph/Twitter tags, and true HTTP `404` for unknown/unpublished entities.
  - Faceted query URLs (e.g. `?attr_color=black&minPrice=500`) automatically emit `noindex, follow` pointing to the clean canonical path to prevent crawl traps.
  - Tag pages default to `noindex, follow` unless explicitly approved via `seo_metadata`.
- **Schema.org `@graph` JSON-LD**: Emits `Product`, `ProductGroup` (`hasVariant`, `variesBy`), `Offer` / `AggregateOffer`, `OfferShippingDetails`, `MerchantReturnPolicy`, `Brand`, `BreadcrumbList`, `CollectionPage`, `ItemList`, approved `Review` / `AggregateRating`, and normalized `PropertyValue` specs strictly derived from live DB records.
- **Merchant Feeds**:
  - `GET /api/v1/feeds/google-merchant.xml`
  - `GET /api/v1/feeds/openai-commerce.json`
  - `GET /api/v1/feeds/meta-catalog.csv`
  - `GET /api/v1/admin/pim/feeds/:channel/validate` (channel readiness report showing Ready vs Blocked items and missing required fields)
- **Agentic Commerce Protocol (ACP/UCP)**:
  - `GET /api/v1/agent-commerce/manifest.json` (versioned capability & policy discovery)
  - `POST /api/v1/agent-commerce/quote` (real-time server-authoritative stock, price, seller offer, delivery, and promotion quote without requiring client-side trust)
- **Optional Grounded AI Content Assistant**:
  - `POST /api/v1/admin/pim/ai-assist` is strictly optional, grounded in verified DB fields, never auto-publishes without human review, and returns an honest HTTP `503` when `GEMINI_API_KEY` is not configured. Core catalog, search, SEO, feeds, and checkout are 100% independent of AI.

---

## 5. Requirement-to-Implementation Matrix

| Module | Implementation Files | Status |
|---|---|---|
| 1. Product PIM & Sanitized Rich Text | `server/db/sqlDatabase.ts`, `server/routes/pimRoutes.ts`, `server/routes/adminCrud.ts`, `src/shared/pimEngine.ts` | VERIFIED |
| 2. Hierarchical Categories, Inheritance & 301 Redirects | `src/shared/pimEngine.ts`, `server/routes/productCatalogCrud.ts`, `server/routes/pimRoutes.ts`, `server.ts` | VERIFIED |
| 3. Brands, Manufacturers & Brand Merge Redirects | `server/db/pimRepository.ts`, `server/routes/pimRoutes.ts`, `server/seo/ssrHtml.ts` | VERIFIED |
| 4. Controlled Tags (`noindex` Default) | `server/seo/ssrHtml.ts`, `server/db/pimRepository.ts` | VERIFIED |
| 5–6. Global Attributes, Normalization & Delete Guards | `src/shared/pimEngine.ts`, `server/db/pimRepository.ts`, `src/components/admin/AdminPimHub.tsx` | VERIFIED |
| 7. Authoritative Product Specifications | `server/routes/pimRoutes.ts`, `src/components/ProductPageView.tsx` | VERIFIED |
| 8. Variations & Same-Variant Filtering | `src/shared/pimEngine.ts`, `src/shared/catalogDiscovery.ts`, `server/seo/ssrHtml.ts` | VERIFIED |
| 9. Multi-Vendor Seller Offers & Isolation | `server/db/pimRepository.ts`, `server/routes/pimRoutes.ts`, `server/routes/api.ts`, `src/shared/commerce.ts` | VERIFIED |
| 10. Promotions Engine & Simulator Parity | `src/shared/merchandisingEngine.ts`, `server/routes/pimRoutes.ts`, `server/routes/api.ts` | VERIFIED |
| 11. Component-Backed Bundles & Virtual Stock | `src/shared/merchandisingEngine.ts`, `server/routes/pimRoutes.ts`, `server/routes/api.ts` | VERIFIED |
| 12. Manual & Dynamic Collections | `src/shared/merchandisingEngine.ts`, `server/routes/pimRoutes.ts`, `src/components/admin/AdminPimHub.tsx` | VERIFIED |
| 13. Faceted Search & Dynamic Filters | `src/shared/catalogDiscovery.ts`, `server/routes/api.ts`, `src/components/ArchivePageView.tsx` | VERIFIED |
| 14. Category-Aware Product Comparison | `src/shared/pimEngine.ts`, `server/routes/pimRoutes.ts`, `src/components/CompareContext.tsx` | VERIFIED |
| 15. Native SEO, `hreflang`, Canonicals & Redirects | `server/seo/ssrHtml.ts`, `src/shared/seoAndMarketing.ts`, `server.ts` | VERIFIED |
| 16. Schema.org `@graph` & Merchant Feeds | `server/seo/ssrHtml.ts`, `src/shared/merchantFeeds.ts`, `server/routes/pimRoutes.ts` | VERIFIED |
| 17. AI Shopping Agent APIs & Optional AI Assist | `server/routes/pimRoutes.ts` (`/agent-commerce/*`, `/admin/pim/ai-assist`) | VERIFIED |
| 18. Catalog Readiness Checker | `src/shared/pimEngine.ts`, `server/routes/pimRoutes.ts`, `src/components/admin/AdminPimHub.tsx` | VERIFIED |

---

## 6. Operational & External Configuration Notes (Honest Readiness Disclosure)

The following external credentials and merchant platform registrations are intentionally **not** hardcoded or fabricated in the repository and must be provisioned by the store operator before live external submission:

1. **Google Merchant Center, Meta Commerce Manager, and OpenAI Shopping Partner Onboarding**: Live feed URLs (`/api/v1/feeds/*`) and schema outputs are ready for ingestion, but merchant account verification, domain ownership verification, and channel approval must be completed in each external portal.
2. **Optional AI Content Assistant (`GEMINI_API_KEY`)**: Set `GEMINI_API_KEY` in the server environment to enable draft copy suggestions; when unset, the endpoint returns HTTP `503` without affecting any commerce functionality.
3. **Production Infrastructure**: Hosted PostgreSQL/Redis, SSL/TLS termination, off-site encrypted backup storage, live payment gateway credentials (bKash/Nagad/SSLCommerz), and courier credentials remain operator-configured via environment variables.
