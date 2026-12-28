# BahariMart Deployment & Operations Guide

## 1. Deployment Architecture Overview

BahariMart is a full-stack TypeScript/React + Express application that serves:
1. Pre-built static frontend assets (`dist/`) with semantic server-side rendered (SSR) HTML bodies and Schema.org JSON-LD (`server/seo/ssrHtml.ts`).
2. Versioned REST APIs (`/api/v1/*`) handling multi-vendor commerce, inventory reservations, double-entry poisha ledger accounting, KYC, COD remittance reconciliation, courier webhooks, digital downloads, and outbox processing.
3. Persistent relational storage (`STORAGE_DIR/baharimart.sqlite` in WAL mode for single-node staging/low-cost deployments, with a documented migration path to managed PostgreSQL 16 + Redis + S3/R2 in `docs/DATABASE_MIGRATION.md`).

> **Current Release Posture**: **`READY FOR STAGING ONLY`**. Do not route live commercial Bangladesh payments or real customer money until all external owner prerequisites in `docs/PRODUCTION_READINESS.md` are completed.

---

## 2. Runtime Requirements

- **Node.js**: `20.x` or `22.x` LTS
- **Process Port**: `PORT=3000` (bound to `0.0.0.0`, configurable via `PORT`)
- **Persistent Disk Volume**: Mandatory mount for `STORAGE_DIR` (e.g., `/var/lib/baharimart/storage`) containing:
  - `baharimart.sqlite` (+ `-wal`, `-shm`)
  - `private-digital-assets/` (0600 binary deliverables)
  - `media-library/` (uploaded product & storefront images)
  - `courier-logos/` (validated courier branding images)
- **Reverse Proxy / TLS**: Terminate HTTPS at Nginx, Caddy, Cloudflare, or Cloud Run LB. Set `TRUST_PROXY_HOPS=1` (or exact proxy hop count) so rate limiters and audit logs record true client IPs rather than proxy IPs.

### Important Single-Node vs. Multi-Instance Rule
While running on SQLite WAL (`DB_DRIVER=sqlite`), deploy **strictly 1 active container instance** attached to a dedicated local SSD/NVMe or persistent block volume (never NFS/SMB). Scaling beyond 1 replica requires cutting over to managed PostgreSQL 16 + Redis + S3/R2 object storage (`docs/DATABASE_MIGRATION.md`).

---

## 3. Mandatory Environment Configuration

Copy `.env.example` to your secret manager (GCP Secret Manager, AWS Secrets Manager, Vault, or protected `.env` with `chmod 600`). In `NODE_ENV=production`, the server **fails fast at startup** if critical security variables are missing or weak.

| Variable | Required in Prod | Purpose |
|---|---|---|
| `NODE_ENV` | `production` | Enables strict security gates, blocks `SEED_DEMO_DATA`, enforces HTTPS/cookie flags |
| `PORT` | `3000` | HTTP listen port |
| `APP_URL` / `PUBLIC_SITE_URL` | Yes | Authoritative canonical URL for SSR, sitemaps, OAuth/payment callbacks (never trusted from `Host` header) |
| `STORAGE_DIR` | Yes | Persistent volume directory for SQLite DB + managed asset folders |
| `SESSION_SECRET` | Yes (>=32 chars) | HMAC signing key for sessions, capability tokens, and OTP challenge pepper |
| `DATA_ENCRYPTION_KEY` | Yes (>=32 chars) | AES-256-GCM key encrypting courier/webhook secrets, MFA secrets, and Seller KYC payout accounts |
| `BACKUP_ENCRYPTION_KEY` | Yes (>=24 chars) | Scrypt + AES-256-GCM AEAD passphrase for `scripts/backup-db.sh` and `scripts/restore-db.sh` |
| `CRON_SECRET` | Yes (>=32 chars) | Bearer secret authorizing scheduled maintenance calls to `/api/v1/cron/process-jobs` |
| `SEED_DEMO_DATA` | Must be `false` / unset | Hard-blocked in `NODE_ENV=production` (`D03`); throws fatal startup error if `true` |
| `REQUIRE_REGISTRATION_OTP` | `true` (default in prod) | Requires verified 6-digit phone OTP before registering new customer accounts (`C01`) |
| `ENFORCE_ADMIN_MFA` | `true` | Requires TOTP MFA verification for Super Admin & sensitive finance/access/system mutations (`C05`) |
| `ENFORCE_SELLER_KYC` | `true` | Blocks seller withdrawal/approval/disbursement unless KYC + payout account are `VERIFIED` (`C06`) |
| `ENFORCE_SETTLEMENT_MAKER_CHECKER` | `true` | Enforces dual-operator approval -> disbursement separation on seller payouts (`B04`) |
| `REQUIRE_TURNSTILE` | `true` (with keys) | Fails closed on Cloudflare Turnstile bot challenges (`C07`) |
| `SMS_OTP_WEBHOOK_URL` & `SMS_OTP_API_KEY` | Yes for live OTP | Outbound HTTPS webhook for Bangladesh SMS OTP delivery (SSL Wireless / BulkSMSBD / Twilio) |
| `EMAIL_WEBHOOK_URL` & `EMAIL_WEBHOOK_TOKEN` | Yes for live email | Outbound HTTPS webhook for transactional/newsletter email (SES / Resend / Postmark) |
| `TRUST_PROXY_HOPS` | `1` (behind LB) | Express `trust proxy` hop count for accurate IP rate limiting |

