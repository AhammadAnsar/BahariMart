# BahariMart — Production Deployment & Security Guide

BahariMart is architected as a **Shared Hosting First, Cloud Ready** modular monolith backed by an ACID SQLite relational database (`node:sqlite` in `WAL` mode with `PRAGMA synchronous = FULL` and `PRAGMA foreign_keys = ON`). It runs cleanly on Hostinger Node.js Web Apps or any hardened Docker/VPS host.

## 1. Hostinger hPanel / VPS Node.js Setup

1. Use **Node.js 22.x LTS** (required for built-in `node:sqlite`).
2. Set **Build Command**:
   ```bash
   npm ci && npm run build
   ```
3. Set **Start Command**:
   ```bash
   npm run start
   ```
4. Ensure `STORAGE_DIR` points to a persistent directory outside `dist/` and outside public web roots.

## 2. Mandatory Production Environment Variables

In `NODE_ENV=production`, the server enforces **fail-fast startup checks** (`assertProductionSecrets`) and refuses to boot unless strong secrets are configured:

| Variable | Requirement |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `APP_URL` | Canonical HTTPS URL (e.g., `https://baharimart.com`) |
| `ALLOWED_ORIGINS` | Comma-separated trusted CORS origins |
| `SESSION_SECRET` | Minimum 32-char random secret (`openssl rand -hex 32`) |
| `SECRETS_ENCRYPTION_KEY` | Minimum 32-char AES-256-GCM key (`openssl rand -hex 32`) |
| `ADMIN_PASSCODE` | Minimum 12-char strong master passcode |
| `CRON_SECRET` | Random secret passed in `x-cron-secret` header (`openssl rand -hex 24`) |
| `STORAGE_DIR` | Persistent non-public path (e.g., `/var/lib/baharimart/storage`) |
| `TURNSTILE_SECRET_KEY` | Optional Cloudflare Turnstile secret for public form/comment bot protection |

## 3. Payment Gateways (Fail-Closed Verification)

Online payment methods (`SSLCOMMERZ`, `BKASH`, `NAGAD`) remain **disabled by default** and cannot be enabled until real merchant credentials are configured in environment variables (`SSLCOMMERZ_STORE_ID`/`SSLCOMMERZ_STORE_PASSWD`, `BKASH_*`, `NAGAD_*`). All online payments require server-to-server gateway verification before orders transition to `PAID` or unlock digital assets. Cash on Delivery (`COD`) works out of the box.

## 4. Database Migrations & Atomic Backups

Run schema verification & one-time legacy JSON migration:
```bash
chmod +x scripts/migrate.sh scripts/backup-db.sh
./scripts/migrate.sh
```

Schedule automated daily encrypted backups via cron (sets `chmod 600`, computes SHA-256 checksums, uses atomic `VACUUM INTO`, and prunes backups older than `BACKUP_RETENTION_DAYS`):
```bash
BACKUP_ENCRYPTION_KEY="your-strong-passphrase" ./scripts/backup-db.sh
```
Always copy encrypted backups off-site (e.g., S3 / Cloudflare R2 / Backblaze B2) and perform periodic restore drills.

## 5. Bounded Background Queue Cron Job

Configure a cron job every 5 minutes:
```bash
curl -fsS -X POST "https://baharimart.com/api/v1/cron/process-jobs" \
  -H "x-cron-secret: YOUR_CRON_SECRET" \
  -H "Content-Type: application/json" > /dev/null
```

## 6. External Infrastructure Verification Checklist

Before serving production traffic, operations must independently verify:
- Edge TLS 1.2+/1.3 termination and HTTPS redirect at reverse proxy / CDN.
- Cloudflare (or equivalent) WAF + DDoS rate limiting in front of `APP_URL`.
- Live merchant UAT verification for SSLCommerz / bKash / Nagad callbacks and IPN signatures.
- Off-site backup replication and a timed disaster-recovery restore drill.
- Host OS patching, SSH key-only access, firewall rules, and centralized log shipping.
