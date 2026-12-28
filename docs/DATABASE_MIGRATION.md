# BahariMart Database Architecture & PostgreSQL 16 Migration Guide

## 1. Current Relational Schema (SQLite WAL — Migration 004)
BahariMart runs on SQLite WAL (`PRAGMA journal_mode = WAL`, `PRAGMA synchronous = NORMAL`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`) with versioned migrations tracked in `schema_migrations`:

- **Migration 001**: Core commerce tables (`sellers`, `products`, `product_variants`, `customers`, `orders`, `sub_orders`, `settlements`, `returns`, `transactions`, `roles`, `staff_users`, `audit_logs`, `app_collections`, `meta`).
- **Migration 002**: Security & payment integrity (`account_security`, `otp_challenges`, `revoked_tokens`, `auth_lockouts`, `idempotency_records`, `payment_intents`, `webhook_events`, `inventory_reservations`, `ledger_entries`).
- **Migration 003**: Order line items & binary digital assets (`order_items`, `digital_assets`).
- **Migration 004 (`004_enterprise_normalization_entitlements_kyc_cod_outbox`)**:
  - `digital_entitlements` (per-item unlock/revocation bound to immutable `asset_id`, `asset_version`, `asset_sha256`)
  - `checkout_sessions` (anti-overwrite session tokens & cart recovery TTL)
  - `coupon_redemptions` (per-order atomic promo redemption audit)
  - `cod_remittances` (independent `DUE -> COLLECTED -> REMITTED -> RECONCILED` courier cash lifecycle)
  - `seller_kyc_profiles` (encrypted bank/MFS payout details + KYC & payout review metadata)
  - `seller_members` (multi-staff vendor RBAC groundwork)
  - `warehouses` & `stock_movements` (append-only inventory audit ledger)
  - `outbox_events` (leased async delivery with exponential backoff & `DEAD_LETTER`)
  - `user_sessions` (durable JTI session tracking & MFA state)
  - `settlement_approvals` (maker-checker dual-operator approval & disbursement audit)
  - Triggers `trg_pv_stock_bounds_ins` & `trg_pv_stock_bounds_upd` enforcing `stock >= 0`, `reserved_stock >= 0`, and `unlimited_stock = 1 OR reserved_stock <= stock`.

### FK-Safe Persistence
`SqlCommerceDatabase.writeFullState` uses diff-upserts for `sellers` and `sub_orders` (updating existing rows and deleting only truly removed IDs) rather than destructive full-table wipes, preserving all Migration 004 foreign-key child records intact under `PRAGMA foreign_keys = ON`.

---

## 2. Authoritative PostgreSQL 16 Schema & Cutover Procedure
The target PostgreSQL 16 DDL is maintained in **`server/db/postgresSchema.sql`**, featuring:
- Native `BIGINT` poisha monetary columns with `CHECK` constraints (`stock >= 0`, `reserved_stock >= 0`, `unlimited_stock OR reserved_stock <= stock`).
- Strict `FOREIGN KEY` relationships across all 26 relational tables.
- Full-text & trigram search indexing (`pg_trgm` GIN indexes for bilingual EN/BN SKU search at 50k+ SKUs).
- `FOR UPDATE SKIP LOCKED` readiness on `outbox_events` for multi-worker concurrency.

### Step-by-Step Migration Verification & Cutover
1. **Preflight Integrity & Checksum Dry-Run (No PG instance required)**:
   ```bash
   npx tsx scripts/migrate-sqlite-to-postgres.ts --sqlite ./storage/baharimart.sqlite --dry-run
   ```
   Verifies:
   - SQLite `PRAGMA integrity_check === 'ok'`
   - `PRAGMA foreign_key_check` = **0 violations**
   - Double-entry `ledger_entries` balance (`unbalancedJournals === 0`)
   - Stock invariant (`stockInvariantViolations === 0`)
   - Schema version `>= 4`
   - Deterministic per-table row counts & SHA-256 checksums + `overallDigest`.

2. **Freeze Writes & Capture Encrypted Pre-Cutover Backup**:
   ```bash
   BACKUP_PASSPHRASE="$BACKUP_ENCRYPTION_KEY" bash scripts/backup-db.sh ./backups
   ```

3. **Apply PostgreSQL 16 DDL & Execute Verified Cutover**:
   ```bash
   export DATABASE_URL="postgresql://user:pass@host:5432/baharimart?sslmode=require"
   npx tsx scripts/migrate-sqlite-to-postgres.ts --sqlite ./storage/baharimart.sqlite --postgres "$DATABASE_URL" --apply
   ```
   *(Requires `pg` driver package installed when running live `--apply` against a provisioned PostgreSQL 16 instance.)*

4. **Post-Cutover Parity & Rollback**:
   - Compare row counts and per-table SHA-256 digests between SQLite source and PostgreSQL target.
   - Verify balanced ledger sums (`SUM(CASE WHEN direction='DEBIT' THEN amount_poisha ELSE -amount_poisha END) = 0`).
   - **Rollback**: Because the source SQLite database is never mutated by the migration tool, rollback before switching traffic is immediate by restoring the encrypted SQLite backup or keeping `DB_DRIVER=sqlite`.

---

## 3. Verified Dry-Run Evidence (2026-12-28)
```json
{
  "mode": "DRY_RUN",
  "schemaVersion": 4,
  "integrityOk": true,
  "foreignKeyViolations": 0,
  "unbalancedJournals": 0,
  "stockInvariantViolations": 0
}
```
`Dry-run SQLite -> PostgreSQL preflight verification PASSED.`
