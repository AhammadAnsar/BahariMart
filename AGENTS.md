# BahariMart Engineering Guardrails (`AGENTS.md`)

This file defines mandatory architectural, security, financial, and verification rules for any human engineer or coding agent modifying **BahariMart**.

---

## 1. Non-Negotiable Architecture & Data Invariants

1. **Single Atomic Transaction for Checkout (`REG-A`, `A06`)**:
   - `POST /api/v1/orders` MUST execute state mutation, inventory reservation, `saveIdempotencyRecord`, `createInventoryReservation`, `recordStockMovement`, `recordCouponRedemption`, `createDigitalEntitlement`, `createCodRemittance`, `createPaymentIntent`, and `enqueueOutboxEvent` inside **one** `CommerceStore.mutateWithSqlHook(fn, afterWriteInTx)` `BEGIN IMMEDIATE` transaction.
   - Never run checkout side-effect writes outside the SQLite transaction boundary.
2. **Integer Poisha & Balanced Double-Entry Ledger (`B02`, `B03`)**:
   - All monetary ledger amounts MUST use integer poisha (`bdtToPoisha`, `allocateProRataInteger` in `src/shared/money.ts`). Never use floating-point addition/subtraction for accounting entries.
   - Every journal written via `appendBalancedLedgerJournal` MUST satisfy `sum(DEBIT) === sum(CREDIT)`.
3. **Database Stock Invariant (`A03`, `D10`)**:
   - SQLite triggers `trg_pv_stock_bounds_ins` / `trg_pv_stock_bounds_upd` enforce `stock >= 0`, `reserved_stock >= 0`, and `reserved_stock <= stock`. Never disable or bypass these triggers.
4. **Scoped Digital Entitlements (`REG-B`, `B07`, `D13`)**:
   - Digital downloads MUST check item-level `digital_entitlements` (`ACTIVE` vs `REVOKED`) and allow `order.paymentStatus` in `{'PAID', 'PARTIAL_PAID'}` so partial sub-order refunds never break unrefunded sibling digital downloads.
   - Download endpoints MUST accept ONLY `DIGITAL_DOWNLOAD` capability tokens (never `ORDER_TRACK` tokens).
5. **Dual-Stage COD Remittance & Seller Payout Gates (`B04`, `B06`, `C06`)**:
   - Courier `DELIVERED` webhooks mark COD as `COLLECTED` (`dispatch.settlementStatus = 'pending'`), NEVER `'cleared'`. Only explicit finance reconciliation (`POST /api/v1/admin/cod-remittances/:id/reconcile`) marks COD `RECONCILED` and clears settlement.
   - Seller withdrawals, approvals, and disbursements MUST enforce `assertSellerEligibleForPayout` (Seller KYC + payout account `VERIFIED` when `ENFORCE_SELLER_KYC=true`) and dual-operator Maker-Checker separation (`approver !== disburser` when `ENFORCE_SETTLEMENT_MAKER_CHECKER=true`).

---

## 2. Mandatory Security Guardrails

1. **No Frontend-Only Validation**: Every auth, RBAC, KYC, fraud, coupon, price, inventory, and return rule MUST be enforced server-side.
2. **Peppered OTP & Honest Failure (`C01`, `C02`)**:
   - Always hash OTP challenges with `hashOtpChallengeCode` (HMAC-SHA256 using server pepper).
   - Never fabricate success when SMS/email webhooks fail — return HTTP `503` (SMS) or `502` (email) and record honest failure status.
3. **Admin MFA & Durable Sessions (`C02`, `C05`)**:
   - Every admin/staff login creates a `user_sessions` record (`jti`); `/auth/logout` revokes it in SQLite.
   - When `ENFORCE_ADMIN_MFA=true`, Super Admin and sensitive finance/access/system/integrations/marketplace mutations MUST reject non-MFA sessions with HTTP `403 MFA_REQUIRED`.
4. **SSRF-Safe Outbound Requests (`C08`)**:
   - All server-initiated webhooks (SMS, email, courier, custom webhooks) MUST use `safeOutboundFetch` (`server/security/ssrf.ts`), which enforces HTTPS, pins resolved public IPs at socket connect time, blocks redirects, and aborts streamed responses over `maxResponseBytes`.
5. **Production Demo-Seed Prohibition (`D03`)**:
   - Never allow `SEED_DEMO_DATA=true` or WXR demo seeding in `NODE_ENV=production`.
