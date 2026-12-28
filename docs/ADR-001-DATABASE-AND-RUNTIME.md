# ADR-001: Database Authority, Concurrency, and Runtime Architecture

- **Date**: 2026-12-27
- **Status**: Accepted (Single Schema Authority + Zero-Cost-First Production Hardening)

## Context

The audited baseline contained two conflicting database artifacts:
1. An unused `prisma/schema.prisma` declaring MySQL/MariaDB models without `prisma` or `@prisma/client` installed.
2. The actual runtime engine in `server/db/sqlDatabase.ts` using Node 22 built-in `node:sqlite` (`WAL` mode + foreign keys) wrapped by `server/db/store.ts`.

Additionally, `CommerceStore.mutate()` previously cloned a potentially stale in-memory snapshot and rewrote all tables, causing lost updates when two instances accessed the same SQLite database file, and periodic telemetry flushes rewrote the full database snapshot.

## Decision

1. **Single Authoritative Schema**: `server/db/sqlDatabase.ts` (versioned SQL migrations `001`–`003`) is the **single runtime schema authority**. The unused `prisma/schema.prisma` is retired to eliminate dual-schema drift (finding A04).
2. **Row-Level Concurrency & Normalized Relational Tables**:
   - All writes go through SQLite `BEGIN IMMEDIATE` transactions with a monotonic `store_meta.revision` counter. Before applying any domain mutation, `CommerceStore.mutate()` checks whether another process advanced `store_meta.revision` and reloads fresh state inside the `BEGIN IMMEDIATE` write lock — eliminating lost updates across concurrent processes (finding A03).
   - Migration `003` normalizes critical commerce & financial invariants into dedicated SQL tables with foreign keys, `UNIQUE`, and `CHECK` constraints:
     - `order_items` (FK to `orders` and `product_variants`)
     - `inventory_reservations` (TTL-backed stock holds with `reserved_stock <= stock` enforcement)
     - `ledger_entries` (append-only balanced double-entry journal in integer `amount_poisha`)
     - `idempotency_records` (scoped by buyer identity + SHA-256 request hash)
     - `order_sequences` (atomic monotonic order numbering)
     - `digital_assets` (private file path, SHA-256 checksum, MIME, version)
     - `processed_webhooks` (atomic inbox committed in the same transaction as domain state)
     - `telemetry_events` & `redirect_hit_deltas` (lightweight row-level writes — never full-snapshot flushes)
3. **Production Scaling Gate (PostgreSQL Path)**:
   - Single-node SQLite WAL with row-level transactions is valid and low-cost for initial single-instance VPS deployments up to moderate concurrency.
   - Multi-instance horizontal scaling (Cloud Run >1 instance or multi-node VPS) **MUST** migrate to a managed PostgreSQL database (`DATABASE_URL`) using the documented cutover & reconciliation runbook in `docs/OPERATIONS_AND_DEPLOYMENT_RUNBOOK.md`.
   - Production startup **fails fast** if `STORAGE_DIR` is unwritable (no silent `os.tmpdir()` fallback) or if `SESSION_SECRET` / `DATA_ENCRYPTION_KEY` are missing.
