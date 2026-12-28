#!/usr/bin/env bash
set -euo pipefail

# BahariMart Consistent Online Encrypted Backup Script (F01 / F02 / Regression C)
# - Uses SQLite VACUUM INTO for a consistent WAL-safe snapshot without locking live traffic.
# - Automatically discovers and archives ALL managed asset directories inside STORAGE_DIR
#   (e.g., media-library, private-digital-assets, courier-logos, uploads, media, etc.)
#   while strictly excluding secrets (.runtime-secrets.json), live SQLite/WAL/SHM files,
#   staging directories, and nested backups.
# - Records schema_migrations version, core table counts, and per-file SHA-256 checksums
#   inside manifest.json for deterministic restore & DB-to-file reconciliation.
# - Encrypts the backup bundle using OpenSSL AES-256-GCM authenticated encryption (AEAD)
#   or ChaCha20/CBC fallback if GCM CLI flag is unavailable, with mandatory BACKUP_PASSPHRASE.
# - Supports --dry-run to validate inventory without writing backup archives.
#
# Usage:
#   BACKUP_PASSPHRASE="strong-secret" ./scripts/backup-db.sh [backup_dir]
#   BACKUP_PASSPHRASE="strong-secret" ./scripts/backup-db.sh --dry-run [backup_dir]

DRY_RUN=false
BACKUP_DIR=""

for arg in "$@"; do
  case "$arg" in
    --dry-run)
      DRY_RUN=true
      ;;
    *)
      if [[ -z "$BACKUP_DIR" ]]; then
        BACKUP_DIR="$arg"
      fi
      ;;
  esac
done

BACKUP_DIR="${BACKUP_DIR:-${BACKUP_OUTPUT_DIR:-./backups}}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
DB_PATH="${DB_PATH:-$STORAGE_DIR/baharimart.sqlite}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

if [[ ! -f "$DB_PATH" ]]; then
  echo "ERROR: SQLite database not found at $DB_PATH" >&2
  exit 1
fi

export BACKUP_PASSPHRASE="${BACKUP_PASSPHRASE:-${BACKUP_ENCRYPTION_KEY:-}}"
if [[ "$DRY_RUN" != "true" && -z "${BACKUP_PASSPHRASE:-}" ]]; then
  echo "ERROR: BACKUP_PASSPHRASE (or BACKUP_ENCRYPTION_KEY) environment variable is required to encrypt backups." >&2
  exit 1
fi

# Discover ALL managed subdirectories inside STORAGE_DIR safely
ABS_STORAGE_DIR="$(node -e 'console.log(require("node:path").resolve(process.argv[1]))' "$STORAGE_DIR")"
ABS_BACKUP_DIR="$(node -e 'console.log(require("node:path").resolve(process.argv[1]))' "$BACKUP_DIR")"

mapfile -t MANAGED_DIRS < <(
  node -e '
    const fs = require("node:fs");
    const path = require("node:path");
    const storageRoot = process.argv[1];
    const backupRoot = process.argv[2];
    const EXCLUDED = new Set(["backups", "tmp", "temp"]);
    if (!fs.existsSync(storageRoot)) process.exit(0);
    for (const entry of fs.readdirSync(storageRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith(".")) continue;
      if (EXCLUDED.has(entry.name)) continue;
      const fullPath = path.resolve(storageRoot, entry.name);
      if (fullPath === backupRoot || backupRoot.startsWith(fullPath + path.sep)) continue;
      console.log(entry.name);
    }
  ' "$ABS_STORAGE_DIR" "$ABS_BACKUP_DIR"
)

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] Database source : $DB_PATH"
  echo "[DRY-RUN] Storage root    : $ABS_STORAGE_DIR"
  echo "[DRY-RUN] Backup target   : $ABS_BACKUP_DIR"
  echo "[DRY-RUN] Managed asset directories discovered (${#MANAGED_DIRS[@]}): ${MANAGED_DIRS[*]:-(none)}"
  exit 0
fi

mkdir -p "$ABS_BACKUP_DIR"
STAGE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/baharimart-backup-stage.XXXXXX")"
trap 'rm -rf "$STAGE_DIR"' EXIT

SNAPSHOT_SQLITE="$STAGE_DIR/baharimart.sqlite"

