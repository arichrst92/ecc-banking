// Sisi aplikasi untuk fitur backup → email (mesinnya di scripts/lib/backup-core.mjs).

import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

export function backupDir(): string {
  if (process.env.BACKUP_DIR) return process.env.BACKUP_DIR;
  return existsSync("/var/backups/ecc-finance") ? "/var/backups/ecc-finance" : join(process.cwd(), "backups");
}

export const isSafeBackupName = (n: string) => /^ecc-finance-\d{8}-\d{6}\.dump\.enc$/.test(n);

const secret = () => process.env.BACKUP_LINK_SECRET || process.env.SESSION_SECRET || "dev-backup-secret";
const sign = (body: string) => createHmac("sha256", secret()).update(`backup:${body}`).digest("base64url");

/** Verifikasi token link unduh dari email → nama file, atau null kalau tidak valid / kedaluwarsa. */
export function verifyDownloadToken(token: string): string | null {
  const [body, sig] = String(token).split(".");
  if (!body || !sig) return null;
  const a = Buffer.from(sign(body));
  const b = Buffer.from(sig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { f: string; exp: number };
    if (!isSafeBackupName(p.f) || !Number.isFinite(p.exp) || p.exp < Date.now() / 1000) return null;
    return p.f;
  } catch {
    return null;
  }
}

export async function listBackups(): Promise<{ name: string; size: number; createdAt: string }[]> {
  const dir = backupDir();
  if (!existsSync(dir)) return [];
  const names = (await readdir(dir)).filter(isSafeBackupName);
  const rows = await Promise.all(
    names.map(async (name) => {
      const st = await stat(join(dir, name));
      return { name, size: st.size, createdAt: st.mtime.toISOString() };
    })
  );
  return rows.sort((x, y) => y.createdAt.localeCompare(x.createdAt));
}

export type BackupEmailConfig = {
  is_enabled: boolean;
  recipients: string[];
  frequency: "daily" | "weekly" | "monthly";
  day_of_week: number;
  day_of_month: number;
  hour: number;
  link_valid_days: number;
  last_sent_at: string | null;
  last_status: string | null;
  last_error: string | null;
  last_file: string | null;
};
