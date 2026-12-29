# BahariMart Unified Consolidation Register & Migration Guide

This document records the architectural audit, module consolidation decisions, route aliases, database schema v6 migration, and operational readiness status for the unified **BahariMart** multi-vendor marketplace.

---

## 1. Permanent Architectural Rule

> **ONE FEATURE -> ONE CANONICAL MANAGER -> ONE DOMAIN SERVICE -> ONE BUSINESS RULE -> ONE DATA AUTHORITY**

Distinct business entities remain strictly relational underneath the simplified interface (seller offers remain separate from discount coupons; bundles remain separate from ordinary collections; payment, fulfillment, refund, and settlement remain separate financial states).

---

## 2. Module Classification Register (KEEP / MERGE / REFACTOR / DEPRECATE / EXTEND)

| Module / File | Classification | Canonical Role & Notes |
| --- | --- | --- |
| `src/shared/adminNavigation.ts` | **NEW (Canonical)** | Single source of truth for the 9 primary admin destinations, contextual sub-tabs, bilingual EN/BN labels, permission filtering, and route resolution across all 38 `AdminTabRoute` values. |
| `src/components/admin/AdminShell.tsx` | **REFACTOR** | Unified 9-destination permission-aware sidebar, contextual sub-tab bar, live `BrandLogo`, server-backed global search (`GET /api/v1/admin/search`), and top-right Personal Profile menu bound to `currentPrincipal` (removed hardcoded admin avatar and `"Store Admin"`). |
| `src/components/admin/AdminOverviewView.tsx` | **EXTEND** | Action-Oriented Dashboard featuring the live database-driven **Action Inbox** navigating directly to pending confirmations, ready-to-ship queues, low-stock items, seller approvals, unresolved returns, settlements, incomplete checkouts, and pending reviews/enquiries. |
| `src/components/admin/UnifiedProductEditor.tsx` | **MERGE (Canonical)** | Single canonical product create/edit manager in `AdminWorkspace.tsx` unifying `TypedProductForm` + `ProductEditModal` with progressive disclosure by product type (`physical`, `book`, `digital`), full multi-variant preservation, inline category/brand/tag creation, media picker, and embedded readiness checklist. |
| `src/components/admin/ProductEditModal.tsx` | **DEPRECATE** | Replaced in `AdminWorkspace.tsx` by `UnifiedProductEditor` to eliminate the single-variant edit limitation (`variants[0]` only). |
| `src/components/TypedProductForm.tsx` | **KEEP (Seller Portal)** | Retained for `SellerWorkspace.tsx`; Admin catalog creation now routes exclusively through `UnifiedProductEditor`. |
| `src/components/admin/AdminBusinessBrandingPanel.tsx` | **NEW (Canonical)** | Centralized Business & Branding Manager (`/wp-admin/branding`) under `Settings -> Business & Branding` propagating logos, colors, font presets, favicon, PWA icon, social share image, and invoice identity to storefront, admin shell, `/manifest.webmanifest`, and SSR `<head>`. |
| `src/components/BrandIdentity.tsx` | **NEW (Canonical)** | Reusable `BrandLogo`, `UserAvatar` (deterministic initials fallback), and `applyBrandingToDocument` propagating CSS tokens and dynamic favicon links across storefront and admin surfaces. |
| `src/components/admin/AdminPersonalProfileView.tsx` | **NEW (Canonical)** | Principal-scoped Personal Profile (`/wp-admin/profile`) for Super Admin & Staff users with avatar upload/replace/remove, profile details, current-password verified password update, active session revocation, and personal activity history. |
| `server/routes/brandingAndProfileRoutes.ts` | **NEW (Canonical)** | Authoritative backend routes for `/admin/branding`, `/admin/branding/reset`, `/admin/me/profile`, `/admin/me/avatar`, `/admin/me/password`, `/admin/me/sessions/:jti`, `/admin/search`, and `/admin/consolidation/migrate`, plus `findMediaAssetReferences`. |
| `server/routes/adminCrud.ts` | **EXTEND** | Upgraded `PUT /api/v1/admin/products/:productId` to preserve all variants, IDs, SKUs, and `reservedStock`, and block removal of variants with active stock reservations (`reservedStock > 0`). |
| `server/routes/studioAndContentRoutes.ts` | **EXTEND** | Exposes canonical normalized `branding` on `GET /api/v1/public/studio` and enforces `409 Conflict` media reference protection on `DELETE /api/v1/admin/media/:id`. |
| `server/routes/pimRoutes.ts` | **KEEP** | Canonical PIM attributes, bundles, collections, readiness, and merchandising service. |
| `server/routes/commerceRoutes.ts` | **KEEP** | Atomic SQLite `BEGIN IMMEDIATE` checkout transaction, integer poisha ledger, COD remittance, and scoped digital entitlement guards (`AGENTS.md` invariants preserved). |
| `server/seo/ssrHtml.ts` & `server.ts` | **EXTEND** | Dynamic `GET /manifest.webmanifest` and SSR `<link rel="icon">`, `<link rel="manifest">`, `og:image`, and Organization JSON-LD logo sourced from canonical `branding`. |
| `src/components/admin/AdminSettingsView.tsx` | **EXTEND** | Added idempotent Legacy-to-Canonical Consolidation Migration card (`Preview Dry Run` and `Run Idempotent Consolidation`) under Backup & Migration. |

