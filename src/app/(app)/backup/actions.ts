"use server";

import { spawn } from "node:child_process";
import { join } from "node:path";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, queryOne } from "@/lib/db";
import { requireGlobal } from "@/lib/session";
import { logAudit } from "@/lib/audit";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const Schema = z.object({
  is_enabled: z.boolean(),
  frequency: z.enum(["daily", "weekly", "monthly"]),
  day_of_week: z.coerce.number().int().min(0).max(6),
  day_of_month: z.coerce.number().int().min(1).max(28),
  hour: z.coerce.number().int().min(0).max(23),
  link_valid_days: z.coerce.number().int().min(1).max(30),
});

export async function saveBackupConfigAction(formData: FormData) {
  const session = await requireGlobal();

  const recipients = Array.from(
    new Set(
      String(formData.get("recipients") ?? "")
        .split(/[\s,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    )
  );
  const bad = recipients.filter((r) => !EMAIL.test(r));
  if (bad.length) redirect(`/backup?err=${encodeURIComponent(`Alamat email tidak valid: ${bad.join(", ")}`)}`);
  if (recipients.length > 10) redirect(`/backup?err=${encodeURIComponent("Maksimal 10 penerima.")}`);

  const parsed = Schema.safeParse({
    is_enabled: formData.get("is_enabled") === "on",
    frequency: formData.get("frequency"),
    day_of_week: formData.get("day_of_week") ?? 1,
    day_of_month: formData.get("day_of_month") ?? 1,
    hour: formData.get("hour"),
    link_valid_days: formData.get("link_valid_days"),
  });
  if (!parsed.success) redirect(`/backup?err=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Input tidak valid")}`);
  const d = parsed.data;
  if (d.is_enabled && recipients.length === 0) {
    redirect(`/backup?err=${encodeURIComponent("Isi minimal satu email penerima sebelum mengaktifkan kirim otomatis.")}`);
  }

  await db.query(
    `INSERT INTO backup_email_config (id, is_enabled, recipients, frequency, day_of_week, day_of_month, hour, link_valid_days, updated_at)
     VALUES ('global', $1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (id) DO UPDATE SET
       is_enabled = EXCLUDED.is_enabled, recipients = EXCLUDED.recipients, frequency = EXCLUDED.frequency,
       day_of_week = EXCLUDED.day_of_week, day_of_month = EXCLUDED.day_of_month, hour = EXCLUDED.hour,
       link_valid_days = EXCLUDED.link_valid_days, updated_at = NOW()`,
    [d.is_enabled, recipients, d.frequency, d.day_of_week, d.day_of_month, d.hour, d.link_valid_days]
  );
  await logAudit(session, "update_backup_email", { target_table: "backup_email_config", details: { ...d, recipients } });

  revalidatePath("/backup");
  redirect(`/backup?msg=${encodeURIComponent("Pengaturan backup disimpan")}`);
}

/** Jalankan backup + kirim email sekarang (proses terpisah, tidak menahan halaman). */
export async function sendBackupNowAction() {
  const session = await requireGlobal();

  const cfg = await queryOne<{ recipients: string[]; last_status: string | null; updated_at: string }>(
    `SELECT recipients, last_status, updated_at FROM backup_email_config WHERE id = 'global'`
  );
  if (!cfg?.recipients?.length) redirect(`/backup?err=${encodeURIComponent("Isi & simpan email penerima dulu.")}`);
  if (cfg.last_status === "RUNNING" && Date.now() - new Date(cfg.updated_at).getTime() < 30 * 60_000) {
    redirect(`/backup?err=${encodeURIComponent("Backup sedang dibuat. Tunggu sebentar lalu muat ulang halaman.")}`);
  }

  await db.query(`UPDATE backup_email_config SET last_status='RUNNING', last_error=NULL, updated_at=NOW() WHERE id='global'`);
  const child = spawn(process.execPath, [join(process.cwd(), "scripts", "backup-email.mjs"), "--now"], {
    cwd: process.cwd(),
    env: process.env,
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  await logAudit(session, "send_backup_email_now", { target_table: "backup_email_config" });
  revalidatePath("/backup");
  redirect(`/backup?msg=${encodeURIComponent("Backup sedang dibuat & dikirim. Muat ulang halaman ini dalam 1 menit untuk melihat hasilnya.")}`);
}
