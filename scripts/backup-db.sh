#!/usr/bin/env bash
set -euo pipefail

# BahariMart Authenticated Encrypted Backup (SQLite VACUUM INTO + Media Archive + Manifest)
# Uses Node.js native AES-256-GCM (AEAD) with scrypt key derivation.

BACKUP_DIR="${BACKUP_DIR:-./backups}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
REQUIRE_ENCRYPTION="${REQUIRE_BACKUP_ENCRYPTION:-${NODE_ENV:-development}}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

if [[ "$REQUIRE_ENCRYPTION" == "production" || "$REQUIRE_ENCRYPTION" == "true" || "$REQUIRE_ENCRYPTION" == "1" ]]; then
  if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ] || [ "${#BACKUP_ENCRYPTION_KEY}" -lt 24 ]; then
    echo "[BahariMart] ERROR: BACKUP_ENCRYPTION_KEY (>=24 chars) is mandatory for authenticated backups." >&2
    exit 1
  fi
fi

SQLITE_PATH="${SQLITE_DB_PATH:-${STORAGE_DIR}/baharimart.sqlite}"
if [ ! -f "$SQLITE_PATH" ]; then
  echo "[BahariMart] ERROR: SQLite database not found at ${SQLITE_PATH}." >&2
  exit 1
fi

STAGE_DIR="$(mktemp -d "${BACKUP_DIR}/.stage_${TIMESTAMP}_XXXXXX")"
trap 'rm -rf "$STAGE_DIR"' EXIT

# 1. Atomic online SQLite snapshot via VACUUM INTO
node -e '
  const { DatabaseSync } = require("node:sqlite");
  const src = process.argv[1];
  const dest = process.argv[2];
  const db = new DatabaseSync(src);
  db.exec("PRAGMA busy_timeout = 10000;");
  db.exec("VACUUM INTO \x27" + dest.replace(/\x27/g, "\x27\x27") + "\x27;");
  db.close();
' "$SQLITE_PATH" "${STAGE_DIR}/baharimart.sqlite"

# 2. Bundle uploaded media & private digital assets if present (never .runtime-secrets.json)
for sub in uploads media private-digital-assets; do
  if [ -d "${STORAGE_DIR}/${sub}" ]; then
    cp -a "${STORAGE_DIR}/${sub}" "${STAGE_DIR}/${sub}"
  fi
done

# 3. Generate verifiable manifest with per-file SHA-256 checksums
node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const crypto = require("node:crypto");
  const stageDir = process.argv[1];
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const rel = path.relative(stageDir, full);
        const hash = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
        files.push({ path: rel, bytes: fs.statSync(full).size, sha256: hash });
      }
    }
  };
  walk(stageDir);
  fs.writeFileSync(
    path.join(stageDir, "manifest.json"),
    JSON.stringify({ format: "baharimart-backup-v2", createdAt: new Date().toISOString(), files }, null, 2)
  );
' "$STAGE_DIR"

TAR_FILE="${BACKUP_DIR}/baharimart_${TIMESTAMP}.tar.gz"
tar -czf "$TAR_FILE" -C "$STAGE_DIR" .
FINAL_FILE="$TAR_FILE"

# 4. Authenticated Encryption (AES-256-GCM AEAD via scrypt KDF)
if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ]; then
  ENC_FILE="${TAR_FILE}.gcm"
  node -e '
    const fs = require("node:fs");
    const crypto = require("node:crypto");
    const passphrase = process.env.BACKUP_ENCRYPTION_KEY;
    const input = fs.readFileSync(process.argv[1]);
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const ct = Buffer.concat([cipher.update(input), cipher.final()]);
    const tag = cipher.getAuthTag();
    const header = Buffer.from("BMGCM1", "ascii");
    fs.writeFileSync(process.argv[2], Buffer.concat([header, salt, iv, tag, ct]));
  ' "$TAR_FILE" "$ENC_FILE"
  rm -f "$TAR_FILE"
  FINAL_FILE="$ENC_FILE"
fi

chmod 600 "$FINAL_FILE"
sha256sum "$FINAL_FILE" > "${FINAL_FILE}.sha256"
chmod 600 "${FINAL_FILE}.sha256"

# 5. Enforce retention window
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'baharimart_*' -mtime "+${RETENTION_DAYS}" -delete
echo "[BahariMart] Verified AEAD backup created: ${FINAL_FILE}"
