// Buka file backup terenkripsi (.dump.enc) dari email → file .dump siap di-restore.
//
//   node scripts/decrypt-backup.mjs ecc-finance-20261130-020000.dump.enc
//   → menghasilkan ecc-finance-20261130-020000.dump
//
// Butuh DATA_ENCRYPTION_KEY yang SAMA dengan saat backup dibuat
// (dibaca dari .env.local atau env shell: DATA_ENCRYPTION_KEY="..." node scripts/decrypt-backup.mjs …).
//
// Restore ke database BARU (aman, tidak menimpa data yang berjalan):
//   createdb ecc_finance_restore
//   pg_restore --no-owner --no-privileges -d ecc_finance_restore ecc-finance-20261130-020000.dump

import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decryptFile, loadEnv } from "./lib/backup-core.mjs";

loadEnv(join(dirname(fileURLToPath(import.meta.url)), ".."));

const src = process.argv[2];
if (!src) {
  console.error("Pemakaian: node scripts/decrypt-backup.mjs <file.dump.enc> [output.dump]");
  process.exit(1);
}
const out = process.argv[3] || src.replace(/\.enc$/, "") || `${src}.dump`;

try {
  await decryptFile(resolve(src), resolve(out));
  console.log(`[OK] Berhasil dibuka → ${out}`);
  console.log(`\nRestore ke database baru (tidak menimpa yang berjalan):`);
  console.log(`  createdb ecc_finance_restore`);
  console.log(`  pg_restore --no-owner --no-privileges -d ecc_finance_restore ${out}`);
} catch (e) {
  console.error(`[GAGAL] ${e?.message ?? e}`);
  process.exit(1);
}
