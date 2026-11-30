import { AlertTriangle, BarChart3, ChevronRight, Download, MousePointerClick, PencilLine, Scale, Target, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Fragment } from "react";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { query } from "@/lib/db";
import { getRates } from "@/lib/exchange-rate";
import { FISCAL_MONTHS as MONTHS, computeFiscalMatrix, summarizeFiscal, blockSubtotal, type GroupBlock } from "@/lib/fiscal";
import { FiskalFilters } from "./fiskal-filters";
import { PageHelp, Hint } from "@/components/page-help";

export const dynamic = "force-dynamic";

export default async function FiskalPage({
  searchParams,
}: {
  searchParams: { year?: string; currency?: string; branch?: string; view?: string };
}) {
  const session = getSession()!;
  const isGlobal = session.role === "global";

  // ── Rates & currency ──
  const rates = await getRates();
  const currencies = Object.keys(rates).sort((a, b) => (a === "USD" ? -1 : b === "USD" ? 1 : a.localeCompare(b)));
  const currency = (searchParams.currency ?? "IDR").toUpperCase();
  const displayCurrency = rates[currency] !== undefined ? currency : "IDR";
  const dec = displayCurrency === "IDR" ? 0 : 2;
  const nf = new Intl.NumberFormat("id-ID", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const cell = (n: number) => (Math.abs(n) < 0.005 ? "" : nf.format(n));
  const cellZero = (n: number) => nf.format(Math.abs(n) < 0.005 ? 0 : n);

  // ── Year ──
  const yearRows = await query<{ y: number }>(
    `SELECT DISTINCT EXTRACT(YEAR FROM tx_date)::INT AS y FROM transactions WHERE archived_at IS NULL ORDER BY y DESC`
  );
  const nowYear = new Date().getFullYear();
  const years = Array.from(new Set([nowYear, ...yearRows.map((r) => r.y)])).sort((a, b) => b - a);
  const year = Number(searchParams.year) || nowYear;

  // ── Branch scope ──
  const branchList = isGlobal
    ? await query<{ id: number; name: string; code: string }>(`SELECT id, name, code FROM branches ORDER BY name`)
    : [];
  const branchParam = searchParams.branch ?? "all";
  const filterBranchId = isGlobal
    ? branchParam === "all"
      ? null
      : Number(branchParam) || null
    : session.branchId ?? null;
  const branchOptions = [
    { value: "all", label: "Konsolidasi — Semua Cabang" },
    ...branchList.map((b) => ({ value: String(b.id), label: `${b.name} (${b.code})` })),
  ];
  const activeBranchLabel = isGlobal
    ? filterBranchId
      ? branchOptions.find((b) => b.value === String(filterBranchId))?.label ?? "Cabang"
      : "Konsolidasi — Semua Cabang"
    : "Cabang Anda";

  const view = (["actual", "budget", "compare"].includes(searchParams.view ?? "") ? searchParams.view : "actual") as
    | "actual"
    | "budget"
    | "compare";

  // ── Data (realisasi + anggaran per kategori × 12 bulan) ──
  const { actual, budget, blocks, kindByCat, missingRates } = await computeFiscalMatrix({
    year,
    filterBranchId,
    displayCurrency,
    rates,
  });

  const sumArr = (a: number[]) => a.reduce((s, x) => s + x, 0);
  const matrix = view === "budget" ? budget : actual;
  // Ringkasan & baris NET dihitung dari fungsi yang sama → selalu konsisten
  const { net, revTotal, expTotal, otherTotal, netTotal } = summarizeFiscal(matrix, blocks, kindByCat);

  const thMon = "text-right py-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-600 whitespace-nowrap";
  const tdMon = "text-right py-1.5 px-2 text-[12px] tabular-nums whitespace-nowrap";

  const baseQS = `year=${year}&currency=${displayCurrency}&branch=${branchParam}`;
  const monthHref = (i: number) => `/fiskal/bulan?month=${i + 1}&${baseQS}`;
  const budgetHref = `/fiskal/budget?year=${year}${filterBranchId ? `&branch=${filterBranchId}` : ""}`;
  const views = [
    { key: "actual", label: "Realisasi", sub: "Actual", icon: BarChart3 },
    { key: "budget", label: "Anggaran", sub: "Budget", icon: Target },
    { key: "compare", label: "Actual vs Budget", sub: "Selisih", icon: Scale },
  ] as const;
  const isNeg = netTotal < 0;

  return (
    <div className="fiskal-report">
      <Topbar
        title="Laporan Fiskal"
        role={session.role}
        subtitle="Laporan per akun (Chart of Accounts) bulan demi bulan dalam satu tahun fiskal."
      />

      <PageHelp
        intro={
          <>
            Tabel besar yang menampilkan setiap <b>akun</b> (kategori dengan kode, mis. 4001 Persembahan) untuk 12 bulan.
            Bisa menampilkan <b>Realisasi</b> (uang yang benar-benar terjadi), <b>Anggaran</b> (rencana), atau perbandingan keduanya.
          </>
        }
        steps={[
          <>Pilih <b>Tahun Fiskal</b>, <b>Mata Uang</b> tampilan, dan <b>Cabang</b> (atau Konsolidasi untuk gabungan semua cabang).</>,
          <>Pilih <b>Tampilan</b>: Realisasi, Anggaran, atau Actual vs Budget.</>,
          <>Klik nama bulan (tombol oranye) untuk melihat rincian transaksi bulan itu — General Ledger &amp; Statement of Activity.</>,
          <>Isi rencana anggaran lewat tombol <b>Input Anggaran</b>.</>,
          <>Unduh laporan lewat <b>Export PDF</b> atau <b>Export Excel</b>.</>,
        ]}
        terms={[
          { term: "Account", desc: "kode akun dari Chart of Accounts (4xxx = pendapatan, 5xxx = biaya)." },
          { term: "Revenue", desc: "pendapatan / uang masuk." },
          { term: "Expenses", desc: "biaya / uang keluar." },
          { term: "Subtotal", desc: "jumlah semua akun di satu grup." },
          { term: "Net Surplus / (Deficit)", desc: "pendapatan dikurangi biaya. Angka merah = defisit." },
          { term: "Variance", desc: "selisih realisasi dengan anggaran; % = seberapa banyak anggaran sudah terpakai/tercapai." },
        ]}
        tips={[
          <>Geser tabel ke kanan untuk melihat bulan-bulan berikutnya — kolom Account &amp; Description tetap terlihat.</>,
          <>Kode akun dan grup diatur di menu Pengaturan → Kategori.</>,
        ]}
      />

      {/* ── 1. Filter + aksi ── */}
      <div className="card mb-4 print-hide">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <FiskalFilters
            years={years}
            currencies={currencies}
            branches={branchOptions}
            showBranch={isGlobal}
            showView={false}
            current={{ year: String(year), currency: displayCurrency, branch: branchParam, view }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <a href={budgetHref} className="btn btn-outline btn-sm">
              <PencilLine className="h-4 w-4" aria-hidden />Input Anggaran
            </a>
            <a href={`/fiskal/export-pdf?${baseQS}&view=${view}`} className="btn btn-outline btn-sm" target="_blank" rel="noopener">
              <Download className="h-4 w-4" aria-hidden />Export PDF
            </a>
            <a href={`/fiskal/export?${baseQS}&view=${view}`} className="btn btn-gold btn-sm">
              <Download className="h-4 w-4" aria-hidden />Export Excel
            </a>
          </div>
        </div>

        {/* Pilihan tampilan: tab tombol, bukan dropdown — langsung terlihat bisa diklik */}
        <div className="mt-4 border-t border-neutral-100 pt-4">
          <div className="mb-1.5 text-sm font-medium text-neutral-700">Tampilan</div>
          <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap" role="tablist">
            {views.map((v) => {
              const on = view === v.key;
              const Icon = v.icon;
              return (
                <a
                  key={v.key}
                  href={`/fiskal?${baseQS}&view=${v.key}`}
                  role="tab"
                  aria-selected={on}
                  className={
                    "flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center text-[12px] leading-tight transition sm:flex-row sm:gap-2 sm:px-3.5 sm:text-sm " +
                    (on
                      ? "grad-orange border-brand-600 font-semibold shadow-sm"
                      : "border-neutral-300 bg-white text-neutral-700 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700")
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  <span>{v.label}</span>
                  <span className={"hidden text-[11px] sm:inline " + (on ? "text-white/80" : "text-neutral-400")}>{v.sub}</span>
                </a>
              );
            })}
          </div>
        </div>
      </div>

      {/* Ringkasan filter — tampil saat print */}
      <div className="print-only mb-3">
        <h2 className="font-serif text-lg">
          ECC — Laporan Fiskal {year} · {activeBranchLabel} · {displayCurrency} ·{" "}
          {view === "budget" ? "Anggaran" : view === "compare" ? "Actual vs Budget" : "Realisasi"}
        </h2>
      </div>

      {/* ── 2. Ringkasan (informasi, tidak bisa diklik) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <div className="stat-card flex flex-row items-start gap-3 sm:flex-col lg:flex-row">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-600">
            <TrendingUp className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-ink-3">Total Revenue</div>
            <div className="mt-0.5 text-[18px] font-semibold text-good tabular-nums whitespace-nowrap">{displayCurrency} {cellZero(revTotal)}</div>
          </div>
        </div>
        <div className="stat-card flex flex-row items-start gap-3 sm:flex-col lg:flex-row">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
            <TrendingDown className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-ink-3">Total Expenses</div>
            <div className="mt-0.5 text-[18px] font-semibold text-bad-2 tabular-nums whitespace-nowrap">{displayCurrency} {cellZero(expTotal)}</div>
          </div>
        </div>
        <div className={"rounded-xl p-4 shadow-sm flex flex-row items-start gap-3 sm:flex-col lg:flex-row " + (isNeg ? "bg-gradient-to-br from-red-500 to-red-700 text-white" : "fabric-orange text-white")}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/20">
            <Wallet className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-white/80">
              {isNeg ? "Defisit" : "Surplus"} ({view === "budget" ? "Budget" : "Actual"})
            </div>
            <div className="mt-0.5 text-[18px] font-bold tabular-nums whitespace-nowrap">{displayCurrency} {cellZero(netTotal)}</div>
            {Math.abs(otherTotal) >= 0.005 && (
              <div className="mt-1 text-[11px] text-white/80">
                termasuk Lainnya (tanpa grup): {displayCurrency} {cellZero(otherTotal)}
              </div>
            )}
          </div>
        </div>
      </div>

      {missingRates.length > 0 && (
        <div className="card mb-4 border-red-200 bg-red-50">
          <p className="text-[12px] text-bad-2">
            <AlertTriangle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Kurs untuk <b>{missingRates.join(", ")}</b> belum diisi — transaksi/anggaran dalam mata uang tersebut
            tidak ikut dihitung. Tambahkan di menu <a href="/kurs" className="font-medium underline">Mata Uang &amp; Kurs</a>.
          </p>
        </div>
      )}

      {/* ── 3. Pintasan detail bulan: jelas berupa tombol ── */}
      {view !== "compare" && (
        <div className="card grad-soft mb-4 print-hide">
          <div className="mb-2.5 flex items-start gap-2 text-[13px] text-brand-900">
            <MousePointerClick className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
            <span>
              <b>Lihat detail per bulan</b> — pilih bulan untuk membuka General Ledger &amp; Statement of Activity.
              Nama bulan di judul tabel juga bisa diklik.
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-12">
            {MONTHS.map((m, i) => (
              <a
                key={m}
                href={monthHref(i)}
                className="group flex items-center justify-center gap-0.5 rounded-lg border border-brand-200 bg-white px-2 py-1.5 text-[13px] font-medium text-brand-700 shadow-sm transition hover:border-transparent hover:bg-gradient-to-br hover:from-brand-500 hover:to-brand-700 hover:text-white"
                title={`Lihat detail ${m} ${year}`}
              >
                {m}
                <ChevronRight className="h-3.5 w-3.5 opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* ── 4. Tabel ── */}
      <div className="card overflow-x-auto">
        <Hint className="mb-3">
          Nilai dalam <b>{displayCurrency}</b>. Sel kosong = tidak ada transaksi.
          {displayCurrency !== "IDR" && " Dikonversi dari mata uang asli memakai kurs terakhir di menu Kurs."}
          {view !== "compare" && " Geser ke kanan untuk bulan lainnya."}
        </Hint>

        {view === "compare" ? (
          <CompareTable blocks={blocks} actual={actual} budget={budget} nf={nf} displayCurrency={displayCurrency} />
        ) : (
          <table className="w-full border-collapse fiskal-matrix">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50">
                <th className="text-left py-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-600 w-[70px]">Account</th>
                <th className="text-left py-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-600 min-w-[220px]">Account Description</th>
                {MONTHS.map((m, i) => (
                  <th key={m} className="text-right py-1.5 px-1.5 whitespace-nowrap">
                    <a
                      href={monthHref(i)}
                      className="fm-month-link group inline-flex items-center gap-0.5 rounded-md border border-brand-200 bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700 transition hover:border-transparent hover:bg-gradient-to-br hover:from-brand-500 hover:to-brand-700 hover:text-white"
                      title={`Lihat detail ${m} ${year}`}
                    >
                      {m}
                      <ChevronRight className="h-3 w-3 opacity-60 group-hover:opacity-100" aria-hidden />
                    </a>
                  </th>
                ))}
                <th className={thMon + " font-bold"}>Total</th>
              </tr>
            </thead>
            <tbody>
              {blocks.map((blk) => {
                const sub = blockSubtotal(blk, matrix, kindByCat);
                return (
                  <GroupRows
                    key={blk.key}
                    blk={blk}
                    matrix={matrix}
                    sub={sub}
                    cell={cell}
                    nf={nf}
                    tdMon={tdMon}
                  />
                );
              })}
              {/* Net row */}
              <tr className="fm-net border-t-2 border-ink/30 bg-cream font-bold">
                <td className="py-2 px-2" />
                <td className="py-2 px-2 text-[12px]">NET SURPLUS / (DEFICIT)</td>
                {net.map((v, i) => (
                  <td key={i} className={tdMon + (v < 0 ? " text-bad-2" : "")}>{cell(v)}</td>
                ))}
                <td className={tdMon + (sumArr(net) < 0 ? " text-bad-2" : "")}>{nf.format(sumArr(net))}</td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      <p className="text-[11px] text-ink-3 mt-3 print-hide">
        Realisasi diambil otomatis dari transaksi; Anggaran dari menu <b>Input Anggaran</b> (tombol di atas).
      </p>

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

function GroupRows({
  blk,
  matrix,
  sub,
  cell,
  nf,
  tdMon,
}: {
  blk: GroupBlock;
  matrix: Map<number, number[]>;
  sub: number[];
  cell: (n: number) => string;
  nf: Intl.NumberFormat;
  tdMon: string;
}) {
  const subTotal = sub.reduce((s, x) => s + x, 0);
  return (
    <>
      <tr className="fm-grp border-y border-brand-100">
        <td className="py-1.5 px-2 text-[11px] font-bold text-brand-700 uppercase" colSpan={15}>
          <span className="sticky left-2">{blk.name}</span>
        </td>
      </tr>
      {blk.cats.map((c) => {
        const row = matrix.get(c.id) ?? new Array(12).fill(0);
        const total = row.reduce((s, x) => s + x, 0);
        return (
          <tr key={c.id} className="border-b border-line hover:bg-cream">
            <td className="py-1.5 px-2 text-[12px] font-mono text-ink-2">{c.account_code ?? ""}</td>
            <td className="py-1.5 px-2 text-[12px]">{c.name}</td>
            {row.map((v, i) => (
              <td key={i} className={tdMon}>{cell(v)}</td>
            ))}
            <td className={tdMon + " font-semibold"}>{cell(total)}</td>
          </tr>
        );
      })}
      <tr className="fm-sub border-b border-ink/10 bg-cream/60 font-semibold">
        <td className="py-1.5 px-2" />
        <td className="py-1.5 px-2 text-[11px] text-ink-2">Subtotal {blk.name}</td>
        {sub.map((v, i) => (
          <td key={i} className={tdMon}>{cell(v)}</td>
        ))}
        <td className={tdMon}>{nf.format(subTotal)}</td>
      </tr>
    </>
  );
}

function CompareTable({
  blocks,
  actual,
  budget,
  nf,
  displayCurrency,
}: {
  blocks: GroupBlock[];
  actual: Map<number, number[]>;
  budget: Map<number, number[]>;
  nf: Intl.NumberFormat;
  displayCurrency: string;
}) {
  const sum = (a: number[] | undefined) => (a ? a.reduce((s, x) => s + x, 0) : 0);
  const td = "text-right py-1.5 px-2 text-[12px] tabular-nums whitespace-nowrap";
  return (
    <table className="w-full border-collapse fiskal-matrix">
      <thead>
        <tr className="border-b border-neutral-200 bg-neutral-50">
          <th className="text-left py-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-600 w-[70px]">Account</th>
          <th className="text-left py-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-600 min-w-[220px]">Account Description</th>
          <th className={td + " text-[10px] font-semibold uppercase tracking-wide text-neutral-600"}>Actual</th>
          <th className={td + " text-[10px] font-semibold uppercase tracking-wide text-neutral-600"}>Budget</th>
          <th className={td + " text-[10px] font-semibold uppercase tracking-wide text-neutral-600"} title="Realisasi dikurangi anggaran">Variance (selisih)</th>
          <th className={td + " text-[10px] font-semibold uppercase tracking-wide text-neutral-600"} title="Realisasi dibanding anggaran">% tercapai</th>
        </tr>
      </thead>
      <tbody>
        {blocks.map((blk) => (
          <Fragment key={blk.key}>
            <tr className="fm-grp border-y border-brand-100">
              <td className="py-1.5 px-2 text-[11px] font-bold text-brand-700 uppercase" colSpan={6}>{blk.name}</td>
            </tr>
            {blk.cats.map((c) => {
              const a = sum(actual.get(c.id));
              const b = sum(budget.get(c.id));
              const v = a - b;
              const pct = b !== 0 ? (a / b) * 100 : a !== 0 ? 100 : 0;
              return (
                <tr key={c.id} className="border-b border-line hover:bg-cream">
                  <td className="py-1.5 px-2 text-[12px] font-mono text-ink-2">{c.account_code ?? ""}</td>
                  <td className="py-1.5 px-2 text-[12px]">{c.name}</td>
                  <td className={td}>{a ? nf.format(a) : ""}</td>
                  <td className={td}>{b ? nf.format(b) : ""}</td>
                  <td className={td + (v < 0 ? " text-bad-2" : "")}>{v ? nf.format(v) : ""}</td>
                  <td className={td + " text-ink-3"}>{b || a ? pct.toFixed(0) + "%" : ""}</td>
                </tr>
              );
            })}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
