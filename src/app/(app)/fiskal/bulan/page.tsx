import { AlertTriangle, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { PageHelp, Hint } from "@/components/page-help";
import { Fragment } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { queryOne } from "@/lib/db";
import { getRates } from "@/lib/exchange-rate";
import { computeMonthDetail } from "@/lib/fiscal-month";

export const dynamic = "force-dynamic";

export default async function FiskalBulanPage({
  searchParams,
}: {
  searchParams: { month?: string; year?: string; currency?: string; branch?: string };
}) {
  const session = getSession()!;
  const isGlobal = session.role === "global";

  const rates = await getRates();
  const currency = (searchParams.currency ?? "IDR").toUpperCase();
  const displayCurrency = rates[currency] !== undefined ? currency : "IDR";

  const year = Number(searchParams.year) || new Date().getFullYear();
  const month = Math.min(12, Math.max(1, Number(searchParams.month) || 1));
  const branchParam = searchParams.branch ?? "all";
  const filterBranchId = isGlobal ? (branchParam === "all" ? null : Number(branchParam) || null) : session.branchId ?? null;

  if (!session) redirect("/login");

  let branchLabel = "Konsolidasi — Semua Cabang";
  if (filterBranchId) {
    const b = await queryOne<{ name: string; code: string }>(`SELECT name, code FROM branches WHERE id=$1`, [filterBranchId]);
    branchLabel = b ? `${b.name} (${b.code})` : "Cabang";
  } else if (!isGlobal) {
    branchLabel = "Cabang Anda";
  }

  const detail = await computeMonthDetail({ year, month, filterBranchId, displayCurrency, rates });
  const dec = displayCurrency === "IDR" ? 0 : 2;
  const nf = new Intl.NumberFormat("id-ID", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const money = (n: number) => nf.format(n);
  const cellMoney = (n: number) => (Math.abs(n) < 0.005 ? "-" : nf.format(n));

  const qs = `month=${month}&year=${year}&currency=${displayCurrency}&branch=${branchParam}`;

  return (
    <div className="fiskal-report">
      <Topbar
        title="Detail Fiskal"
        role={session.role}
        subtitle={`${detail.monthName} ${year} · ${branchLabel} · ${displayCurrency}`}
      />

      <PageHelp
        intro={
          <>
            Rincian satu bulan dari Laporan Fiskal. Bagian atas (<b>Statement of Activity</b>) adalah ringkasan per akun;
            bagian bawah (<b>General Ledger</b>) adalah daftar transaksi lengkap di setiap akun.
          </>
        }
        terms={[
          { term: "Statement of Activity", desc: "laporan aktivitas: total pendapatan & biaya per akun di bulan ini, beserta hasil bersihnya." },
          { term: "Net: Income Gain / (Loss)", desc: "pendapatan dikurangi biaya. Hijau = surplus, merah = defisit." },
          { term: "General Ledger", desc: "buku besar: semua transaksi yang membentuk angka di tiap akun." },
          { term: "Expenses / Income", desc: "uang keluar / uang masuk pada transaksi tersebut." },
          { term: "Balance", desc: "saldo berjalan akun itu sampai baris tersebut (masuk − keluar)." },
        ]}
        tips={[<>Gunakan tombol <b>‹ bulan sebelumnya</b> / <b>bulan berikutnya ›</b> untuk berpindah bulan tanpa kembali ke tabel.</>]}
      />

      <div className="card mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/fiskal?year=${year}&currency=${displayCurrency}&branch=${branchParam}`} className="btn btn-outline btn-sm">
            ← Kembali ke Laporan Fiskal
          </Link>
          <span className="inline-flex overflow-hidden rounded-lg border border-neutral-300 bg-white text-xs font-medium">
            {month > 1 ? (
              <Link href={`/fiskal/bulan?month=${month - 1}&year=${year}&currency=${displayCurrency}&branch=${branchParam}`} className="inline-flex items-center gap-0.5 px-2.5 py-1.5 text-neutral-700 hover:bg-brand-50 hover:text-brand-700">
                <ChevronLeft className="h-4 w-4" aria-hidden />Bulan sebelumnya
              </Link>
            ) : (
              <span className="inline-flex items-center gap-0.5 px-2.5 py-1.5 text-neutral-300"><ChevronLeft className="h-4 w-4" aria-hidden />Bulan sebelumnya</span>
            )}
            <span className="border-l border-neutral-200" />
            {month < 12 ? (
              <Link href={`/fiskal/bulan?month=${month + 1}&year=${year}&currency=${displayCurrency}&branch=${branchParam}`} className="inline-flex items-center gap-0.5 px-2.5 py-1.5 text-neutral-700 hover:bg-brand-50 hover:text-brand-700">
                Bulan berikutnya<ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : (
              <span className="inline-flex items-center gap-0.5 px-2.5 py-1.5 text-neutral-300">Bulan berikutnya<ChevronRight className="h-4 w-4" aria-hidden /></span>
            )}
          </span>
        </div>
        <div className="flex gap-2">
          <a href={`/fiskal/bulan/export-pdf?${qs}`} className="btn btn-outline btn-sm" target="_blank" rel="noopener"><Download className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Export PDF</a>
          <a href={`/fiskal/bulan/export?${qs}`} className="btn btn-gold btn-sm"><Download className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Export Excel</a>
        </div>
      </div>

      {detail.missingRates.length > 0 && (
        <div className="card mb-4 border-red-200 bg-red-50">
          <p className="text-[12px] text-bad-2">
            <AlertTriangle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Kurs untuk <b>{detail.missingRates.join(", ")}</b> belum diisi — transaksi dalam mata uang tersebut tidak ikut
            dihitung. Tambahkan di menu <a href="/kurs" className="underline">Mata Uang &amp; Kurs</a>.
          </p>
        </div>
      )}

      {/* ── Statement of Activity ── */}
      <div className="card mb-5">
        <h2 className="text-lg font-bold text-neutral-900">Statement of Activity</h2>
        <Hint className="mb-4">{detail.monthName} {year} · nilai dalam {displayCurrency}. Ringkasan pendapatan &amp; biaya per akun.</Hint>

        <div className="table-wrap">
          <table className="data-table">
            <tbody>
              {detail.soaBlocks.map((blk) => (
                <Fragment key={blk.name}>
                  <tr className="dt-group">
                    <td colSpan={3}>{blk.name}</td>
                  </tr>
                  {blk.cats.map((c) => (
                    <tr key={`${c.code}-${c.name}`}>
                      <td className="py-1.5 pl-4 pr-2 font-mono text-ink-3 w-[70px] text-[12px]">{c.code ?? ""}</td>
                      <td className="py-1.5 px-2">{c.name}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{displayCurrency} {cellMoney(c.total)}</td>
                    </tr>
                  ))}
                  <tr className="dt-total">
                    <td colSpan={2} className="py-2 px-2 font-bold">Total {blk.name}</td>
                    <td className="py-2 px-2 text-right font-bold tabular-nums">{displayCurrency} {money(blk.subtotal)}</td>
                  </tr>
                </Fragment>
              ))}
              <tr className="dt-total">
                <td colSpan={2} className="py-3 px-2 font-bold text-[14px]">
                  Net: Income Gain / (Loss)
                </td>
                <td className={`py-3 px-2 text-right font-bold text-[14px] tabular-nums ${detail.net >= 0 ? "text-good" : "text-bad-2"}`}>
                  {displayCurrency} {money(detail.net)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ── General Ledger ── */}
      <div className="card">
        <h2 className="text-lg font-bold text-neutral-900">General Ledger</h2>
        <Hint className="mb-4">{detail.monthName} {year} · nilai dalam {displayCurrency}. Daftar transaksi per akun.</Hint>

        <div className="space-y-5">
          {detail.ledger.map((acc) => (
            <div key={`${acc.code}-${acc.name}`}>
              <div className="flex items-center gap-2 mb-1">
                {acc.code && <span className="rounded-md bg-gradient-to-br from-brand-50 to-brand-100 px-1.5 py-0.5 font-mono text-[12px] font-bold text-brand-700">{acc.code}</span>}
                <span className="font-bold text-[13px]">{acc.name}</span>
              </div>
              <div className="table-wrap">
                <table className="data-table data-table-sm">
                  <thead>
                    <tr>
                      <th className="text-left py-1.5 px-2 w-[90px]">Tanggal</th>
                      <th className="text-left py-1.5 px-2">Item Description</th>
                      <th className="text-right py-1.5 px-2 w-[120px]">Expenses</th>
                      <th className="text-right py-1.5 px-2 w-[120px]">Income</th>
                      <th className="text-right py-1.5 px-2 w-[120px]">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {acc.txns.length === 0 && (
                      <tr><td colSpan={5} className="py-2 px-2 text-center text-ink-3 italic">Tidak ada transaksi di bulan ini</td></tr>
                    )}
                    {acc.txns.map((t, i) => (
                      <tr key={i}>
                        <td className="py-1.5 px-2 text-ink-2">{t.date}</td>
                        <td className="py-1.5 px-2">{t.desc}</td>
                        <td className="py-1.5 px-2 text-right tabular-nums">{t.expense ? money(t.expense) : ""}</td>
                        <td className="py-1.5 px-2 text-right tabular-nums">{t.income ? money(t.income) : ""}</td>
                        <td className="py-1.5 px-2 text-right tabular-nums">{money(t.balance)}</td>
                      </tr>
                    ))}
                    <tr className="dt-total">
                      <td colSpan={2} className="py-1.5 px-2 text-right">Total</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{cellMoney(acc.totExpense)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{cellMoney(acc.totIncome)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{cellMoney(acc.totIncome - acc.totExpense)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-8 pt-4 border-t border-line flex items-center justify-center gap-2.5">
        <span className="text-[10px] uppercase tracking-[0.15em] text-ink-3">Powered by</span>
        <span className="inline-flex items-center bg-white rounded-md px-2 py-1 shadow-sm border border-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/logo-idea.webp" alt="IDEA" className="h-3.5 w-auto" />
        </span>
      </div>
    </div>
  );
}
