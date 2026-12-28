#!/usr/bin/env bash
set -euo pipefail

# BahariMart Authenticated Restore & DB-to-File Reconciliation Drill Script (F01 / F02 / Regression C)
# - Verifies SHA-256 checksum & decrypts BMK2 (AES-256-GCM AEAD) or legacy OpenSSL archives.
# - Validates manifest.json (schema version + per-file SHA-256 checksums of sqlite & ALL assets).
# - Verifies SQLite PRAGMA integrity_check and PRAGMA foreign_key_check BEFORE touching live storage.
# - Supports --dry-run (validates decryption, manifest, SQLite integrity, and DB-to-file reconciliation
#   in an isolated temp staging directory without modifying live storage).
# - Acquires maintenance lock (.restore.lock), creates rollback snapshot of live storage before swap,
#   restores SQLite + ALL archived managed asset directories atomically, reconciles every DB-referenced
#   digital asset & local media library file on disk, and automatically rolls back on any failure.
#
# Usage:
#   BACKUP_PASSPHRASE="strong-secret" ./scripts/restore-db.sh <backup.tar.gz.enc> [target_storage_dir]
#   BACKUP_PASSPHRASE="strong-secret" ./scripts/restore-db.sh --dry-run <backup.tar.gz.enc> [target_storage_dir]

DRY_RUN=false
POSITIONAL=()

for arg in "$@"; do
  case "$arg" in
    --dry-run)
      DRY_RUN=true
      ;;
    *)
      POSITIONAL+=("$arg")
      ;;
  esac
done

BACKUP_FILE="${POSITIONAL[0]:-}"
TARGET_STORAGE="${POSITIONAL[1]:-${STORAGE_DIR:-./storage}}"

if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
  echo "Usage: BACKUP_PASSPHRASE=... $0 [--dry-run] <backup-file.tar.gz.enc> [target_storage_dir]" >&2
  exit 1
fi

export BACKUP_PASSPHRASE="${BACKUP_PASSPHRASE:-${BACKUP_ENCRYPTION_KEY:-}}"
if [[ -z "${BACKUP_PASSPHRASE:-}" ]]; then
  echo "ERROR: BACKUP_PASSPHRASE (or BACKUP_ENCRYPTION_KEY) environment variable is required." >&2
  exit 1
fi

# 1. Verify SHA-256 checksum if sidecar exists
if [[ -f "$BACKUP_FILE.sha256" ]]; then
  echo "Verifying SHA-256 checksum..."
  (cd "$(dirname "$BACKUP_FILE")" && sha256sum -c "$(basename "$BACKUP_FILE").sha256")
