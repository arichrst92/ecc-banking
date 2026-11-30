import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { PageHelp, Hint, EmptyState } from "@/components/page-help";
import { Save, Tags } from "lucide-react";
import { getSession } from "@/lib/session";
import { query } from "@/lib/db";
import { getRates, convertCurrency } from "@/lib/exchange-rate";
import { FiskalFilters } from "../fiskal-filters";
import { loadFiscalAccounts } from "@/lib/fiscal";
import { Fragment } from "react";
import { saveBudgetAction } from "./actions";

export const dynamic = "force-dynamic";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default async function BudgetPage({
  searchParams,
}: {
  searchParams: { year?: string; currency?: string; branch?: string; err?: string; msg?: string };
}) {
  const session = getSession()!;
  const isGlobal = session.role === "global";

  const rates = await getRates();
  const currencies = Object.keys(rates).sort((a, b) => (a === "USD" ? -1 : b === "USD" ? 1 : a.localeCompare(b)));
  const currency = (searchParams.currency ?? "IDR").toUpperCase();
  const displayCurrency = rates[currency] !== undefined ? currency : "IDR";

  const nowYear = new Date().getFullYear();
  const yearRows = await query<{ y: number }>(
    `SELECT DISTINCT EXTRACT(YEAR FROM tx_date)::INT AS y FROM transactions WHERE archived_at IS NULL ORDER BY y DESC`
  );
  const years = Array.from(new Set([nowYear, nowYear + 1, ...yearRows.map((r) => r.y)])).sort((a, b) => b - a);
  const year = Number(searchParams.year) || nowYear;

  const branchList = isGlobal
    ? await query<{ id: number; name: string; code: string }>(`SELECT id, name, code FROM branches ORDER BY name`)
    : [];

  let branchId: number;
  if (isGlobal) {
    branchId = Number(searchParams.branch) || branchList[0]?.id || 0;
  } else {
    branchId = session.branchId!;
  }
  const branchOptions = branchList.map((b) => ({ value: String(b.id), label: `${b.name} (${b.code})` }));

  // Daftar akun SAMA PERSIS dengan Laporan Fiskal (grup, urutan, termasuk "Lainnya (tanpa grup)")
  const { cats, blocks } = await loadFiscalAccounts();

  // Existing budget values — dikonversi ke mata uang yang sedang dipilih, supaya
  // saat disimpan ulang (dengan label mata uang terpilih) nilainya tetap benar.
  const existing = branchId
    ? await query<{ category_id: number; month: number; amount: string; currency: string }>(
        `SELECT category_id, month, amount::TEXT AS amount, currency
           FROM fiscal_budgets WHERE branch_id = $1 AND fiscal_year = $2`,
        [branchId, year]
      )
    : [];
  const unconvertible = new Set<string>();
  const valMap = new Map<string, number>();
  for (const e of existing) {
    const conv = convertCurrency(parseFloat(e.amount), e.currency, displayCurrency, rates);
    if (conv === null) unconvertible.add(e.currency);
    valMap.set(`${e.category_id}_${e.month}`, conv ?? parseFloat(e.amount));
  }
  const dec = displayCurrency === "IDR" ? 0 : 2;
  const nfInput = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: dec });
  const valOf = (catId: number, month: number) => {
    const v = valMap.get(`${catId}_${month}`);
    return v ? nfInput.format(v) : "";
  };

  return (
    <>
      <Topbar
        title="Input Anggaran"
        role={session.role}
        subtitle="Isi rencana anggaran tiap akun per bulan. Dipakai di Laporan Fiskal untuk membandingkan rencana dengan kenyataan."
      />

      <PageHelp
        intro={
          <>
            Tabel ini seperti lembar kerja: setiap baris adalah satu <b>akun</b> (mis. 5006 Utilities Expense) dan setiap kolom adalah satu <b>bulan</b>.
            Ketik angka anggaran di kotaknya, lalu klik <b>Simpan anggaran</b> di bawah.
          </>
        }
        steps={[
          <>Pilih <b>Tahun Fiskal</b>, <b>Mata Uang</b> anggaran, dan <b>Cabang</b> yang anggarannya ingin diisi.</>,
          <>Ketik nominal di kotak bulan yang sesuai. Boleh <span className="font-mono">1.000.000</span> atau <span className="font-mono">1000000</span>; desimal pakai koma.</>,
          <>Kosongkan atau isi 0 jika tidak ada anggaran untuk bulan itu.</>,
          <>Klik <b>Simpan anggaran</b>. Lihat hasilnya di Laporan Fiskal → tampilan <b>Anggaran</b> atau <b>Actual vs Budget</b>.</>,
        ]}
        tips={[
          <>Geser tabel ke kanan untuk mengisi bulan Juli–Desember. Kolom akun tetap terlihat.</>,
          <>Perubahan baru tersimpan setelah tombol <b>Simpan anggaran</b> diklik — jangan pindah halaman sebelum menyimpan.</>,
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

      <div className="card mb-4 flex flex-wrap items-end justify-between gap-3">
        <FiskalFilters
          years={years}
          currencies={currencies}
          branches={branchOptions}
          showBranch={isGlobal}
          showView={false}
          current={{ year: String(year), currency: displayCurrency, branch: String(branchId), view: "" }}
        />
        <Link href={`/fiskal?year=${year}&currency=${displayCurrency}${isGlobal ? `&branch=${branchId}` : ""}`} className="btn btn-outline btn-sm">
          ← Kembali ke Laporan Fiskal
        </Link>
      </div>

      {cats.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Tags className="h-6 w-6" aria-hidden />}
            title="Belum ada akun yang bisa dianggarkan"
            action={<Link href="/kategori/grup" className="btn btn-gold btn-sm">Atur Grup Kategori</Link>}
          >
            Belum ada kategori. Tambahkan kategori dan grupnya dulu di menu Kategori.
          </EmptyState>
        </div>
      ) : (
        <form action={saveBudgetAction}>
          <input type="hidden" name="fiscal_year" value={year} />
          <input type="hidden" name="currency" value={displayCurrency} />
          <input type="hidden" name="branch_id" value={branchId} />

          <div className="card">
            <div className="mb-3 text-[12px] text-ink-3">
              <Hint>
              Angka dalam <b>{displayCurrency}</b>. Kosongkan / 0 kalau tidak ada anggaran.
              {existing.length > 0 && " Anggaran yang tersimpan dalam mata uang lain otomatis ditampilkan dalam kurs terpilih."}
              </Hint>
              {unconvertible.size > 0 && (
                <span className="block text-bad-2">
                  <AlertTriangle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Kurs {[...unconvertible].join(", ")} belum ada — nilainya tampil apa adanya. Isi kurs dulu sebelum menyimpan dengan mata uang lain.
                </span>
              )}
            </div>
            <div className="table-wrap">
            <table className="data-table data-table-sm fiskal-matrix">
              <thead>
                <tr>
                  <th className="text-left">Account</th>
                  <th className="text-left">Account Description</th>
                  {MONTHS.map((m) => (
                    <th key={m} className="text-right">{m}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {blocks.map((blk) => (
                  <Fragment key={blk.key}>
                  <tr className="fm-grp dt-group">
                    <td colSpan={14}><span className="sticky left-2">{blk.name}</span></td>
                  </tr>
                {blk.cats.map((c) => (
                  <tr key={c.id}>
                    <td className="py-1 px-2 text-[12px] font-mono text-ink-2">{c.account_code ?? ""}</td>
                    <td className="py-1 px-2 text-[12px]">{c.name}</td>
                    {MONTHS.map((_, i) => (
                      <td key={i} className="!px-1 !py-1">
                        <input
                          name={`amt_${c.id}_${i + 1}`}
                          defaultValue={valOf(c.id, i + 1)}
                          inputMode="decimal"
                          aria-label={`Anggaran ${c.name} bulan ${MONTHS[i]}`}
                          className="w-[100px] rounded-md border border-neutral-300 bg-white px-2 py-1 text-right text-[12px] tabular-nums outline-none hover:border-brand-300 focus:border-transparent focus:ring-2 focus:ring-brand-500"
                          placeholder="0"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          <div className="sticky z-20 mt-4 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-neutral-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur" style={{ bottom: "calc(var(--dock-space, 7rem) - 0.5rem)" }}>
            <span className="mr-auto text-[12px] text-neutral-500">Belum tersimpan sampai tombol Simpan diklik.</span>
            <Link href="/fiskal" className="btn btn-outline">Batal</Link>
            <button type="submit" className="btn btn-primary"><Save className="h-4 w-4" aria-hidden />Simpan anggaran</button>
          </div>
        </form>
      )}
    </>
  );
}
