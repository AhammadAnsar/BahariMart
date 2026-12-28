# BahariMart Performance & Scalability Report

**Measurement Date**: 2026-12-28  
**Environment**: Containerized Linux x86_64, Node.js, SQLite WAL (Migration 004), Vite 6 production bundle (`npm run build`).  
**Verification Test**: `server/security/auditFollowupRegressions.test.ts` (Test 6 — 10,000-SKU Benchmark) + `npm run build`.

---

## 1. Production Frontend Bundle Audit (`E01`)

Measured directly from `npm run build` (build duration: **1.56s**):

| Chunk / Asset | Raw Size | Gzip Size | Load Strategy | CI Budget Status |
|---|---:|---:|---|---|
| `dist/index.html` | 2.82 kB | 1.20 kB | Initial SSR HTML shell | PASS |
| `dist/assets/index-*.css` | 150.07 kB | 24.93 kB | Initial Tailwind CSS | PASS |
| `dist/assets/index-*.js` (Storefront entry) | 335.83 kB | **75.19 kB** | Initial storefront runtime | **PASS** (<= 220 kB gzip gate) |
| `dist/assets/react-vendor-*.js` | 404.35 kB | 123.00 kB | Shared React/DOM vendor chunk | PASS |
| `dist/assets/motion-vendor-*.js` | 132.83 kB | 44.03 kB | Shared animation vendor chunk | PASS |
| `dist/assets/ProductPageView-*.js` | 141.39 kB | 27.62 kB | Lazy PDP route chunk | PASS |
| `dist/assets/SellerWorkspace-*.js` | 26.94 kB | **5.08 kB** | Lazy-loaded Seller portal | PASS |
| `dist/assets/AdminWorkspace-*.js` | 1,065.48 kB | **171.07 kB** | Lazy-loaded Admin portal (never shipped to shoppers) | PASS |

### Key Bundle Takeaways
- Shoppers visiting `/` or `/product/:slug` **never download** `AdminWorkspace` or `SellerWorkspace`.
- CI (`.github/workflows/security.yml`) automatically fails any PR if the initial storefront entry chunk exceeds **220 KB gzip** (current: **75.19 KB gzip**, 66% headroom).
- Future improvement: split `AdminWorkspace` tabs (`Finance`, `Catalog`, `CMS/Studio`, `Couriers`) into route-level lazy chunks so admin staff load < 60 KB gzip per tab.

---

## 2. 10,000-SKU Catalog, Search, PDP & Cart Hydration Benchmark (`E02`, `D01`)

Measured in `server/security/auditFollowupRegressions.test.ts` (Test 6) against a freshly seeded **10,000-SKU** catalog persisted in SQLite WAL via `CommerceStore` and queried through live Express HTTP routes:

| Workload | Requests / Dataset | p50 Latency | p95 Latency | Threshold | Verdict |
|---|---|---:|---:|---:|---|
| 10,000-SKU Seed into SQLite WAL | 10,000 products + variants | 473 ms (total) | — | — | Measured |
| Deep Pagination (`GET /api/v1/catalog/products?page=250&limit=40`) | 10,000 SKUs, page 250 | **2.2 ms** | **13.7 ms** | < 1,500 ms | **PASS** |
| Keyword Search (`GET /api/v1/catalog/products?search=...`) | 10,000 SKUs | **2.1 ms** | **211.3 ms** | < 1,500 ms | **PASS** |
| PDP Slug Lookup (`GET /api/v1/catalog/products/:slug`) | 10,000 SKUs | **1.0 ms** | **4.8 ms** | < 1,000 ms | **PASS** |
| Cart Hydration (`POST /api/v1/catalog/products/by-ids`) | SKUs beyond page 1 (offset > 9,000) | **1.9 ms** | **3.6 ms** | < 1,000 ms | **PASS** |

### Cart Stability Beyond Page 1 (`D01`)
- `src/App.tsx` loads a bounded storefront catalog slice (`limit=120`) for fast initial paint while preserving any shopper cart items whose product IDs fall outside page 1 by hydrating them via `POST /api/v1/catalog/products/by-ids` on **both initial page load and background/silent catalog refreshes**.
- Previously, background refreshes could silently drop cart items residing on page 2+; this regression is permanently closed.

---

## 3. Server-Side Rendering & Telemetry Isolation (`E05`, `E09`)

- **Real Semantic SSR Body HTML (`server/seo/ssrHtml.ts`)**: Every crawlable route (`/`, `/product/:slug`, `/category/:slug`, `/vendor/:slug`, `/blog/:slug`, `/page/:slug`, and `404`) injects real `<main data-ssr="true">` HTML with `<h1>`, localized BDT price, stock availability, seller name, links, and Schema.org JSON-LD directly inside `<div id="root">`, avoiding blank-body SPA shells for search crawlers and social link unfurlers while keeping SSR latency in the single-digit millisecond range.
- **Buffered Telemetry (`E09`)**: `CommerceStore.recordTelemetryBuffered()` isolates storefront analytics events from SQLite write locks and does **not** increment the database revision counter, preventing unnecessary full-state cache invalidation during traffic spikes.

---

## 4. Honest Bottlenecks & Scaling Path (10k -> 100k+ SKUs)

| Scale Tier | Current Bottleneck | Concrete Scaling Upgrade |
|---|---|---|
| **10,000 – 25,000 SKUs (Single Node)** | In-memory linear scan during complex keyword search (`search p95 = 211.3 ms`); `writeFullState` snapshot overhead on heavy write bursts. | Add SQLite **FTS5** virtual table for keyword search; move remaining hot catalog writes to targeted SQL `UPDATE`/`INSERT` statements instead of `writeFullState`. |
| **25,000 – 100,000+ SKUs / Multi-Instance** | Single-writer SQLite WAL lock contention; in-memory `express-rate-limit` counters not shared across pods; local disk assets. | Cut over to **PostgreSQL 16** (using prepared `server/db/postgresSchema.sql` with `pg_trgm` GIN trigram search indexes + `scripts/migrate-sqlite-to-postgres.ts`), **Redis** for shared rate-limiting/cache/session revocation, and **S3/Cloudflare R2 + CDN** for media & digital assets. |
| **High-Traffic Flash Sales (BD Eid / Pohela Boishakh)** | Burst checkout concurrency on single-node SQLite. | PostgreSQL row-level `SELECT ... FOR UPDATE` on `product_variants` + Redis rate-limit + dedicated Outbox worker pods. |