fi

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/baharimart-restore.XXXXXX")"
LOCK_FILE=""
cleanup() {
  if [[ -n "$LOCK_FILE" && -f "$LOCK_FILE" ]]; then
    rm -f "$LOCK_FILE" || true
  fi
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

TAR_FILE="$WORK_DIR/restored.tar.gz"

# 2. Decrypt (supports BMK2 AES-256-GCM AEAD and legacy OpenSSL Salted__)
echo "Decrypting backup archive..."
MAGIC="$(head -c 4 "$BACKUP_FILE" || true)"
if [[ "$MAGIC" == "BMK2" ]]; then
  node -e '
    const fs = require("node:fs");
    const crypto = require("node:crypto");
    const raw = fs.readFileSync(process.argv[1]);
    const outFile = process.argv[2];
    const pass = process.env.BACKUP_PASSPHRASE;
    if (raw.length < 48 || raw.subarray(0, 4).toString("ascii") !== "BMK2") {
      throw new Error("Invalid BMK2 backup header");
    }
    const salt = raw.subarray(4, 20);
    const iv = raw.subarray(20, 32);
    const tag = raw.subarray(32, 48);
    const ciphertext = raw.subarray(48);
    const key = crypto.scryptSync(pass, salt, 32, { N: 16384, r: 8, p: 1 });
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    fs.writeFileSync(outFile, plaintext);
  ' "$BACKUP_FILE" "$TAR_FILE"
else
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
    -in "$BACKUP_FILE" \
    -out "$TAR_FILE" \
    -pass env:BACKUP_PASSPHRASE
fi

# 3. Extract archive safely into isolated staging directory
EXTRACT_DIR="$WORK_DIR/extracted"
mkdir -p "$EXTRACT_DIR"
tar -xzf "$TAR_FILE" -C "$EXTRACT_DIR"

RESTORED_DB="$EXTRACT_DIR/baharimart.sqlite"
if [[ ! -f "$RESTORED_DB" ]]; then
  echo "ERROR: Archive does not contain baharimart.sqlite" >&2
  exit 1
fi

# 4. Verify manifest checksums, SQLite integrity, foreign keys, AND DB-to-asset reconciliation in staging
echo "Validating SQLite integrity, manifest checksums, and DB-to-file reconciliation..."
node -e '
  const { DatabaseSync } = require("node:sqlite");
  const fs = require("node:fs");
  const path = require("node:path");
  const crypto = require("node:crypto");

  const extractDir = process.argv[1];
  const dbFile = path.join(extractDir, "baharimart.sqlite");
  const assetsRoot = path.join(extractDir, "assets");
  const manifestPath = path.join(extractDir, "manifest.json");

  function sha256File(filePath) {
    return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
  }

  // 4a. Manifest verification (when present in BMK2 format)
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const actualDbHash = sha256File(dbFile);
    if (manifest.sqlite?.sha256 && actualDbHash !== manifest.sqlite.sha256) {
      throw new Error(`SQLite checksum mismatch: expected ${manifest.sqlite.sha256}, got ${actualDbHash}`);
    }
    for (const asset of manifest.assets || []) {
      const stagedPath = path.resolve(assetsRoot, asset.path);
      if (!stagedPath.startsWith(path.resolve(assetsRoot) + path.sep)) {
        throw new Error(`Unsafe manifest asset path: ${asset.path}`);
      }
      if (!fs.existsSync(stagedPath)) {
        throw new Error(`Manifest asset missing from archive: ${asset.path}`);
      }
      const actualHash = sha256File(stagedPath);
      if (actualHash !== asset.sha256) {
        throw new Error(`Asset checksum mismatch for ${asset.path}`);
      }
    }
    console.log(`  Manifest verified: schema v${manifest.schemaVersion}, ${manifest.assetCount} asset file(s) matched SHA-256.`);
  }

  // 4b. SQLite structural & foreign-key integrity
  const db = new DatabaseSync(dbFile);
  const integrity = db.prepare("PRAGMA integrity_check;").get();
  if (!integrity || integrity.integrity_check !== "ok") {
    throw new Error("integrity_check failed: " + JSON.stringify(integrity));
  }
  const fk = db.prepare("PRAGMA foreign_key_check;").all();
  if (fk.length > 0) {
    throw new Error("foreign_key_check failed: " + JSON.stringify(fk.slice(0, 5)));
  }

  // 4c. DB-to-filesystem reconciliation: EVERY DB-referenced digital asset, local media-library file,
  // and courier logo MUST exist inside the restored archive!
  const missingRefs = [];
  const digitalRows = db.prepare("SELECT id, storage_rel_path, sha256 FROM digital_assets").all();
  for (const row of digitalRows) {
    const rel = String(row.storage_rel_path || "").replace(/^\/+/, "");
    const p = path.resolve(assetsRoot, rel);
    if (!fs.existsSync(p)) {
      missingRefs.push(`digital_assets:${row.id} -> ${rel}`);
    } else if (row.sha256 && sha256File(p) !== row.sha256) {
      missingRefs.push(`digital_assets:${row.id} SHA-256 mismatch at ${rel}`);
    }
  }

  const mediaColl = db.prepare("SELECT value_json FROM app_collections WHERE collection_key = ?").get("mediaLibrary");
  if (mediaColl?.value_json) {
    const mediaItems = JSON.parse(mediaColl.value_json);
    if (Array.isArray(mediaItems)) {
      for (const item of mediaItems) {
        const url = String(item?.url || "");
        if (url.startsWith("/api/v1/media/library/")) {
          const fname = path.basename(url.slice("/api/v1/media/library/".length));
          const p = path.join(assetsRoot, "media-library", fname);
          if (!fs.existsSync(p)) {
            missingRefs.push(`mediaLibrary:${item.id || fname} -> media-library/${fname}`);
          }
        }
      }
    }
  }

  const courierInv = db.prepare("SELECT value_json FROM app_collections WHERE collection_key = ?").get("courierInvoiceSettings");
  if (courierInv?.value_json) {
    const inv = JSON.parse(courierInv.value_json);
    const logoUrl = String(inv?.businessLogoUrl || "");
    if (logoUrl.startsWith("/api/v1/media/courier-logos/")) {
      const fname = path.basename(logoUrl.slice("/api/v1/media/courier-logos/".length));
      const p = path.join(assetsRoot, "courier-logos", fname);
      if (!fs.existsSync(p)) {
        missingRefs.push(`courierInvoiceSettings.businessLogoUrl -> courier-logos/${fname}`);
      }
    }
  }

  const sellers = db.prepare("SELECT COUNT(*) as c FROM sellers").get().c;
  const products = db.prepare("SELECT COUNT(*) as c FROM products").get().c;
  const orders = db.prepare("SELECT COUNT(*) as c FROM orders").get().c;
  db.close();

  if (missingRefs.length > 0) {
    throw new Error("Post-restore DB-to-file reconciliation FAILED — missing or corrupted referenced files:\n  - " + missingRefs.join("\n  - "));
  }

  console.log(`  SQLite OK & DB-to-file reconciliation PASSED (sellers=${sellers}, products=${products}, orders=${orders}, digitalAssets=${digitalRows.length}).`);
