// Kirim backup database lewat email.
//
//   node scripts/backup-email.mjs          → cek jadwal; kirim kalau sudah waktunya (dipasang di cron tiap jam)
//   node scripts/backup-email.mjs --now    → kirim sekarang (abaikan jadwal)
//
// Konfigurasi penerima & jadwal: aplikasi → Pengaturan → Backup Data.
// Env (.env.local): DATABASE_URL, SENDGRID_API_KEY, EMAIL_FROM, EMAIL_FROM_NAME,
//                   DATA_ENCRYPTION_KEY, NEXT_PUBLIC_APP_URL, [BACKUP_DIR]

import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { getConfig, isDue, loadEnv, runBackupEmail } from "./lib/backup-core.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv(root);

const manual = process.argv.includes("--now");
const ts = () => new Date().toISOString();

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  if (!manual) {
    const cfg = await getConfig(client);
    const d = isDue(cfg);
    if (!d.due) {
      console.log(`[${ts()}] backup-email: lewati — ${d.why}`);
      process.exit(0);
    }
  }
  const r = await runBackupEmail(client, { root, manual });
  console.log(
    `[${ts()}] backup-email: [OK] ${r.file} (${Math.round(r.size / 1024)} KB, ${r.attached ? "terlampir" : "link saja"}) → ${r.sent} penerima` +
      (r.failed.length ? `; gagal: ${r.failed.join("; ")}` : "")
  );
} catch (e) {
  console.error(`[${ts()}] backup-email: [GAGAL] ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