---

## 3. Unified 9-Destination Admin Navigation & Legacy Route Aliases

All legacy `/wp-admin/*` URLs continue to resolve safely without breaking bookmarks or deep links:

| Primary Destination | Canonical Route | Contextual Sub-Views | Legacy Aliases Preserved |
| --- | --- | --- | --- |
| **1. Dashboard** | `/wp-admin` | Overview & Action Inbox (`dashboard`), Analytics & Reports (`analytics`) | `/wp-admin/overview` |
| **2. Orders** | `/wp-admin/operations` | All Orders, Incomplete Checkouts & Returns (`operations`), Shipments (`couriers`), Invoices (`invoices`), Fraud Shield (`fraud-check`) | `/wp-admin/returns`, `/wp-admin/incomplete-checkouts` |
| **3. Catalog** | `/wp-admin/products` | Products (`products`), Add Product (`product-new`), Categories (`categories`), Brands (`brands`), Tags (`tags`), Attributes (`attributes`), Size Guides (`size-guides`), Bundles & Collections (`pim-hub`), Bulk Import (`migration`) | `/wp-admin/catalog` |
| **4. Customers** | `/wp-admin/customers` | Directory (`customers`), Reviews (`reviews`), Wishlists (`wishlists`), Comments (`comments`), Support Forms (`forms`) | — |
| **5. Sellers** | `/wp-admin/vendors` | Onboarding, Verification, Stores & Performance (`vendors`) | `/wp-admin/sellers` |
| **6. Finance** | `/wp-admin/finance` | Payments, Commission, Ledger, COD Remittance & Payouts (`finance`), Shipping Zones (`shipping`) | — |
| **7. Marketing** | `/wp-admin/marketing` | Campaigns & Newsletter (`marketing`), Offers & Coupons (`offers`), Events (`events`) | — |
| **8. Website** | `/wp-admin/studio` | Storefront Studio (`studio`), Pages (`pages`), Posts (`posts`), Media Library (`media`), SEO & AI (`seo-ai`), Topics (`topics`), Showcase (`projects`) | `/wp-admin/website` |
| **9. Settings** | `/wp-admin/branding` | Business & Branding (`branding`), General & Backup (`settings`), Users & Permissions (`access`), Integrations (`integrations`), System & Cron (`cron`) | `/wp-admin/profile`, `/wp-admin/me`, `/wp-admin/account` (via top-right Profile Menu) |

---

## 4. Database Schema Migration v6 & Rollback Strategy

- **Migration ID**: `version = 6`, name `v6_personal_profiles_and_branding_media`.
- **SQLite (`server/db/sqlDatabase.ts`)**:
  - Creates `admin_profiles` (`actor_id TEXT PRIMARY KEY`, `actor_role TEXT`, `display_name`, `email`, `phone`, `avatar_url`, `avatar_media_id`, `locale`, `updated_at`) and index `idx_admin_profiles_media`.
  - Parameterized session queries (`listSessionsForActor`, `revokeSessionForActor`, `revokeOtherSessionsForActor`) scope all session reads/revocations strictly to the authenticated principal.
- **PostgreSQL Mirror (`server/db/postgresSchema.sql` & `scripts/migrate-sqlite-to-postgres.ts`)**:
  - Mirrors `admin_profiles` table, `idx_pg_admin_profiles_media`, and adds `'admin_profiles'` to `CORE_TABLES`.
- **Canonical Branding Storage**:
  - Stored inside `systemSettings.branding` (normalized through `normalizeBrandingSettings`), ensuring full portability with JSON backup/restore and zero schema fragmentation.
- **Safe Rollback**:
  - Migration v6 is strictly additive (`CREATE TABLE IF NOT EXISTS admin_profiles`). Rolling back application code leaves existing commerce/order/ledger tables completely untouched; if a schema downgrade is needed, restore the pre-migration encrypted backup produced by `scripts/backup-db.sh`.

---

## 5. External Production Readiness Checklist

Before claiming production readiness, verify the following external infrastructure and legal prerequisites outside the codebase:

- [ ] External live payment merchant credentials (SSLCommerz, bKash, Nagad) and courier API keys (Steadfast, Pathao, RedX) configured via environment secrets.
- [ ] Hosted PostgreSQL & Redis infrastructure provisioned and verified with `scripts/migrate-sqlite-to-postgres.ts`.
- [ ] Off-site encrypted backups scheduled and tested with `scripts/backup-db.sh` and `scripts/restore-db.sh`.
- [ ] `ENFORCE_ADMIN_MFA=true`, `ENFORCE_SELLER_KYC=true`, and `ENFORCE_SETTLEMENT_MAKER_CHECKER=true` enabled in production environment with verified SMS/email webhook delivery.
- [ ] Bangladesh legal, VAT/tax compliance, and privacy terms sign-off completed.