6. **Zero Hardcoded Secrets or Mock Commercial Data**:
   - Never commit `.env`, `.sqlite`, `.pem`, `.key`, `.bmk2`, or real merchant credentials.
   - Never display hardcoded analytics, fake revenue numbers, or simulated payment/courier success in production.

---

## 3. Backup, Restore & Schema Migrations

1. **Versioned Migrations (`A09`)**: Any schema change must increment `schema_migrations` sequentially in `server/db/sqlDatabase.ts` AND be mirrored in `server/db/postgresSchema.sql` and `scripts/migrate-sqlite-to-postgres.ts`.
2. **Backup Completeness (`REG-C`, `F01`, `F02`)**: Any new managed asset subdirectory added under `STORAGE_DIR` is auto-discovered by `scripts/backup-db.sh`; if DB tables store file paths into it, add reconciliation checks to `scripts/restore-db.sh`.

---

## 4. Storefront, SEO & Bilingual Standards

1. **Bilingual EN/BN Consistency (`E04`)**: User-facing storefront labels, validation messages, and invoice formats must remain clean and consistent in English and Bangla.
2. **Real SSR Body HTML (`E05`)**: Maintain semantic `<main data-ssr="true">` HTML + Schema.org JSON-LD in `server/seo/ssrHtml.ts` for all crawlable routes and return true HTTP `404` for unknown routes or unpublished products.
3. **Cart Stability Beyond Page 1 (`D01`)**: Keep `POST /api/v1/catalog/products/by-ids` hydration active on both initial load and silent catalog refreshes in `src/App.tsx`.
4. **Bundle Discipline (`E01`)**: Keep `AdminWorkspace` and `SellerWorkspace` lazy-loaded; initial storefront entry JS must stay well below the CI `220 kB` gzip gate.

---

## 5. Mandatory Verification Before Any PR or Release

Run and verify **every** check below after making code changes (never weaken assertions or skip failing tests):

```bash
npm run lint
npm run build
npm test
npm audit --audit-level=high
```

When touching database schemas, backup scripts, or migrations, also run:
- Encrypted backup/restore drill (`scripts/backup-db.sh` -> `scripts/restore-db.sh --dry-run` and full restore into isolated temp directory).
- PostgreSQL preflight check (`npx tsx scripts/migrate-sqlite-to-postgres.ts --sqlite <db> --dry-run`).

Never claim `READY FOR PRODUCTION` unless external merchant credentials, hosted PostgreSQL/Redis infrastructure, off-site backups, branch protection, and Bangladesh legal/tax counsel sign-off are verified.

---

## 6. Unified Consolidation & Single-Authority Guardrails

1. **One Feature -> One Canonical Manager**: Never reintroduce duplicate product editors, duplicate navigation trees, or conflicting settings authorities. Admin product create/edit MUST route through `UnifiedProductEditor.tsx` and `PUT /api/v1/admin/products/:productId` MUST preserve all variant IDs, SKUs, and `reservedStock` (blocking deletion of variants with `reservedStock > 0`).
2. **Nine-Destination Navigation & Legacy Aliases**: Admin navigation MUST remain organized under the 9 canonical destinations in `src/shared/adminNavigation.ts` with permission-aware filtering and safe route aliases for legacy `/wp-admin/*` URLs.
3. **Centralized Business Branding Authority**: Store logos, favicon, PWA icon, palette, font preset, and legal/invoice identity MUST be edited through `Settings -> Business & Branding` (`/api/v1/admin/branding`) and propagated via `BrandLogo`, `applyBrandingToDocument`, `/api/v1/public/studio`, `/manifest.webmanifest`, and `server/seo/ssrHtml.ts`. SVG brand/avatar uploads remain blocked.
4. **Principal-Scoped Personal Profiles & Sessions**: Admin/staff profile, avatar, password, and session revocation endpoints (`/api/v1/admin/me/*`) MUST bind strictly to the authenticated principal (`actorId` + `actorRole`), enforce current-password reauthentication on password changes, strip role/permission self-escalation fields, and prevent cross-actor session revocation.
5. **Central Media Reference Protection**: `DELETE /api/v1/admin/media/:id` MUST inspect live references across products, categories, brands, branding slots, and `admin_profiles` avatars via `findMediaAssetReferences`, returning HTTP `409 Conflict` with reference details when the asset is in use.

