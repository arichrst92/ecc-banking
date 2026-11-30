import { execFile } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { redirect } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, Download, Mail, ShieldCheck, XCircle } from "lucide-react";
import { Topbar } from "@/components/topbar";
import { PageHelp } from "@/components/page-help";
import { LoadingButton } from "@/components/loading-button";
import { getSession } from "@/lib/session";
import { queryOne } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { backupDir, listBackups, type BackupEmailConfig } from "@/lib/backup";
import { saveBackupConfigAction, sendBackupNowAction } from "./actions";

export const dynamic = "force-dynamic";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

function pgDumpVersion(): Promise<string | null> {
  return new Promise((res) =>
    execFile(process.env.PG_DUMP_BIN || "pg_dump", ["--version"], { timeout: 5000 }, (err, out) => res(err ? null : out.trim()))
  );
}
const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default async function BackupPage({ searchParams }: { searchParams: { err?: string; msg?: string } }) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  await queryOne(`INSERT INTO backup_email_config (id) VALUES ('global') ON CONFLICT (id) DO NOTHING`);
  const cfg = (await queryOne<BackupEmailConfig>(`SELECT * FROM backup_email_config WHERE id = 'global'`))!;
  const [pgDump, files, dirOk] = await Promise.all([
    pgDumpVersion(),
    listBackups().catch(() => []),
    (async () => {
      const dir = backupDir();
      try {
        await access(dir, constants.W_OK);
        return true;
      } catch {
        // folder belum ada → coba cek induknya bisa ditulis
        return access(dir.replace(/\/[^/]+$/, "") || "/", constants.W_OK).then(() => true, () => false);
      }
    })(),
  ]);

  const checks = [
    { ok: !!process.env.SENDGRID_API_KEY, label: "SendGrid (SENDGRID_API_KEY)", hint: "Salin dari .env ecc-core-platform ke .env.local server ini." },
    { ok: !!process.env.EMAIL_FROM, label: `Pengirim: ${process.env.EMAIL_FROM_NAME ?? "—"} <${process.env.EMAIL_FROM ?? "belum diisi"}>`, hint: "EMAIL_FROM & EMAIL_FROM_NAME — sama dengan ecc-core-platform." },
    { ok: (process.env.DATA_ENCRYPTION_KEY ?? "").trim().length >= 16, label: "Kunci enkripsi (DATA_ENCRYPTION_KEY)", hint: "Buat: openssl rand -base64 48 — simpan salinannya di luar server." },
    { ok: !!pgDump, label: pgDump ?? "pg_dump (postgresql-client)", hint: "Pasang: sudo apt install postgresql-client" },
    { ok: dirOk, label: `Folder backup: ${backupDir()}`, hint: "Folder harus bisa ditulis oleh user aplikasi (ecc)." },
  ];
  const ready = checks.every((c) => c.ok);

  const status =
    cfg.last_status === "SUCCESS"
      ? { icon: <CheckCircle2 className="h-5 w-5 text-green-600" />, text: "Terkirim", cls: "text-green-700" }
      : cfg.last_status === "FAILED"
      ? { icon: <XCircle className="h-5 w-5 text-red-600" />, text: "Gagal", cls: "text-red-700" }
      : cfg.last_status === "RUNNING"
      ? { icon: <Clock className="h-5 w-5 text-amber-600" />, text: "Sedang diproses…", cls: "text-amber-700" }
      : { icon: <Clock className="h-5 w-5 text-neutral-400" />, text: "Belum pernah dikirim", cls: "text-neutral-600" };

  const jadwal = !cfg.is_enabled
    ? "Kirim otomatis nonaktif"
    : cfg.frequency === "daily"
    ? `Setiap hari, jam ${String(cfg.hour).padStart(2, "0")}.00 WIB`
    : cfg.frequency === "weekly"
    ? `Setiap ${HARI[cfg.day_of_week]}, jam ${String(cfg.hour).padStart(2, "0")}.00 WIB`
    : `Setiap tanggal ${cfg.day_of_month}, jam ${String(cfg.hour).padStart(2, "0")}.00 WIB`;

  return (
    <div className="mx-auto max-w-4xl">
      <Topbar title="Backup Data" role={session.role} subtitle="Salinan database dikirim ke email pengurus — cadangan di luar server bila server bermasalah." />

      <PageHelp
        intro={
          <>
            Sistem membuat <b>salinan seluruh data</b> secara otomatis dan mengirimkannya ke email yang Anda daftarkan.
            File salinan terkunci (terenkripsi), jadi aman meskipun email diteruskan.
          </>
        }
        steps={[
          <>Isi alamat email penerima (boleh lebih dari satu) dan pilih jadwal: harian, mingguan, atau bulanan.</>,
          <>Centang <b>Kirim backup otomatis sesuai jadwal</b>, lalu klik <b>Simpan pengaturan</b>.</>,
          <>Klik <b>Kirim backup sekarang</b> untuk mencoba — periksa kotak masuk (dan folder spam) penerima.</>,
        ]}
        tips={[
          <>Simpan email backup di tempat aman. Pemulihan data dilakukan oleh admin teknis (lihat panduan di bagian bawah).</>,
          <>Jika status terakhir <b>Gagal</b>, hubungi admin teknis — biasanya pengaturan email server belum lengkap.</>,
        ]}
      />

      {searchParams.err && (
        <div className="mb-4 flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {searchParams.err}
        </div>
      )}
      {searchParams.msg && (
        <div className="mb-4 flex gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {searchParams.msg}
        </div>
      )}

      {/* Status terakhir */}
      <section className="card mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {status.icon}
          <div>
            <div className={`font-semibold ${status.cls}`}>{status.text}</div>
            <div className="text-sm text-neutral-500">
              {cfg.last_sent_at ? `Terakhir: ${formatDateTime(cfg.last_sent_at)}` : "—"}
              {cfg.last_file ? ` · ${cfg.last_file}` : ""}
            </div>
            <div className="text-sm text-neutral-500">{jadwal}</div>
            {cfg.last_error && <div className="mt-1 text-sm text-red-600">{cfg.last_error}</div>}
          </div>
        </div>
        <form action={sendBackupNowAction}>
          <LoadingButton
            variant="primary"
            loadingText="Memulai…"
            disabled={!ready || cfg.recipients.length === 0}
            confirm={`Buat backup sekarang dan kirim ke ${cfg.recipients.length} penerima?`}
          >
            <Mail className="h-4 w-4" /> Kirim backup sekarang
          </LoadingButton>
        </form>
      </section>

      {/* Kesiapan server */}
      <section className="card mb-4">
        <h2 className="mb-1 text-base font-semibold text-neutral-900">Kesiapan server</h2>
        <p className="mb-3 text-sm text-neutral-500">
          Pengaturan email memakai akun SendGrid yang sama dengan ecc-core-platform. Isi di file <code>.env.local</code> server ini, lalu restart aplikasi.
        </p>
        <ul className="space-y-2">
          {checks.map((c) => (
            <li key={c.label} className="flex items-start gap-2 text-sm">
              {c.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />}
              <div>
                <div className={c.ok ? "text-neutral-800" : "font-medium text-neutral-900"}>{c.label}</div>
                {!c.ok && <div className="text-xs text-neutral-500">{c.hint}</div>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Pengaturan */}
      <form action={saveBackupConfigAction} className="card mb-4 space-y-4">
        <h2 className="text-base font-semibold text-neutral-900">Penerima & jadwal</h2>

        <label className="flex items-center gap-3">
          <input type="checkbox" name="is_enabled" defaultChecked={cfg.is_enabled} className="h-4 w-4 accent-brand-500" />
          <span className="text-sm font-medium text-neutral-800">Kirim backup otomatis sesuai jadwal</span>
        </label>

        <label className="block">
          <span className="form-label">Email penerima</span>
          <textarea
            name="recipients"
            rows={3}
            className="form-textarea"
            defaultValue={cfg.recipients.join("\n")}
            placeholder={"bendahara@eccchurch.global\nketua@eccchurch.global"}
          />
          <span className="mt-1 block text-xs text-neutral-500">Satu email per baris (maks. 10). Sebaiknya pengurus inti saja.</span>
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="form-label">Seberapa sering</span>
            <select name="frequency" id="bk-freq" className="form-select" defaultValue={cfg.frequency}>
              <option value="daily">Setiap hari</option>
              <option value="weekly">Setiap minggu</option>
              <option value="monthly">Setiap bulan</option>
            </select>
          </label>
          <label className="block" data-freq="weekly">
            <span className="form-label">Hari</span>
            <select name="day_of_week" className="form-select" defaultValue={cfg.day_of_week}>
              {HARI.map((h, i) => <option key={h} value={i}>{h}</option>)}
            </select>
          </label>
          <label className="block" data-freq="monthly">
            <span className="form-label">Tanggal</span>
            <select name="day_of_month" className="form-select" defaultValue={cfg.day_of_month}>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="form-label">Jam (WIB)</span>
            <select name="hour" className="form-select" defaultValue={cfg.hour}>
              {Array.from({ length: 24 }, (_, i) => i).map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}.00</option>)}
            </select>
          </label>
          <label className="block">
            <span className="form-label">Link unduh berlaku</span>
            <select name="link_valid_days" className="form-select" defaultValue={cfg.link_valid_days}>
              {[3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} hari</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs text-neutral-500">
          File backup terenkripsi ikut <b>dilampirkan</b> di email (bila ≤ 15 MB) dan ada link unduh cadangan. Backup di server disimpan 60 hari.
        </p>
        <div className="flex justify-end">
          <LoadingButton variant="primary" loadingText="Menyimpan…">Simpan pengaturan</LoadingButton>
        </div>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var s=document.getElementById('bk-freq');function f(){document.querySelectorAll('[data-freq]').forEach(function(el){el.style.display=el.getAttribute('data-freq')===s.value?'':'none';});}s.addEventListener('change',f);f();})();`,
          }}
        />
      </form>

      {/* Daftar file */}
      <section className="card mb-4">
        <h2 className="mb-3 text-base font-semibold text-neutral-900">File backup di server</h2>
        {files.length === 0 ? (
          <p className="text-sm text-neutral-500">Belum ada file backup terenkripsi.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {files.slice(0, 20).map((f) => (
              <li key={f.name} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <div className="font-mono text-neutral-800">{f.name}</div>
                  <div className="text-xs text-neutral-500">{formatDateTime(f.createdAt)} · {fmtSize(f.size)}</div>
                </div>
                <a href={`/backup/file/${f.name}`} className="btn btn-outline btn-sm">
                  <Download className="h-3.5 w-3.5" /> Unduh
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Cara membuka */}
      <details className="card">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-neutral-900 [&::-webkit-details-marker]:hidden">
          <ShieldCheck className="h-4 w-4 text-brand-500" /> Cara membuka & memulihkan backup
        </summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-neutral-700">
          <li>Simpan file <code>.dump.enc</code> dari email di tempat aman.</li>
          <li>
            Buka enkripsinya (butuh <code>DATA_ENCRYPTION_KEY</code> yang sama):{" "}
            <code>node scripts/decrypt-backup.mjs ecc-finance-YYYYMMDD-HHMMSS.dump.enc</code>
          </li>
          <li>
            Pulihkan ke database <b>baru</b> dulu untuk dicek:{" "}
            <code>createdb ecc_finance_restore &amp;&amp; pg_restore --no-owner --no-privileges -d ecc_finance_restore file.dump</code>
          </li>
          <li>Kalau isinya benar, arahkan <code>DATABASE_URL</code> ke database itu (atau salin tabel yang dibutuhkan).</li>
        </ol>
        <p className="mt-3 text-xs text-red-600">Tanpa kunci DATA_ENCRYPTION_KEY, file backup tidak bisa dibuka — simpan kunci itu di password manager pengurus.</p>
      </details>
    </div>
  );
}
