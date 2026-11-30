// Mesin backup → email untuk ECC Global Finance.
// Pola sama dengan ecc-core-platform (apps/core-api/src/lib/backup-email.ts,
// db-backup.ts, crypto-at-rest.ts):
//   - pg_dump --format=custom  → dienkripsi AES-256-GCM (format "ECCENC1") dengan
//     DATA_ENCRYPTION_KEY → disimpan di BACKUP_DIR
//   - dikirim lewat SendGrid (SENDGRID_API_KEY, EMAIL_FROM, EMAIL_FROM_NAME):
//     file terlampir (kalau ≤ 15 MB) + link unduh bertanda tangan
//   - konfigurasi penerima & jadwal di tabel backup_email_config (halaman Pengaturan → Backup)
//
// Dipakai oleh scripts/backup-email.mjs (cron tiap jam) dan tombol "Kirim sekarang".

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, readFileSync } from "node:fs";
import { mkdir, open, readdir, readFile, stat, unlink } from "node:fs/promises";
import { finished, pipeline } from "node:stream/promises";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { join } from "node:path";

// ── env ────────────────────────────────────────────────────────────────
export function loadEnv(root) {
  const envPath = join(root, ".env.local");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

export function backupDir(root) {
  if (process.env.BACKUP_DIR) return process.env.BACKUP_DIR;
  return existsSync("/var/backups/ecc-finance") ? "/var/backups/ecc-finance" : join(root, "backups");
}

// ── enkripsi (identik dengan ecc-core-platform crypto-at-rest.ts) ──────
const ALGO = "aes-256-gcm";
export const FILE_MAGIC = Buffer.from("ECCENC1\n");
const IV_LEN = 12;
const TAG_LEN = 16;

export function encryptionKey() {
  const raw = process.env.DATA_ENCRYPTION_KEY?.trim();
  return raw && raw.length >= 16 ? createHash("sha256").update(raw).digest() : null;
}

export async function encryptFile(src, dest) {
  const key = encryptionKey();
  if (!key) throw new Error("DATA_ENCRYPTION_KEY belum di-set.");
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, key, iv);
  const out = createWriteStream(dest, { mode: 0o600 });
  const done = finished(out);
  const write = async (b) => {
    if (b.length && !out.write(b)) await once(out, "drain");
  };
  try {
    await write(Buffer.concat([FILE_MAGIC, iv]));
    for await (const chunk of createReadStream(src)) await write(cipher.update(chunk));
    await write(cipher.final());
    await write(cipher.getAuthTag());
    out.end();
    await done;
  } catch (e) {
    out.destroy();
    throw e;
  }
}

export async function decryptFile(src, dest) {
  const key = encryptionKey();
  if (!key) throw new Error("DATA_ENCRYPTION_KEY belum di-set — backup terenkripsi tidak bisa dibuka.");
  const { size } = await stat(src);
  const headerLen = FILE_MAGIC.length + IV_LEN;
  if (size < headerLen + TAG_LEN) throw new Error("File backup terenkripsi rusak (terlalu kecil).");
  const fh = await open(src, "r");
  const magic = Buffer.alloc(FILE_MAGIC.length);
  const iv = Buffer.alloc(IV_LEN);
  const tag = Buffer.alloc(TAG_LEN);
  try {
    await fh.read(magic, 0, magic.length, 0);
    if (!magic.equals(FILE_MAGIC)) throw new Error("Bukan file backup terenkripsi ECC (header ECCENC1 tidak ada).");
    await fh.read(iv, 0, IV_LEN, FILE_MAGIC.length);
    await fh.read(tag, 0, TAG_LEN, size - TAG_LEN);
  } finally {
    await fh.close();
  }
  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  await pipeline(
    createReadStream(src, { start: headerLen, end: size - TAG_LEN - 1 }),
    decipher,
    createWriteStream(dest, { mode: 0o600 })
  ).catch((e) => {
    throw new Error(`Gagal membuka backup (kunci salah atau file rusak): ${e?.message ?? e}`);
  });
}

// ── link unduh bertanda tangan ─────────────────────────────────────────
const linkSecret = () => process.env.BACKUP_LINK_SECRET || process.env.SESSION_SECRET || "dev-backup-secret";
const sign = (body) => createHmac("sha256", linkSecret()).update(`backup:${body}`).digest("base64url");