---

## 4. Build & Container Deployment

### Local / VPS Build
```bash
npm ci
npm run lint
npm run build
npm test
NODE_ENV=production npm start
```
Note: `package.json` defines `"start": "tsx server.ts"` (or `"node server.ts"` via Node 22+ TypeScript strip-types / compiled JS depending on runtime image; verify `Dockerfile` entrypoint matches installed Node version).

### Docker / Cloud Run Deployment Notes
1. Expose port `3000` and set health check endpoint to `GET /api/v1/health` (returns HTTP `200` with minimal non-sensitive payload `{ ok: true, status: "ok", timestamp }`).
2. Mount persistent volume at `STORAGE_DIR` (if using Cloud Run with SQLite, note that Cloud Run's container filesystem is ephemeral; **for persistent commercial state on Cloud Run, provision managed PostgreSQL 16 + GCS/R2 storage first** — use a single VPS/VM with SSD block volume for low-cost SQLite staging).
3. Configure graceful shutdown timeout >= `15s` so `SIGTERM` cleanly checkpoints and closes SQLite WAL connections.

---

## 5. Required Scheduled Jobs (Cron)

BahariMart uses explicit, observable HTTP & CLI triggers rather than hidden fragile in-memory intervals alone:

1. **Expired Reservation Cleanup & Background Jobs (Every 5 minutes)**:
   ```bash
   curl -fsS -X POST "${APP_URL}/api/v1/cron/process-jobs" \
     -H "Authorization: Bearer ${CRON_SECRET}"
   ```
   Releases abandoned `PAYMENT_PENDING` inventory reservations (`B13`) and sweeps stale incomplete checkouts (`C12`).

2. **Transactional Outbox Processor (Every 1 minute)**:
   Trigger via authenticated Admin/Cron worker or scheduled `POST /api/v1/admin/outbox/process` to deliver queued webhooks/notifications with lease locking, exponential backoff, and dead-letter handling (`D07`).

3. **Encrypted Online Backup + Off-Site Upload (Daily at 03:00 BST / 21:00 UTC)**:
   ```bash
   STORAGE_DIR=/var/lib/baharimart/storage \
   BACKUP_ENCRYPTION_KEY="$BACKUP_ENCRYPTION_KEY" \
   bash scripts/backup-db.sh /var/backups/baharimart
   ```
   Immediately replicate the resulting `.bmk2` encrypted bundle and `.sha256` sidecar to off-site encrypted object storage (S3/R2/GCS with object lock/versioning). See `docs/DISASTER_RECOVERY.md` for quarterly restore drill procedures.

---

## 6. Staging Launch Verification Checklist

Before exposing a staging deployment to internal QA or UAT testers:
- [ ] `GET /api/v1/health` returns HTTP `200` and does not expose secrets, DB paths, or internal hostnames.
- [ ] `GET /` and `GET /product/<published-slug>` return HTTP `200` with `<main data-ssr="true">` semantic body HTML and Schema.org JSON-LD.
- [ ] `GET /nonexistent-route-check` returns true HTTP `404`.
- [ ] `GET /robots.txt`, `GET /sitemap.xml`, `GET /llms.txt` emit canonical `PUBLIC_SITE_URL` URLs and exclude suspended sellers.
- [ ] `SEED_DEMO_DATA` is unset or `false`.
- [ ] Initial Super Admin account has TOTP MFA enrolled and verified before toggling `ENFORCE_ADMIN_MFA=true`.
- [ ] At least one full `backup-db.sh` -> `restore-db.sh --dry-run` cycle succeeds on the target host.
