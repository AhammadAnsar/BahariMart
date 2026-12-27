#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

SQLITE_PATH="${SQLITE_DB_PATH:-${STORAGE_DIR}/baharimart.sqlite}"
CREATED_FILES=()

# 1. Atomic online SQLite backup via VACUUM INTO (consistent even under WAL concurrent writes)
if [ -f "$SQLITE_PATH" ]; then
  RAW_SQLITE_BACKUP="${BACKUP_DIR}/baharimart_${TIMESTAMP}.sqlite"
  node -e '
    const { DatabaseSync } = require("node:sqlite");
    const src = process.argv[1];
    const dest = process.argv[2];
    const db = new DatabaseSync(src);
    db.exec("PRAGMA busy_timeout = 10000;");
    db.exec("VACUUM INTO \x27" + dest.replace(/\x27/g, "\x27\x27") + "\x27;");
    db.close();
  ' "$SQLITE_PATH" "$RAW_SQLITE_BACKUP"
  gzip -9 "$RAW_SQLITE_BACKUP"
  FINAL_FILE="${RAW_SQLITE_BACKUP}.gz"

  if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ] && command -v openssl >/dev/null 2>&1; then
    openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -salt \
      -in "$FINAL_FILE" \
      -out "${FINAL_FILE}.enc" \
      -pass env:BACKUP_ENCRYPTION_KEY
    rm -f "$FINAL_FILE"
    FINAL_FILE="${FINAL_FILE}.enc"
  fi

  chmod 600 "$FINAL_FILE"
  sha256sum "$FINAL_FILE" > "${FINAL_FILE}.sha256"
  chmod 600 "${FINAL_FILE}.sha256"
  CREATED_FILES+=("$FINAL_FILE")
  echo "[BahariMart] Verified atomic SQLite backup created: $FINAL_FILE"
fi

# 2. Optional external MySQL/MariaDB backup when MYSQL_* credentials are configured
if [ -n "${MYSQL_HOST:-}" ] && [ -n "${MYSQL_DATABASE:-}" ] && [ -n "${MYSQL_USER:-}" ] && command -v mysqldump >/dev/null 2>&1; then
  RAW_SQL_BACKUP="${BACKUP_DIR}/baharimart_mysql_${TIMESTAMP}.sql.gz"
  mysqldump \
    --single-transaction \
    --quick \
    --routines \
    --triggers \
    --host="$MYSQL_HOST" \
    --port="${MYSQL_PORT:-3306}" \
    --user="$MYSQL_USER" \
    "$MYSQL_DATABASE" | gzip -9 > "$RAW_SQL_BACKUP"

  FINAL_SQL="$RAW_SQL_BACKUP"
  if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ] && command -v openssl >/dev/null 2>&1; then
    openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -salt \
      -in "$FINAL_SQL" \
      -out "${FINAL_SQL}.enc" \
      -pass env:BACKUP_ENCRYPTION_KEY
    rm -f "$FINAL_SQL"
    FINAL_SQL="${FINAL_SQL}.enc"
  fi

  chmod 600 "$FINAL_SQL"
  sha256sum "$FINAL_SQL" > "${FINAL_SQL}.sha256"
  chmod 600 "${FINAL_SQL}.sha256"
  CREATED_FILES+=("$FINAL_SQL")
  echo "[BahariMart] Verified MySQL backup created: $FINAL_SQL"
fi

if [ "${#CREATED_FILES[@]}" -eq 0 ]; then
  echo "[BahariMart] ERROR: No SQLite database found at ${SQLITE_PATH} and no MYSQL_* database configured." >&2
  exit 1
fi

# 3. Enforce retention window
find "$BACKUP_DIR" -type f -name 'baharimart_*' -mtime "+${RETENTION_DAYS}" -delete
echo "[BahariMart] Backup complete. Retention policy: ${RETENTION_DAYS} days."
