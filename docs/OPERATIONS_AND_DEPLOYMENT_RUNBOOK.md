# BahariMart Operations, Deployment, Recovery & Governance Runbook

**Document ID:** `OPS-RUNBOOK-001`  
**Companion ADR:** `/docs/ADR-001-DATABASE-AND-RUNTIME.md`  
**Remediation Register:** `/docs/BAHARIMART_REMEDIATION_REGISTER.md`

---

## 1. Pre-Launch Hard Gate (GO / NO-GO Checklist)

Live commercial launch in Bangladesh is **PROHIBITED (NO-GO)** until every external owner prerequisite below is verified and signed off in staging:

| Gate | Owner | Verification Artifact Required |
|---|---|---|
| Production PostgreSQL 16 + Managed Redis provisioned | Infrastructure / DevOps | Staging connection verified, PITR enabled, migration dry-run complete |
| Production Secrets in KMS / Secret Manager | Security / DevOps | `SESSION_SECRET` (>=32 chars), `DATA_ENCRYPTION_KEY` (>=32 chars), `BACKUP_ENCRYPTION_KEY`, `CRON_SECRET`, `ADMIN_BOOTSTRAP_PASSWORD` |
| Live Payment Gateways (SSLCommerz / bKash / Nagad) | Finance & Engineering | Live merchant credentials, verified IPN/callback TLS URLs, `sandboxMode: false`, 1 BDT live penny-test + refund reconciled |
| Live Courier APIs (Steadfast / Pathao) | Logistics & Engineering | Live API keys, webhook HMAC/shared secret configured, sandbox disabled, test consignment & webhook signature verified |
| Transactional SMS & Email Providers | Engineering & Ops | `SMS_WEBHOOK_URL` / `EMAIL_WEBHOOK_URL` live delivery verified (OTP, order confirmations, password reset) |
| Digital Asset Binaries Uploaded | Catalog Ops | Every active digital/e-book SKU has a verified SHA-256 binary uploaded via `POST /api/v1/admin/products/:id/digital-asset` |
| GitHub Repository Governance | Engineering Lead | Branch protection on `main`, required CI status checks (`security.yml`), signed commits, Dependabot alerts enabled |
| Bangladesh Legal & Tax Counsel Sign-Off | Legal / Finance | Trade License, TIN/BIN/VAT rate schedule (`taxRules`), DBID registration, Digital Commerce Operation Guidelines 2021 return/refund SLA, privacy & data-retention notice |

---

## 2. Runtime Environment & Startup Invariants

BahariMart fails closed on startup in `NODE_ENV=production` if any critical invariant is violated:

1. **Driver Validation (`A07`)**: Unsupported `DB_DRIVER`, `CACHE_DRIVER`, `SEARCH_DRIVER`, `QUEUE_DRIVER`, `PAYMENT_DRIVER`, or `LOGISTICS_DRIVER` values abort startup immediately.
2. **Storage Directory (`A08`)**: `STORAGE_DIR` must resolve to an existing or creatable writable directory; silent `/tmp` fallback is disabled in production.
3. **Cryptographic Secrets (`C09`)**: `SESSION_SECRET` (>=32 chars) and `DATA_ENCRYPTION_KEY` (>=32 chars) MUST be explicitly injected via environment/secret manager. Ephemeral file generation is disabled unless `ALLOW_EPHEMERAL_RUNTIME_SECRETS=true` is explicitly set in non-commercial preview environments.
4. **Clean Production Bootstrap (`D03`)**: In `NODE_ENV=production`, initializing an empty database creates only the minimal official storefront/RBAC scaffold (no demo sellers, demo products, demo customers, or hardcoded `BAHARI100`/`DHAKA50` promos).
5. **Health & Readiness Probes (`F03`)**:
   - Liveness: `GET /api/v1/health` -> HTTP `200 { "status": "ok" }`
   - Readiness: `GET /api/v1/ready` -> verifies SQL `SELECT 1` + writable storage directory (`200` ready / `503` degraded).
   - Operational Metrics: `GET /api/v1/admin/metrics` (requires `system.manage` RBAC permission).

---

## 3. Encrypted Backup, Restore & Rollback SOP (`F01`, `F02`)

### 3.1 Taking an Online Atomic Encrypted Backup
Backups use SQLite `VACUUM INTO` (online, lock-safe, WAL-consistent) combined with media archive packaging, SHA-256 `manifest.json`, and mandatory AES-256-GCM AEAD encryption in production:

```bash
export BACKUP_ENCRYPTION_KEY="<32+ char key from KMS>"
export NODE_ENV=production
./scripts/backup-db.sh ./storage/baharimart.sqlite ./backups ./storage/uploads
```

