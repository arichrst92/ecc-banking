import { AlertTriangle, KeyRound, ShieldCheck } from "lucide-react";
import { PageHelp, Hint } from "@/components/page-help";
import { redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { query } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { resetCodeAction } from "./actions";

export const dynamic = "force-dynamic";

type CodeRow = {
  scope: "global" | "branch";
  branch_id: number | null;
  branch_name: string | null;
  branch_code: string | null;
  is_placeholder: boolean;
  last_used_at: string | null;
  updated_at: string;
};

export default async function KodeAksesPage({
  searchParams,
}: {
  searchParams: { err?: string; msg?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const codes = await query<CodeRow>(
    `SELECT ac.scope, ac.branch_id, b.name AS branch_name, b.code AS branch_code,
            (ac.code_hash LIKE 'PLACEHOLDER%') AS is_placeholder,
            ac.last_used_at, ac.updated_at
       FROM auth_codes ac
       LEFT JOIN branches b ON b.id = ac.branch_id
      WHERE ac.is_active = true
      ORDER BY ac.scope DESC, b.name`
  );

  const globalCode = codes.find((c) => c.scope === "global");
  const branchCodes = codes.filter((c) => c.scope === "branch");

  return (
    <>
      <Topbar
        title="Kode Akses"
        role={session.role}
        subtitle="Atur kode 8 angka untuk masuk ke aplikasi — satu kode admin pusat dan satu kode per cabang."
      />

      <PageHelp
        intro={
          <>
            Setiap cabang masuk ke aplikasi dengan <b>kode 8 angka</b> masing-masing; admin pusat memakai <b>kode Global</b>.
            Demi keamanan, kode disimpan teracak sehingga <b>tidak bisa dilihat lagi</b> — yang bisa dilakukan hanya membuat kode baru.
          </>
        }
        steps={[
          <>Ketik 8 angka baru di kolom <b>Kode baru</b> pada baris cabang yang ingin diganti.</>,
          <>Klik <b>Ganti kode</b>. Kode lama langsung tidak berlaku dan semua orang yang sedang login dengan kode lama akan keluar.</>,
          <>Kirim kode baru ke pengurus cabang lewat jalur pribadi (WhatsApp/SMS langsung, bukan grup).</>,
        ]}
        terms={[
          { term: "Belum diatur", desc: "cabang belum punya kode asli — wajib dibuatkan agar cabang bisa masuk." },
          { term: "Terakhir dipakai", desc: "waktu terakhir kode tersebut dipakai untuk masuk." },
        ]}
        tips={[
          <>Hindari kode mudah ditebak seperti 12345678 atau tanggal lahir.</>,
          <>Setiap penggantian kode tercatat di log aktivitas.</>,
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

      <div className="card mb-4 bg-amber-50 border-amber-200">
        <p className="text-[12px] text-amber-800 leading-relaxed">
          <AlertTriangle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden /><b>Catat kode baru sebelum menyimpan.</b>{" "}
          Setelah disimpan, kode tidak bisa ditampilkan lagi oleh sistem.
        </p>
      </div>

      {/* Global */}
      <div className="card mb-4">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h3 className="flex flex-wrap items-center gap-2 font-semibold text-[15px] text-neutral-900">
              <ShieldCheck className="h-4 w-4 text-brand-600" aria-hidden />Kode Global (admin pusat)
              {globalCode?.is_placeholder && (
                <span className="chip chip-red">Belum diatur — wajib diganti</span>
              )}
            </h3>
            <Hint className="mt-0.5">
              Bisa membuka semua cabang dan semua menu Pengaturan.
              {globalCode?.last_used_at && (
                <span> Terakhir dipakai: {formatDateTime(globalCode.last_used_at)}.</span>
              )}
            </Hint>
          </div>
        </div>

        <form action={resetCodeAction} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="scope" value="global" />
          <div className="w-full max-w-xs sm:w-auto sm:flex-1">
            <label className="form-label">Kode baru (8 angka)</label>
            <input
              name="new_code"
              type="password"
              inputMode="numeric"
              pattern="\d{8}"
              maxLength={8}
              required
              className="form-input tracking-[0.3em] text-center"
              placeholder="••••••••"
            />
          </div>
          <button type="submit" className="btn btn-gold"><KeyRound className="h-4 w-4" aria-hidden />Ganti kode Global</button>
        </form>
      </div>

      {/* Per Branch */}
      <div className="card">
        <h3 className="font-semibold text-[15px] text-neutral-900">Kode per cabang</h3>
        <Hint className="mb-3">Ketik 8 angka di kolom <b>Kode baru</b>, lalu klik <b>Ganti kode</b> pada baris yang sama.</Hint>
        {branchCodes.length === 0 ? (
          <p className="text-[12px] text-ink-3">Belum ada cabang terdaftar.</p>
        ) : (
          <>
          {/* HP: kartu per cabang (tabel lebar menyembunyikan kolom Kode baru) */}
          <div className="space-y-3 sm:hidden">
            {branchCodes.map((c) => (
              <div key={c.branch_id ?? "x"} className="rounded-xl border border-neutral-200 p-3">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium text-neutral-900">{c.branch_name ?? "—"}</div>
                    <div className="text-[11px] text-ink-3">{c.branch_code} · terakhir dipakai {c.last_used_at ? formatDateTime(c.last_used_at) : "belum pernah"}</div>
                  </div>
                  {c.is_placeholder ? <span className="chip chip-red">Belum diatur</span> : <span className="chip chip-green">Aktif</span>}
                </div>
                <form action={resetCodeAction} className="flex items-center gap-2">
                  <input type="hidden" name="scope" value="branch" />
                  <input type="hidden" name="branch_id" value={c.branch_id ?? ""} />
                  <input
                    name="new_code"
                    type="password"
                    inputMode="numeric"
                    pattern="\d{8}"
                    maxLength={8}
                    required
                    aria-label={`Kode baru untuk ${c.branch_name ?? "cabang"}`}
                    className="form-input min-w-0 flex-1 text-center tracking-[0.3em]"
                    placeholder="8 angka"
                  />
                  <button type="submit" className="btn btn-primary btn-sm whitespace-nowrap">
                    <KeyRound className="h-3.5 w-3.5" aria-hidden />Ganti kode
                  </button>
                </form>
              </div>
            ))}
          </div>
          <div className="table-wrap hidden sm:block">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="text-left">Cabang</th>
                  <th className="text-left">Status</th>
                  <th className="text-left">Terakhir dipakai</th>
                  <th className="text-left">Kode baru</th>
                </tr>
              </thead>
              <tbody>
                {branchCodes.map((c) => (
                  <tr key={c.branch_id ?? "x"}>
                    <td>
                      <div className="font-medium text-neutral-900">{c.branch_name ?? "—"}</div>
                      <div className="text-[11px] text-ink-3">{c.branch_code}</div>
                    </td>
                    <td>
                      {c.is_placeholder ? (
                        <span className="chip chip-red whitespace-nowrap">Belum diatur</span>
                      ) : (
                        <span className="chip chip-green">Aktif</span>
                      )}
                    </td>
                    <td className="text-[12px] text-ink-3 whitespace-nowrap">
                      {c.last_used_at ? formatDateTime(c.last_used_at) : "belum pernah"}
                    </td>
                    <td>
                      <form action={resetCodeAction} className="flex items-center gap-2">
                        <input type="hidden" name="scope" value="branch" />
                        <input type="hidden" name="branch_id" value={c.branch_id ?? ""} />
                        <input
                          name="new_code"
                          type="password"
                          inputMode="numeric"
                          pattern="\d{8}"
                          maxLength={8}
                          required
                          aria-label={`Kode baru untuk ${c.branch_name ?? "cabang"}`}
                          className="form-input w-32 text-center tracking-[0.3em]"
                          placeholder="••••••••"
                        />
                        <button type="submit" className="btn btn-primary btn-sm whitespace-nowrap">
                          <KeyRound className="h-3.5 w-3.5" aria-hidden />Ganti kode
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </>
  );
}