export function createDownloadToken(file, validDays) {
  const body = Buffer.from(JSON.stringify({ f: file, exp: Math.floor(Date.now() / 1000) + validDays * 86400 })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export const isSafeBackupName = (n) => /^ecc-finance-\d{8}-\d{6}\.dump\.enc$/.test(n);

// ── waktu WIB & jadwal ─────────────────────────────────────────────────
export function wib(now = new Date()) {
  const w = new Date(now.getTime() + 7 * 3600_000);
  const y = w.getUTCFullYear(), m = w.getUTCMonth() + 1, d = w.getUTCDate();
  const pad = (n) => String(n).padStart(2, "0");
  // ISO week (Senin awal minggu)
  const t = new Date(Date.UTC(y, m - 1, d));
  const dayNr = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - dayNr + 3);
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((t - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return {
    y, m, d, hour: w.getUTCHours(), dow: w.getUTCDay(),
    date: `${y}-${pad(m)}-${pad(d)}`,
    week: `${t.getUTCFullYear()}-W${pad(week)}`,
    month: `${y}-${pad(m)}`,
    stamp: `${y}${pad(m)}${pad(d)}-${pad(w.getUTCHours())}${pad(w.getUTCMinutes())}${pad(w.getUTCSeconds())}`,
    label: w.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
  };
}

export function periodKey(cfg, now = new Date()) {
  const t = wib(now);
  return cfg.frequency === "daily" ? t.date : cfg.frequency === "monthly" ? t.month : t.week;
}

/** Sudah waktunya kirim? (menyusul otomatis kalau server/cron sempat mati) */
export function isDue(cfg, now = new Date()) {
  if (!cfg.is_enabled) return { due: false, why: "nonaktif" };
  const t = wib(now);
  if (cfg.last_period === periodKey(cfg, now)) return { due: false, why: "sudah terkirim periode ini" };
  if (cfg.last_status === "FAILED" && cfg.last_sent_at && now - new Date(cfg.last_sent_at) < 6 * 3600_000)
    return { due: false, why: "gagal < 6 jam lalu, coba lagi nanti" };
  let reached;
  if (cfg.frequency === "daily") reached = t.hour >= cfg.hour;
  else if (cfg.frequency === "monthly") reached = t.d > cfg.day_of_month || (t.d === cfg.day_of_month && t.hour >= cfg.hour);
  else {
    // weekly: minggu ISO dimulai Senin. Hitung posisi hari (Senin=0 … Minggu=6)
    const pos = (t.dow + 6) % 7, target = (cfg.day_of_week + 6) % 7;
    reached = pos > target || (pos === target && t.hour >= cfg.hour);
  }
  return reached ? { due: true } : { due: false, why: "belum jadwalnya" };
}

// ── pg_dump ────────────────────────────────────────────────────────────
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: { ...process.env, PGCONNECT_TIMEOUT: "15" } });
    let err = "";
    child.stderr.on("data", (d) => (err += d.toString()));
    child.on("error", (e) => reject(new Error(`${cmd} tidak bisa dijalankan: ${e.message} (pasang paket postgresql-client)`)));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} gagal (exit ${code}): ${err.trim().slice(-500)}`))));
  });
}

// ── SendGrid (HTTP API, tanpa SDK) ─────────────────────────────────────
async function sendgrid({ to, subject, html, text, attachment }) {
  const key = process.env.SENDGRID_API_KEY;
  if (!key) throw new Error("SENDGRID_API_KEY belum di-set (salin dari .env ecc-core-platform).");
  const base = process.env.SENDGRID_API_BASE || "https://api.sendgrid.com";
  const body = {
    personalizations: [{ to: [{ email: to }] }],
    from: { email: process.env.EMAIL_FROM || "noreply@eccchurch.global", name: process.env.EMAIL_FROM_NAME || "ECC Global Finance" },
    subject,
    content: [
      { type: "text/plain", value: text },
      { type: "text/html", value: html },
    ],
    ...(attachment
      ? { attachments: [{ content: attachment.content.toString("base64"), filename: attachment.filename, type: "application/octet-stream", disposition: "attachment" }] }
      : {}),
  };
  const res = await fetch(`${base}/v3/mail/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`SendGrid ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

function emailHtml({ file, sizeLabel, url, validDays, attached, periodLabel, manual }) {
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;max-width:560px">
  <div style="background:#ea580c;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0">
    <div style="font-size:12px;opacity:.9">ECC Global Finance · Backup</div>
    <div style="font-size:18px;font-weight:bold">Backup database ${manual ? "(kirim manual)" : periodLabel}</div>
  </div>
  <div style="border:1px solid #fed7aa;border-top:0;padding:18px 20px;border-radius:0 0 10px 10px">
    <p>Salinan backup database ECC Global Finance sudah siap. Simpan di <b>luar server</b> (mis. Google Drive / harddisk gereja) sebagai cadangan bila server bermasalah.</p>
    ${attached ? `<p>📎 File backup <b>terlampir</b> di email ini (${sizeLabel}).</p>` : ""}
    <p style="text-align:center;margin:22px 0"><a href="${url}" style="background:#ea580c;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Unduh backup</a></p>
    <ul style="font-size:13px;color:#4b5563;padding-left:18px">
      <li>File: <code>${file}</code> (${sizeLabel})</li>
      <li>Link unduh berlaku <b>${validDays} hari</b>${attached ? " — lampiran tetap bisa dipakai kapan saja" : ""}.</li>
      <li>File <b>terenkripsi (AES-256)</b> — hanya bisa dibuka dengan kunci DATA_ENCRYPTION_KEY yang disimpan pengurus.
          Cara membuka: <code>node scripts/decrypt-backup.mjs ${file}</code> lalu <code>pg_restore</code>.</li>
      <li>Jangan meneruskan email ini ke orang lain.</li>
    </ul>
    <p style="font-size:12px;color:#9ca3af">Dikirim otomatis oleh ECC Global Finance. Atur penerima & jadwal di Pengaturan → Backup Data.</p>
  </div></div>`;
}