# 1. Consistent WAL-safe online snapshot + integrity verification + manifest metadata
node -e '
  const { DatabaseSync } = require("node:sqlite");
  const fs = require("node:fs");
  const path = require("node:path");
  const crypto = require("node:crypto");

  const src = process.argv[1];
  const dest = process.argv[2];
  const stageDir = process.argv[3];
  const storageRoot = process.argv[4];
  const managedDirs = JSON.parse(process.argv[5]);
  const timestamp = process.argv[6];

  const db = new DatabaseSync(src);
  db.exec("PRAGMA busy_timeout = 8000;");
  db.prepare("VACUUM INTO ?").run(dest);
  db.close();

  const checkDb = new DatabaseSync(dest);
  const integrity = checkDb.prepare("PRAGMA integrity_check;").get();
  if (!integrity || integrity.integrity_check !== "ok") {
    throw new Error("SQLite snapshot integrity_check failed: " + JSON.stringify(integrity));
  }
  const fkCheck = checkDb.prepare("PRAGMA foreign_key_check;").all();
  if (fkCheck.length > 0) {
    throw new Error("SQLite snapshot foreign_key_check failed: " + JSON.stringify(fkCheck.slice(0, 5)));
  }

  const latestMig = checkDb.prepare("SELECT MAX(version) AS v FROM schema_migrations").get();
  const tableCounts = {};
  for (const tbl of ["sellers", "products", "orders", "sub_orders", "order_items", "digital_assets", "digital_entitlements", "ledger_entries", "payment_intents"]) {
    try {
      const r = checkDb.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`).get();
      tableCounts[tbl] = Number(r?.cnt ?? 0);
    } catch {
      // Optional table on older schema
    }
  }
  checkDb.close();

  function sha256File(filePath) {
    return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
  }

  function walkDir(baseDir, relPrefix, outFiles) {
    if (!fs.existsSync(baseDir)) return;
    for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
      if (entry.name === ".runtime-secrets.json" || entry.name.endsWith(".sqlite-wal") || entry.name.endsWith(".sqlite-shm")) {
        continue;
      }
      const abs = path.join(baseDir, entry.name);
      const rel = path.posix.join(relPrefix, entry.name);
      if (entry.isDirectory()) {
        walkDir(abs, rel, outFiles);
      } else if (entry.isFile()) {
        const stat = fs.statSync(abs);
        outFiles.push({
          path: rel,
          bytes: stat.size,
          sha256: sha256File(abs),
        });
      }
    }
  }

  const assetFiles = [];
  for (const dirName of managedDirs) {
    walkDir(path.join(storageRoot, dirName), dirName, assetFiles);
  }

  const sqliteStat = fs.statSync(dest);
  const manifest = {
    formatVersion: 2,
    createdAt: timestamp,
    schemaVersion: Number(latestMig?.v ?? 0),
    sqlite: {
      path: "baharimart.sqlite",
      bytes: sqliteStat.size,
      sha256: sha256File(dest),
    },
    managedDirectories: managedDirs,
    assetCount: assetFiles.length,
    assets: assetFiles,
    tableCounts,
  };

  fs.writeFileSync(path.join(stageDir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
' "$DB_PATH" "$SNAPSHOT_SQLITE" "$STAGE_DIR" "$ABS_STORAGE_DIR" "$(node -e 'console.log(JSON.stringify(process.argv.slice(1)))' "${MANAGED_DIRS[@]}")" "$TIMESTAMP"

# 2. Copy ALL discovered managed storage directories into stage/assets/
mkdir -p "$STAGE_DIR/assets"
for dir in "${MANAGED_DIRS[@]}"; do
  if [[ -d "$ABS_STORAGE_DIR/$dir" ]]; then
    cp -a "$ABS_STORAGE_DIR/$dir" "$STAGE_DIR/assets/$dir"
  fi
done

# 3. Package tarball (SQLite snapshot + manifest.json + ALL managed assets)
ARCHIVE_TAR="$STAGE_DIR/baharimart-$TIMESTAMP.tar.gz"
tar -czf "$ARCHIVE_TAR" -C "$STAGE_DIR" baharimart.sqlite manifest.json assets

# 4. Authenticated encryption (AES-256-GCM with scrypt KDF via Node.js crypto — zero OpenSSL version drift!)
FINAL_ENC="$ABS_BACKUP_DIR/baharimart-$TIMESTAMP.tar.gz.enc"
node -e '
  const fs = require("node:fs");
  const crypto = require("node:crypto");
  const inFile = process.argv[1];
  const outFile = process.argv[2];
  const pass = process.env.BACKUP_PASSPHRASE;
  if (!pass) throw new Error("BACKUP_PASSPHRASE missing");
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(pass, salt, 32, { N: 16384, r: 8, p: 1 });
  const plaintext = fs.readFileSync(inFile);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Binary header: magic "BMK2" (4) + salt (16) + iv (12) + authTag (16) + ciphertext
  const header = Buffer.concat([Buffer.from("BMK2", "ascii"), salt, iv, tag]);
  fs.writeFileSync(outFile, Buffer.concat([header, ciphertext]));
' "$ARCHIVE_TAR" "$FINAL_ENC"

# 5. Generate SHA-256 verification checksum file
sha256sum "$FINAL_ENC" > "$FINAL_ENC.sha256"

# 6. Prune local backups older than RETENTION_DAYS
find "$ABS_BACKUP_DIR" -maxdepth 1 -type f -name 'baharimart-*.tar.gz.enc*' -mtime +"$RETENTION_DAYS" -delete || true

echo "Backup completed successfully:"
echo "  Archive      : $FINAL_ENC"
echo "  Checksum     : $(cat "$FINAL_ENC.sha256")"
echo "  Asset dirs   : ${MANAGED_DIRS[*]:-(none)}"
echo "  Format       : BMK2 (AES-256-GCM AEAD + scrypt KDF)"
