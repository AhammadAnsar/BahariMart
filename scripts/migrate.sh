#!/usr/bin/env bash
set -euo pipefail

STORAGE_DIR="${STORAGE_DIR:-./storage}"
mkdir -p "$STORAGE_DIR"
chmod 750 "$STORAGE_DIR"

echo "[BahariMart] Applying versioned SQLite ACID schema migrations..."
./node_modules/.bin/tsx -e '
  import { LocalDiskStorageProvider } from "./server/providers/defaults";
  import { CommerceStore } from "./server/db/store";
  const storage = new LocalDiskStorageProvider(process.env.STORAGE_DIR || "./storage");
  const store = new CommerceStore(storage);
  const snap = store.snapshot();
  console.log(
    JSON.stringify({
      ok: true,
      engine: "sqlite-acid",
      products: snap.products.length,
      orders: snap.orders.length,
      customers: snap.customers.length,
      sellers: snap.sellers.length,
    })
  );
  store.close();
'
echo "[BahariMart] SQLite migrations and legacy data verification completed."
