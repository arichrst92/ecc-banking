import { ArrowLeftRight, Pencil, Plus, Trash2 } from "lucide-react";
import { PageHelp, Hint, EmptyState } from "@/components/page-help";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { query } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { getViewMode } from "@/lib/view-mode";
import { LoadingButton } from "@/components/loading-button";
import { upsertRateAction, deleteRateAction } from "./actions";

export const dynamic = "force-dynamic";

type Rate = {
  id: number;
  currency_code: string;
  rate_to_usd: string;
  notes: string | null;
  updated_by_role: string | null;
  updated_at: string;
};

export default async function KursPage({
  searchParams,
}: {
  searchParams: { add?: string; edit?: string; err?: string; msg?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const viewMode = getViewMode();

  const rates = await query<Rate>(
    `SELECT id, currency_code, rate_to_usd::TEXT, notes, updated_by_role, updated_at
       FROM exchange_rates
       ORDER BY currency_code = 'USD' DESC, currency_code ASC`
  );

  const showForm = searchParams.add === "1" || !!searchParams.edit;
  const editing = searchParams.edit
    ? rates.find((r) => r.currency_code === searchParams.edit?.toUpperCase())
    : null;
  const isEdit = !!editing;

  return (
    <>
      <Topbar
        title="Pengaturan Kurs"
        role={session.role}
        subtitle={`${rates.length} mata uang terdaftar. Kurs diperbarui manual oleh admin.`}
        viewMode={viewMode}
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

      <PageHelp
        intro={
          <>
            Kurs dipakai untuk <b>mengubah tampilan</b> angka ke mata uang lain — misalnya tombol <b>USD</b> di Dashboard/Laporan,
            atau pilihan mata uang di Laporan Fiskal. Data asli tetap tersimpan dalam mata uang rekening, tidak berubah.
          </>
        }
        steps={[
          <>Klik <b>Tambah mata uang</b> untuk mata uang rekening yang belum ada (mis. MYR, SGD).</>,
          <>Isi kurs dalam bentuk <b>1 USD = berapa</b> mata uang tersebut. Contoh: IDR 15800 artinya 1 USD = Rp 15.800.</>,
          <>Perbarui kurs secara berkala lewat tombol <b>Ubah</b> supaya konversi tetap akurat.</>,
        ]}
        terms={[
          { term: "1 USD =", desc: "berapa unit mata uang itu setara dengan 1 Dolar Amerika." },
          { term: "1 unit = USD", desc: "kebalikannya: 1 unit mata uang itu bernilai berapa Dolar." },
          { term: "Dasar (USD)", desc: "mata uang patokan; nilainya selalu 1 dan tidak bisa dihapus." },
        ]}
        tips={[<>Contoh: dengan kurs IDR 15800, saldo Rp 50.000.000 tampil sebagai $3.164,56 saat tampilan USD aktif.</>]}
      />

      {!showForm && (
        <div className="mb-4 flex justify-end">
          <Link href="/kurs?add=1" className="btn btn-gold"><Plus className="h-4 w-4" aria-hidden />Tambah mata uang</Link>
        </div>
      )}

      {showForm && (
        <div className="card mb-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-[14px]">
              {isEdit ? `Ubah kurs ${editing!.currency_code}` : "Tambah mata uang baru"}
            </h2>
            <Link href="/kurs" className="btn btn-outline btn-sm">Batal</Link>
          </div>

          <form action={upsertRateAction} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="form-label">Kode mata uang (3 huruf)</label>
              <input
                name="currency_code"
                className="form-input uppercase tracking-wider font-mono"
                defaultValue={editing?.currency_code ?? ""}
                placeholder="IDR / MYR / USD"
                pattern="[A-Za-z]{3}"
                maxLength={3}
                required
                readOnly={isEdit}
              />
              {isEdit && (
                <p className="text-[11px] text-ink-3 mt-1">Kode tidak bisa diubah. Hapus lalu tambah baru bila salah.</p>
              )}
            </div>
            <div>
              <label className="form-label">Kurs: 1 USD = …</label>
              <input
                name="rate_to_usd"
                type="number"
                step="0.000001"
                min={0.000001}
                className="form-input"
                defaultValue={editing?.rate_to_usd ?? ""}
                placeholder="Mis. 15800 untuk IDR"
                required
              />
              <p className="text-[10px] text-ink-3 mt-1">
                Berapa unit mata uang ini untuk 1 Dolar. Untuk USD isi 1.
              </p>
            </div>
            <div>
              <label className="form-label">Catatan</label>
              <input
                name="notes"
                className="form-input"
                defaultValue={editing?.notes ?? ""}
                placeholder="Mis. Rupiah Indonesia · sumber BI rate 13 Mei 2026"
              />
            </div>
            <div className="md:col-span-3 flex justify-end gap-2 pt-2">
              <Link href="/kurs" className="btn btn-outline">Batal</Link>
              <LoadingButton variant="primary" loadingText="Menyimpan...">
                {isEdit ? "Simpan kurs" : "Tambah mata uang"}
              </LoadingButton>
            </div>
          </form>
        </div>
      )}

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th className="text-left">Mata Uang</th>
                <th className="text-right">1 USD =</th>
                <th className="text-right">1 unit = USD</th>
                <th className="text-left">Catatan</th>
                <th className="text-left">Terakhir diubah</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => {
                const rate = parseFloat(r.rate_to_usd);
                const reciprocal = rate > 0 ? 1 / rate : 0;
                const isBase = r.currency_code === "USD";
                return (
                  <tr key={r.id}>
                    <td className="py-2.5 px-2">
                      <span className="font-mono font-semibold text-navy">{r.currency_code}</span>
                      {isBase && (
                        <span className="ml-2 chip chip-navy">Dasar</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono">
                      {rate.toLocaleString("en-US", {
                        maximumFractionDigits: 6,
                      })}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-ink-3 text-[11px]">
                      ${reciprocal.toLocaleString("en-US", { maximumFractionDigits: 8 })}
                    </td>
                    <td className="py-2.5 px-2 text-ink-2 text-[11px]">
                      {r.notes ?? "—"}
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-ink-3">
                      {formatDateTime(r.updated_at)}
                      {r.updated_by_role && (
                        <div className="text-[10px]">oleh {r.updated_by_role === "global" ? "Global Admin" : r.updated_by_role}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/kurs?edit=${r.currency_code}`}
                          className="btn btn-outline btn-sm"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden />Ubah
                        </Link>
                        {!isBase && (
                          <form
                            action={deleteRateAction.bind(null, r.currency_code)}
                            className="inline"
                          >
                            <LoadingButton
                              variant="danger"
                              size="sm"
                              loadingText="Menghapus..."
                              confirm={`Hapus kurs ${r.currency_code}?\n\nRekening bermata uang ini tidak bisa dikonversi ke USD sampai kursnya diisi lagi.`}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />Hapus
                            </LoadingButton>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {rates.length === 0 && (
          <EmptyState icon={<ArrowLeftRight className="h-6 w-6" aria-hidden />} title="Belum ada kurs">
            Klik <b>Tambah mata uang</b> untuk mengisi kurs pertama (mulai dari USD = 1).
          </EmptyState>
        )}
      </div>
    </>
  );
}