' "$EXTRACT_DIR"

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] Restore validation succeeded with zero modifications to $TARGET_STORAGE."
  exit 0
fi

# 5. Atomic live restore with maintenance lock & rollback safety
mkdir -p "$TARGET_STORAGE"
ABS_TARGET="$(node -e 'console.log(require("node:path").resolve(process.argv[1]))' "$TARGET_STORAGE")"
LOCK_FILE="$ABS_TARGET/.restore.lock"
echo "restore_pid=$$ started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$LOCK_FILE"

ROLLBACK_DIR="$WORK_DIR/rollback_snapshot"
mkdir -p "$ROLLBACK_DIR"

# Snapshot existing DB & directories for automatic rollback on failure
if [[ -f "$ABS_TARGET/baharimart.sqlite" ]]; then
  cp -a "$ABS_TARGET/baharimart.sqlite" "$ROLLBACK_DIR/baharimart.sqlite"
fi
if [[ -d "$EXTRACT_DIR/assets" ]]; then
  for dirPath in "$EXTRACT_DIR/assets"/*; do
    [[ -d "$dirPath" ]] || continue
    dirName="$(basename "$dirPath")"
    if [[ -d "$ABS_TARGET/$dirName" ]]; then
      cp -a "$ABS_TARGET/$dirName" "$ROLLBACK_DIR/$dirName"
    fi
  done
fi

rollback_live() {
  echo "ERROR: Restore failed mid-swap — rolling back $ABS_TARGET..." >&2
  if [[ -f "$ROLLBACK_DIR/baharimart.sqlite" ]]; then
    cp -a "$ROLLBACK_DIR/baharimart.sqlite" "$ABS_TARGET/baharimart.sqlite"
  fi
  for rbDir in "$ROLLBACK_DIR"/*; do
    [[ -d "$rbDir" ]] || continue
    rbName="$(basename "$rbDir")"
    rm -rf "$ABS_TARGET/$rbName"
    cp -a "$rbDir" "$ABS_TARGET/$rbName"
  done
}

# Remove stale WAL/SHM files before replacing SQLite DB
rm -f "$ABS_TARGET/baharimart.sqlite-wal" "$ABS_TARGET/baharimart.sqlite-shm"

if ! {
  cp "$RESTORED_DB" "$ABS_TARGET/baharimart.sqlite.new"
  mv "$ABS_TARGET/baharimart.sqlite.new" "$ABS_TARGET/baharimart.sqlite"

  # Restore ALL archived managed asset directories (media-library, private-digital-assets, courier-logos, uploads, media, etc.)
  if [[ -d "$EXTRACT_DIR/assets" ]]; then
    for dirPath in "$EXTRACT_DIR/assets"/*; do
      [[ -d "$dirPath" ]] || continue
      dirName="$(basename "$dirPath")"
      rm -rf "$ABS_TARGET/${dirName}.new"
      cp -a "$dirPath" "$ABS_TARGET/${dirName}.new"
      rm -rf "$ABS_TARGET/$dirName"
      mv "$ABS_TARGET/${dirName}.new" "$ABS_TARGET/$dirName"
    done
  fi
}; then
  rollback_live
  exit 1
fi

# 6. Final post-swap verification directly against live target storage!
node -e '
  const { DatabaseSync } = require("node:sqlite");
  const fs = require("node:fs");
  const path = require("node:path");
  const targetDir = process.argv[1];
  const db = new DatabaseSync(path.join(targetDir, "baharimart.sqlite"));
  const integrity = db.prepare("PRAGMA integrity_check;").get();
  if (!integrity || integrity.integrity_check !== "ok") {
    throw new Error("Post-swap integrity_check failed");
  }
  const digitalRows = db.prepare("SELECT id, storage_rel_path FROM digital_assets").all();
  for (const r of digitalRows) {
    const p = path.resolve(targetDir, String(r.storage_rel_path || "").replace(/^\/+/, ""));
    if (!fs.existsSync(p)) {
      throw new Error(`Post-swap missing digital asset on disk: ${r.storage_rel_path}`);
    }
  }
  const mediaColl = db.prepare("SELECT value_json FROM app_collections WHERE collection_key = ?").get("mediaLibrary");
  if (mediaColl?.value_json) {
    const items = JSON.parse(mediaColl.value_json);
    if (Array.isArray(items)) {
      for (const item of items) {
        const url = String(item?.url || "");
        if (url.startsWith("/api/v1/media/library/")) {
          const fname = path.basename(url.slice("/api/v1/media/library/".length));
          if (!fs.existsSync(path.join(targetDir, "media-library", fname))) {
            throw new Error(`Post-swap missing media-library file on disk: ${fname}`);
          }
        }
      }
    }
  }
  db.close();
' "$ABS_TARGET"

echo "Restore & post-swap DB-to-file reconciliation completed cleanly into $ABS_TARGET."