const MAX_ATTACH = 15 * 1024 * 1024;
const RETENTION_DAYS = 60;
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export async function getConfig(client) {
  await client.query(`INSERT INTO backup_email_config (id) VALUES ('global') ON CONFLICT (id) DO NOTHING`);
  const { rows } = await client.query(`SELECT * FROM backup_email_config WHERE id = 'global'`);
  return rows[0];
}

/** Buat backup terenkripsi lalu kirim ke semua penerima. */
export async function runBackupEmail(client, { root, manual }) {
  const lock = await client.query(`SELECT pg_try_advisory_lock(4271901) AS ok`);
  if (!lock.rows[0].ok) throw new Error("Pengiriman backup lain sedang berjalan.");
  const cfg = await getConfig(client);
  const now = new Date();
  const t = wib(now);
  let tmp = null;
  try {
    if (!cfg.recipients?.length) throw new Error("Belum ada email penerima.");
    if (!encryptionKey()) throw new Error("DATA_ENCRYPTION_KEY belum di-set — backup tidak dikirim tanpa enkripsi.");
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL belum di-set.");
    await client.query(`UPDATE backup_email_config SET last_status='RUNNING', last_error=NULL, updated_at=NOW() WHERE id='global'`);

    const dir = backupDir(root);
    await mkdir(dir, { recursive: true });
    const file = `ecc-finance-${t.stamp}.dump.enc`;
    const full = join(dir, file);
    tmp = join(dir, `.${file}.tmp`);
    await run(process.env.PG_DUMP_BIN || "pg_dump", ["--format=custom", "--no-owner", "--no-privileges", `--file=${tmp}`, `--dbname=${process.env.DATABASE_URL}`]);
    await encryptFile(tmp, full);
    await unlink(tmp).catch(() => {});
    tmp = null;

    const { size } = await stat(full);
    const attached = size <= MAX_ATTACH;
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
    const url = `${appUrl}/backup-unduh/${createDownloadToken(file, cfg.link_valid_days)}`;
    const periodLabel = cfg.frequency === "monthly" ? `bulan ${t.label.split(" ").slice(1).join(" ")}` : t.label;
    const subject = manual ? "Backup ECC Global Finance (kirim manual)" : `Backup ECC Global Finance — ${periodLabel}`;
    const html = emailHtml({ file, sizeLabel: fmtSize(size), url, validDays: cfg.link_valid_days, attached, periodLabel, manual });
    const text = `Backup database ECC Global Finance (${fmtSize(size)}).${attached ? " File terlampir." : ""} Unduh (berlaku ${cfg.link_valid_days} hari): ${url}`;
    const attachment = attached ? { content: await readFile(full), filename: file } : null;

    const failed = [];
    for (const to of cfg.recipients) {
      await sendgrid({ to, subject, html, text, attachment }).catch((e) => failed.push(`${to} (${e.message})`));
    }
    if (failed.length === cfg.recipients.length) throw new Error(`Email gagal terkirim ke semua penerima: ${failed.join("; ")}`);

    await client.query(
      `UPDATE backup_email_config
          SET last_sent_at = NOW(), last_status = 'SUCCESS', last_error = $1, last_file = $2,
              last_period = CASE WHEN $3 THEN last_period ELSE $4 END, updated_at = NOW()
        WHERE id = 'global'`,
      [failed.length ? `Gagal ke: ${failed.join("; ")}`.slice(0, 1000) : null, file, manual, periodKey(cfg, now)]
    );

    // Bersihkan backup terenkripsi yang lebih tua dari RETENTION_DAYS
    for (const n of (await readdir(dir)).filter(isSafeBackupName)) {
      const st = await stat(join(dir, n)).catch(() => null);
      if (st && now - st.mtime > RETENTION_DAYS * 86400_000) await unlink(join(dir, n)).catch(() => {});
    }
    return { file, size, attached, sent: cfg.recipients.length - failed.length, failed };
  } catch (e) {
    if (tmp) await unlink(tmp).catch(() => {});
    await client.query(
      `UPDATE backup_email_config SET last_status='FAILED', last_error=$1, last_sent_at=NOW(), updated_at=NOW() WHERE id='global'`,
      [String(e?.message ?? e).slice(0, 1000)]
    );
    throw e;
  } finally {
    await client.query(`SELECT pg_advisory_unlock(4271901)`).catch(() => {});
  }
}
