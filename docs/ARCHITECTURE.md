# BahariMart System Architecture

## 1. High-Level Topology
BahariMart is a bilingual (English + Bangla) Bangladesh-focused multi-vendor marketplace serving **physical organic pantry goods**, **printed/hybrid Bengali books**, and **instant digital deliverables** across 64 districts.

```text
+-----------------------------------------------------------------------+
|                       Browser / Search Crawlers                       |
|  React 19 SPA (Vite 8, Tailwind CSS, Lazy Admin/Seller Workspaces)    |
+-----------------------------------+-----------------------------------+
                                    | HTTPS (Helmet, CSP, CORS, Rate Limit)
                                    v
+-----------------------------------------------------------------------+
|                 Node.js 22 / Express Server (server.ts)               |
|  - Semantic SSR HTML Shell + JSON-LD + True HTTP 404 (ssrHtml.ts)     |
|  - REST API /api/v1/* (api.ts, customerRoutes.ts, courierRoutes.ts,   |
|    fraudAndCheckoutRoutes.ts, marketingAndSeoRoutes.ts, adminCrud.ts) |
|  - Domain Services:                                                   |
|      * sellerKycService.ts (KYC & encrypted payout verification)      |
|      * codRemittanceService.ts (COD collected vs bank-reconciled)     |
|      * outboxWorkerService.ts (leased async delivery + dead-letter)   |
+------------------+-----------------------------+----------------------+
                   |                             |
                   v                             v
+----------------------------------+  +---------------------------------+
|   Authoritative Relational DB    |  |   Confined Local Disk Storage   |
|   SQLite WAL (Schema Migration 4)|  |   (STORAGE_DIR via resolveSafe) |
|   -> Cutover path: PostgreSQL 16 |  |   - private-digital-assets/     |
|   (server/db/postgresSchema.sql) |  |   - media-library/              |
|                                  |  |   - courier-logos/              |
+----------------------------------+  +---------------------------------+
                   |
                   v
+-----------------------------------------------------------------------+
|  External Integrations (SSRF-Pinned safeOutboundFetch, Fail-Closed)   |
|  SSLCommerz | bKash | Nagad | SteadFast/Pathao/RedX | SMS/Email | CF  |
+-----------------------------------------------------------------------+
```

## 2. Core Architectural Invariants
1. **Single Atomic Checkout Transaction (`CommerceStore.mutateWithSqlHook`)**:
   Order creation (`POST /api/v1/orders`) executes quote validation, stock reservation, state persistence, idempotency recording, `inventory_reservations`, `stock_movements`, `coupon_redemptions`, `digital_entitlements`, `cod_remittances`, `payment_intents` (`INITIATED`), `checkout_sessions`, and `outbox_events` inside **one SQLite `BEGIN IMMEDIATE` transaction**. Any failure rolls back 100% of writes cleanly.
2. **Engine-Level Inventory Guard**:
   SQLite triggers (`trg_pv_stock_bounds_ins`, `trg_pv_stock_bounds_upd`) and matching PostgreSQL `CHECK` constraints enforce `stock >= 0`, `reserved_stock >= 0`, and `unlimited_stock = 1 OR reserved_stock <= stock` at the database engine layer.
3. **Double-Entry Poisha Accounting Ledger**:
   Every financial movement (online capture, COD courier collection, COD bank settlement reconciliation, partial/full refund reversal, and vendor payout disbursement) posts a strictly balanced journal (`sum(DEBIT) === sum(CREDIT)`) in integer poisha (`1 BDT = 100 poisha`).
4. **Independent Item-Level Digital Entitlements**:
   Digital purchases create per-item rows in `digital_entitlements` bound to immutable `asset_id`, `asset_version`, and `asset_sha256`. Partial refunds revoke ONLY the refunded sub-order's entitlement while unrefunded sibling items remain downloadable (`HTTP 200` with verified binary stream).
5. **Dual-Stage COD Settlement Lifecycle**:
   - Stage 1 (Courier `DELIVERED` webhook): `DEBIT COURIER_RECEIVABLE:<slug>` / `CREDIT PLATFORM_COMMISSION_REVENUE + SELLER_PAYABLE:<sellerId>`, recording `cod_remittances.status = 'COLLECTED'` while keeping COD dispatch `settlementStatus = 'pending'`.
   - Stage 2 (Finance bank statement reconciliation via `POST /api/v1/admin/cod-remittances/:id/reconcile`): `DEBIT CASH_BANK_SETTLEMENT` / `CREDIT COURIER_RECEIVABLE:<slug>`, transitioning to `RECONCILED` and `settlementStatus = 'cleared'`.
6. **Maker-Checker Vendor Payout Governance**:
   Vendor withdrawals and disbursements enforce Seller KYC + payout account verification (`seller_kyc_profiles`) and dual-operator separation (`settlement_approvals`: approver != disburser).

## 3. Scaling Path (Zero/Low-Cost -> Enterprise Multi-Node)
| Tier | Database | Cache & Rate Limit | Media & Digital Storage | Queue / Outbox |
|---|---|---|---|---|
| **Stage 1 (Current / Staging)** | Single-node SQLite WAL (Migration 004, verified at 10,000 SKUs) | `MemoryLruCacheProvider` + SQLite lockouts | Local persistent volume (`STORAGE_DIR`) | `outbox_events` + `/admin/outbox/process` & `/cron/process-jobs` |
| **Stage 2 (Commercial Launch)** | Managed PostgreSQL 16 (`server/db/postgresSchema.sql`) | Managed Redis (shared rate-limit + catalog cache) | S3 / Cloudflare R2 (private bucket for digital assets + CDN for public media) | Dedicated Node.js worker container polling `outbox_events` with `FOR UPDATE SKIP LOCKED` |
