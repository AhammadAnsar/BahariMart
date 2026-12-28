#!/usr/bin/env bash
set -euo pipefail

# BahariMart Verified Backup Restore & Dry-Run Rehearsal Script (F01 / F02)
# Usage:
#   BACKUP_ENCRYPTION_KEY=... ./scripts/restore-db.sh <backup-file> [--target-dir ./storage] [--dry-run]

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <backup-file.tar.gz|.gcm> [--target-dir DIR] [--dry-run]" >&2
  exit 1
fi

BACKUP_FILE="$1"
shift
TARGET_DIR="${STORAGE_DIR:-./storage}"
DRY_RUN="false"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --target-dir) TARGET_DIR="$2"; shift 2 ;;
    --dry-run) DRY_RUN="true"; shift ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

if [ ! -f "$BACKUP_FILE" ]; then
  echo "[BahariMart] ERROR: Backup file not found: $BACKUP_FILE" >&2
  exit 1
fi

if [ -f "${BACKUP_FILE}.sha256" ]; then
  sha256sum -c "${BACKUP_FILE}.sha256"
fi

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

TAR_PATH="${WORK_DIR}/bundle.tar.gz"
if [[ "$BACKUP_FILE" == *.gcm ]]; then
  if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
    echo "[BahariMart] ERROR: BACKUP_ENCRYPTION_KEY is required to decrypt AEAD backup." >&2
    exit 1
  fi
  node -e '
    const fs = require("node:fs");
    const crypto = require("node:crypto");
    const buf = fs.readFileSync(process.argv[1]);
    if (buf.subarray(0, 6).toString("ascii") !== "BMGCM1") {
      throw new Error("Invalid backup AEAD header");
    }
    const salt = buf.subarray(6, 22);
    const iv = buf.subarray(22, 34);
    const tag = buf.subarray(34, 50);
    const ct = buf.subarray(50);
    const key = crypto.scryptSync(process.env.BACKUP_ENCRYPTION_KEY, salt, 32, { N: 16384, r: 8, p: 1 });
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
    fs.writeFileSync(process.argv[2], pt);
  ' "$BACKUP_FILE" "$TAR_PATH"
else
  cp "$BACKUP_FILE" "$TAR_PATH"
fi

EXTRACT_DIR="${WORK_DIR}/extracted"
mkdir -p "$EXTRACT_DIR"
tar -xzf "$TAR_PATH" -C "$EXTRACT_DIR"

# Verify manifest checksums & SQLite integrity_check
node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const crypto = require("node:crypto");
  const { DatabaseSync } = require("node:sqlite");
  const dir = process.argv[1];
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  for (const item of manifest.files) {
    const full = path.join(dir, item.path);
    const actual = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
    if (actual !== item.sha256) {
      throw new Error(`Checksum mismatch for ${item.path}`);
    }
  }
  const db = new DatabaseSync(path.join(dir, "baharimart.sqlite"), { readOnly: true });
  const check = db.prepare("PRAGMA integrity_check;").get();
  const orders = db.prepare("SELECT COUNT(*) as c FROM orders").get();
  const products = db.prepare("SELECT COUNT(*) as c FROM products").get();
  db.close();
  if (check.integrity_check !== "ok") {
    throw new Error("SQLite integrity_check failed: " + check.integrity_check);
  }
  console.log(JSON.stringify({ verified: true, files: manifest.files.length, orders: orders.c, products: products.c }));
' "$EXTRACT_DIR"

if [ "$DRY_RUN" = "true" ]; then
  echo "[BahariMart] Dry-run verification passed. No live files were modified."
  exit 0
fi

mkdir -p "$TARGET_DIR"
if [ -f "${TARGET_DIR}/baharimart.sqlite" ]; then
  PRE_SNAP="${TARGET_DIR}/baharimart.pre-restore.$(date -u +%Y%m%dT%H%M%SZ).sqlite"
  cp "${TARGET_DIR}/baharimart.sqlite" "$PRE_SNAP"
  echo "[BahariMart] Saved pre-restore safety copy: $PRE_SNAP"
fi

cp "${EXTRACT_DIR}/baharimart.sqlite" "${TARGET_DIR}/baharimart.sqlite"
rm -f "${TARGET_DIR}/baharimart.sqlite-wal" "${TARGET_DIR}/baharimart.sqlite-shm"
for sub in uploads media private-digital-assets; do
  if [ -d "${EXTRACT_DIR}/${sub}" ]; then
    rm -rf "${TARGET_DIR}/${sub}"
    cp -a "${EXTRACT_DIR}/${sub}" "${TARGET_DIR}/${sub}"
  fi
done
echo "[BahariMart] Restore completed cleanly into ${TARGET_DIR}."
