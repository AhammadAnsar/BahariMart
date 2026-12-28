# BahariMart Disaster Recovery & Backup/Restore Runbook

## 1. Recovery Objectives
- **RPO (Recovery Point Objective)**: <= 24 hours (daily automated encrypted backups; can be lowered to <= 1 hour via hourly cron schedule or PostgreSQL continuous WAL archiving).
- **RTO (Recovery Time Objective)**: <= 15 minutes for single-node staging/production restore using `scripts/restore-db.sh`.

## 2. Backup Scope (Regression C Permanently Resolved)
`scripts/backup-db.sh` captures a consistent point-in-time snapshot of **all** stateful data under `STORAGE_DIR`:
1. **SQLite Database**: Online consistent snapshot via `VACUUM INTO` (safe under live WAL traffic).
2. **All Managed Storage Subdirectories** (auto-discovered, excluding `.runtime-secrets.json`, `*.sqlite*`, and `backups/`):
   - `private-digital-assets/` (paid digital deliverables)
   - `media-library/` (uploaded storefront/CMS images)
   - `courier-logos/` (invoice business logos)
   - Any additional managed subdirectories (`uploads/`, `media/`, etc.)
3. **Integrity Manifest (`manifest.json`)**: Records timestamp, SQLite schema migration version, table row counts, and SHA-256 checksums for every archived file.
4. **Authenticated Encryption (`BMK2`)**: Encrypts the `.tar.gz` bundle using Node.js **AES-256-GCM AEAD** with `scrypt`-derived key (`BACKUP_PASSPHRASE` or `BACKUP_ENCRYPTION_KEY`) and writes a `.sha256` sidecar checksum file.

### Running a Backup
```bash
# Dry-run inspection (no encryption key required)
STORAGE_DIR=./storage bash scripts/backup-db.sh --dry-run

# Encrypted production backup
export BACKUP_PASSPHRASE="$(cat /run/secrets/backup_passphrase)"
STORAGE_DIR=./storage bash scripts/backup-db.sh ./backups
```

---

## 3. Verified Restore & DB-to-Filesystem Reconciliation
`scripts/restore-db.sh` executes a 7-step verified recovery pipeline:
1. Verifies `.sha256` sidecar checksum of the encrypted archive before touching target storage.
2. Decrypts `BMK2` AES-256-GCM AEAD (failing immediately on any ciphertext/tag tampering or wrong passphrase).
3. Verifies every file listed in `manifest.json` against its recorded SHA-256 checksum.
4. Runs SQLite `PRAGMA integrity_check` and `PRAGMA foreign_key_check` on the staged database.
5. **DB-to-Filesystem Reconciliation**: Queries the staged SQLite DB and verifies that EVERY file referenced by:
   - `digital_assets.storage_rel_path`
   - `app_collections['mediaLibrary']` (`/api/v1/media/library/*`)
   - `app_collections['courierInvoiceSettings'].businessLogoUrl` (`/api/v1/media/courier-logos/*`)
   exists on disk inside the staged payload (exits non-zero if ANY referenced asset is missing!).
6. Acquires `.restore.lock` maintenance lock and performs an atomic swap into `STORAGE_DIR` (preserving `.previous` rollback copy until post-swap verification succeeds, automatically rolling back on failure).
7. Re-verifies `PRAGMA integrity_check` on the live restored database and removes `.restore.lock`.

### Running a Restore
```bash
# Dry-run verification into staging temp directory (zero impact on live storage)
BACKUP_PASSPHRASE="$KEY" bash scripts/restore-db.sh --dry-run ./backups/baharimart-backup-YYYYMMDD-HHMMSS.tar.gz.enc ./storage

# Full live restore (stop application traffic / place load balancer in maintenance mode first)
BACKUP_PASSPHRASE="$KEY" bash scripts/restore-db.sh ./backups/baharimart-backup-YYYYMMDD-HHMMSS.tar.gz.enc ./storage
```

---

## 4. Verified Drill Evidence (2026-12-28)
- **Automated Test (`auditFollowupRegressions.test.ts` Test 3)**: Created real files in `media-library/banner-001.png`, `private-digital-assets/ebook-001.pdf`, and `courier-logos/logo-001.png` referenced by SQLite rows -> ran `scripts/backup-db.sh` -> restored into an empty directory via `scripts/restore-db.sh` -> verified exit code `0` and byte-for-byte equality across all 3 directories (`1765.9ms`).
- **CI Integration**: `.github/workflows/security.yml` executes an automated encrypted backup, restore, and PostgreSQL preflight drill on every push/PR to `main`.

## 5. External Operational Prerequisites
- Configure off-site encrypted archive replication (e.g., S3/GCS with Object Lock / WORM retention) and store `BACKUP_PASSPHRASE` in a separate secret manager vault outside the host filesystem.
- Schedule quarterly operator-led restore drills to a clean staging host.
