import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { PageHelp, Hint } from "@/components/page-help";
import { Power, PowerOff, Save, Trash2 } from "lucide-react";
import { getSession } from "@/lib/session";
import { queryOne, query } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import type { FormatProfile } from "@/lib/types";
import {
  updateProfileConfigAction,
  toggleProfileStatusAction,
  deleteProfileAction,
} from "../actions";

export const dynamic = "force-dynamic";

type UploadHistory = {
  id: number;
  filename: string;
  status: string;
  tx_inserted: number;
  uploaded_at: string;
  branch_name: string;
  bank: string;
  account_number: string;
};

export default async function FormatProfileDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { err?: string; msg?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const profileId = Number(params.id);
  if (isNaN(profileId)) notFound();

  const profile = await queryOne<FormatProfile>(
    `SELECT * FROM format_profiles WHERE id = $1`, [profileId]
  );
  if (!profile) notFound();

  const history = await query<UploadHistory>(
    `SELECT u.id, u.filename, u.status, u.tx_inserted, u.uploaded_at,
            b.name AS branch_name, a.bank, a.account_number
       FROM uploads u
       JOIN accounts a ON a.id = u.account_id
       JOIN branches b ON b.id = u.branch_id
      WHERE u.format_profile_id = $1
      ORDER BY u.uploaded_at DESC
      LIMIT 20`,
    [profileId]
  );

  return (
    <>
      <div className="mb-4">
        <Link href="/format-profiles" className="btn btn-outline btn-sm">
          ← Kembali ke daftar format
        </Link>
      </div>

      <Topbar
        title={`Format — ${profile.name}`}
        role={session.role}
        subtitle={
          `${profile.bank_hint ?? "Bank tidak diketahui"} · dibuat oleh ${profile.created_by === "llm" ? "AI" : profile.created_by === "manual" ? "admin" : "sistem"} · ${profile.status === "active" ? "aktif" : profile.status === "pending_review" ? "perlu ditinjau" : "nonaktif"}`
        }
      />

      <PageHelp
        intro={
          <>
            Pengaturan teknis cara sistem membaca file mutasi bank ini. <b>Umumnya tidak perlu diubah.</b>{" "}
            Jika hasil baca salah, cara paling aman adalah klik <b>Nonaktifkan</b> lalu upload ulang file-nya agar dipelajari ulang oleh AI.
          </>
        }
        tips={[
          <>Bagian &ldquo;Pola pengenal&rdquo; dan &ldquo;Konfigurasi&rdquo; hanya untuk admin teknis. Kesalahan kecil bisa membuat file bank ini gagal dibaca.</>,
          <>Salin isi konfigurasi ke catatan terpisah sebelum mengubahnya, supaya bisa dikembalikan.</>,
        ]}
      />

      {searchParams.err && (
        <div className="card bg-red-50 border-red-200 mb-4">
          <p className="text-[12px] text-bad-2">{searchParams.err}</p>
        </div>
      )}
      {searchParams.msg && (
        <div className="card bg-green-50 border-green-200 mb-4">
          <p className="text-[12px] text-good">{searchParams.msg}</p>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div className="stat-card">
          <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1">Dipakai upload</div>
          <div className="text-[20px] font-bold">{profile.upload_count}</div>
        </div>
        <div className="stat-card">
          <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1">Berhasil</div>
          <div className="text-[20px] font-bold text-good">{profile.success_count}</div>
        </div>
        <div className="stat-card">
          <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1">Gagal</div>
          <div className="text-[20px] font-bold text-bad-2">{profile.fail_count}</div>
        </div>
        <div className="stat-card">
          <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1">Biaya AI</div>
          <div className="text-[20px] font-bold">
            ${profile.llm_cost_usd ? parseFloat(profile.llm_cost_usd).toFixed(4) : "0.0000"}
          </div>
          {profile.llm_input_tokens && (
            <div className="text-[10px] text-ink-3">
              sekali saat format dipelajari
            </div>
          )}
        </div>
      </div>

      <form action={updateProfileConfigAction.bind(null, profileId)} className="card mb-4">
        <h3 className="font-semibold text-[15px] text-neutral-900 mb-3">Pengaturan format</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="form-label">Nama</label>
            <input name="name" className="form-input" defaultValue={profile.name} required />
          </div>
          <div>
            <label className="form-label">Nama bank</label>
            <input name="bank_hint" className="form-input" defaultValue={profile.bank_hint ?? ""} />
          </div>
        </div>

        <div className="mt-3">
          <label className="form-label">Pola pengenal file (teknis, 1 per baris)</label>
          <textarea
            name="detect_patterns"
            className="form-textarea font-mono text-[11px]"
            rows={3}
            defaultValue={(profile.detect_patterns ?? []).join("\n")}
            required
          />
          <p className="text-[10px] text-ink-3 mt-1">
            Semua pola harus cocok dengan bagian awal file agar format ini dipakai.
          </p>
        </div>

        <div className="mt-3">
          <label className="form-label">Konfigurasi pembacaan (teknis, format JSON)</label>
          <textarea
            name="config"
            className="form-textarea font-mono text-[10px]"
            rows={20}
            defaultValue={JSON.stringify(profile.config, null, 2)}
            required
          />
          <p className="text-[10px] text-ink-3 mt-1">
            Harus berupa JSON yang valid. Jika ragu, jangan diubah.
          </p>
        </div>

        <div className="mt-3">
          <label className="form-label">Catatan</label>
          <textarea
            name="notes"
            className="form-textarea"
            rows={2}
            defaultValue={profile.notes ?? ""}
          />
        </div>

        <div className="mt-4 flex justify-between items-center">
          <div className="flex gap-2">
            {/* Tombol aksi memakai formAction — form bersarang tidak valid di HTML
                (dulu tombol ini malah menjalankan "Simpan"). */}
            {profile.status === "active" ? (
              <button
                type="submit"
                formAction={toggleProfileStatusAction.bind(null, profileId, "disabled")}
                formNoValidate
                className="btn btn-outline btn-sm"
                data-confirm="Nonaktifkan format ini? File berikutnya dengan bentuk ini akan dipelajari ulang oleh AI."
              >
                <PowerOff className="h-3.5 w-3.5" aria-hidden />Nonaktifkan
              </button>
            ) : (
              <button
                type="submit"
                formAction={toggleProfileStatusAction.bind(null, profileId, "active")}
                formNoValidate
                className="btn btn-success btn-sm"
              >
                <Power className="h-3.5 w-3.5" aria-hidden />Aktifkan
              </button>
            )}
            <button
              type="submit"
              formAction={deleteProfileAction.bind(null, profileId)}
              formNoValidate
              className="btn btn-danger btn-sm"
              data-confirm="Hapus format ini secara permanen? Riwayat upload dan transaksinya tetap aman."
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />Hapus format
            </button>
          </div>
          <button type="submit" className="btn btn-primary"><Save className="h-4 w-4" aria-hidden />Simpan perubahan</button>
        </div>
      </form>

      <div className="card">
        <h3 className="font-semibold text-[15px] text-neutral-900">Riwayat upload dengan format ini</h3>
        <Hint className="mb-3">Upload terakhir yang dibaca memakai format ini.</Hint>
        {history.length === 0 ? (
          <p className="text-[12px] text-ink-3">Belum ada upload yang memakai format ini.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="text-left">Waktu</th>
                  <th className="text-left">Cabang / Rekening</th>
                  <th className="text-left">File</th>
                  <th className="text-center">Status</th>
                  <th className="text-right">Transaksi</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 px-2 text-ink-3">{formatDateTime(h.uploaded_at)}</td>
                    <td className="py-2 px-2">
                      {h.branch_name}<br />
                      <span className="text-[10px] text-ink-3">{h.bank} · {h.account_number}</span>
                    </td>
                    <td className="py-2 px-2 text-ink-2 text-[11px]">{h.filename}</td>
                    <td className="py-2 px-2 text-center">
                      <span className={`chip ${
                        h.status === "success" ? "chip-green" :
                        h.status === "failed" ? "chip-red" : "chip-amber"
                      }`}>{h.status === "success" ? "Tersimpan" : h.status === "failed" ? "Gagal" : h.status === "pending" ? "Perlu ditinjau" : "Diproses"}</span>
                    </td>
                    <td className="py-2 px-2 text-right">{h.tx_inserted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
            document.querySelectorAll('[data-confirm]').forEach(function (btn) {
              btn.addEventListener('click', function (e) {
                if (!window.confirm(btn.dataset.confirm)) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              });
            });
          `,
        }}
      />
    </>
  );
}