Output artifacts in `./backups/`:
- `baharimart-backup-<UTC_TIMESTAMP>.tar.gz.enc` (AEAD encrypted bundle containing DB snapshot, uploads archive, and `manifest.json`)
- `baharimart-backup-<UTC_TIMESTAMP>.sha256`

Upload encrypted archives immediately to off-host object storage (e.g., S3/GCS with Object Lock / WORM retention >= 35 days).

### 3.2 Mandatory Non-Destructive Restore Drill (`--dry-run`)
Run weekly in CI or staging to validate archive integrity, decryption key, SHA-256 checksums, and SQLite `PRAGMA integrity_check`:

```bash
export BACKUP_ENCRYPTION_KEY="<32+ char key from KMS>"
./scripts/restore-db.sh --dry-run ./backups/baharimart-backup-<TIMESTAMP>.tar.gz.enc ./storage/baharimart.sqlite
```

### 3.3 Production Disaster Recovery Restore
1. Put ingress/load balancer into maintenance mode (`503`) and stop all app replicas.
2. Run full restore (automatically preserves existing DB as `.pre-restore-<ts>`):
   ```bash
   ./scripts/restore-db.sh ./backups/baharimart-backup-<TIMESTAMP>.tar.gz.enc ./storage/baharimart.sqlite ./storage/uploads
   ```
3. Verify schema version and integrity:
   ```bash
   node -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync('./storage/baharimart.sqlite'); console.log(db.prepare('PRAGMA integrity_check').all(), db.prepare('SELECT * FROM schema_migrations').all());"
   ```
4. Start application, verify `GET /api/v1/ready` returns HTTP `200`, and verify recent orders and ledger balance.

### 3.4 Release Rollback Procedure
1. Before every deployment, capture a tagged pre-deploy backup (`./scripts/backup-db.sh`).
2. All SQL migrations in `/server/db/sqlDatabase.ts` are strictly additive (append-only tables/columns) so an application container rollback to the previous image tag works cleanly without destructive schema drops.
3. If data corruption occurred after release, follow Section 3.3 using the pre-deploy backup archive.

---

## 4. Database Evolution & PostgreSQL Migration Plan (`A03`, `A04`)

Per `ADR-001-DATABASE-AND-RUNTIME.md`:
- **Current Single-Node / Moderate-Scale Deployment**: Native Node `node:sqlite` in WAL mode with `BEGIN IMMEDIATE` serialization, `store_meta.revision` cross-instance reload protection, and normalized SQL tables (`orders`, `sub_orders`, `order_items`, `inventory_reservations`, `idempotency_records`, `ledger_entries`, `digital_assets`, `payment_intents`, `order_sequences`, `audit_logs`, `telemetry_events`, `redirect_hit_deltas`).
- **Multi-Replica Commercial Scale Target**: Managed PostgreSQL 16 + Redis (cache/rate-limiter/session-revocation). All SQL tables in Migration `003` map 1:1 to PostgreSQL DDL (`BIGINT` poisha ledger, `SERIAL`/`IDENTITY` order sequences, `UNIQUE (gateway, environment, verified_trx_id)` on `payment_intents`, `SELECT ... FOR UPDATE` on inventory variants).

---

## 5. Staging Verification & Soak Test Protocol (`F04`, `F05`)

Before promoting any release candidate to production:
1. Run full automated suite: `npm ci && npm run lint && npm test && npm run build`.
2. Verify bundle budget: main storefront entry JS chunk `< 220 KB` gzip (CI gate enforced in `.github/workflows/security.yml`).
3. Run dependency security gate: `npm audit --audit-level=high` (0 high/critical).
4. Execute encrypted backup + `--dry-run` restore rehearsal on staging DB.
5. Run 15-minute concurrent checkout soak test against staging (50 concurrent buyers, mixed physical + digital + multi-vendor carts, verifying zero oversells, zero duplicate order numbers, zero unhandled rejections, and balanced SQL `ledger_entries`).
6. Confirm zero `sandboxMode: true` gateways or couriers in production admin settings.

---

## 6. Bangladesh Legal, Tax & Compliance Checklist (`F08` — External Legal Sign-Off Required)

Engineering provides the configurable VAT/tax rule engine (`taxRules`), invoice generator, order audit trails, privacy export/erasure endpoints (retaining legally mandated accounting records with explicit user disclosure), and 7-day return holdback windows. Before commercial launch, **Bangladesh legal & tax counsel** must review and approve:
- **DBID (Digital Business Identification)** & Trade License display in storefront footer/policies.
- **NBR VAT / Mushak-6.3** compliance on marketplace commission vs seller-supplied goods (`taxRules` configuration).
- **Digital Commerce Operation Guidelines 2021** (delivery timelines: 5 days intra-city / 10 days inter-city, escrow/settlement timing, refund SLA within 7–10 working days).
- **Consumer Data Privacy & Retention Notice** (Bangla & English privacy policy page published in CMS).
