import { AlertTriangle, DollarSign, Download, FolderOpen, StickyNote, X, Search, ChevronLeft, ChevronRight, RotateCcw, Filter } from "lucide-react";
import { PageHelp, Hint, EmptyState } from "@/components/page-help";
import Link from "next/link";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { query, queryOne } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { getCascadeOptions } from "@/lib/hierarchy";
import { buildTransaksiFilter, transaksiFilterQS } from "@/lib/transaksi-filter";
import { CascadeSelect } from "@/components/cascade-select";
import { AutoPrint } from "@/components/auto-print";
import { getViewMode, getDisplayFormatter } from "@/lib/view-mode";
import type { Category } from "@/lib/types";
import { recategorizeAction } from "./actions";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

type TxRow = {
  id: number;
  tx_date: string;
  description: string;
  bank_branch_code: string | null;
  debit: string;
  credit: string;
  balance: string | null;
  direction: "in" | "out";
  currency: string;
  category_id: number;
  category_name: string;
  category_color: string;
  is_anomaly: boolean;
  anomaly_reasons: string[];
  note: string | null;
  bank: string;
  account_number: string;
  account_purpose: string;
  branch_name: string;
  branch_code: string;
  segment_name: string;
  sub_name: string;
};

export default async function TransaksiPage({
  searchParams,
}: {
  searchParams: {
    branch_id?: string;
    segment_id?: string;
    sub_id?: string;
    account_id?: string;
    upload_id?: string;
    category_id?: string;
    direction?: string;
    from?: string;
    to?: string;
    q?: string;
    page?: string;
    print?: string; // "1" untuk mode print (fetch semua row + auto trigger window.print())
    err?: string;
    msg?: string;
  };
}) {
  const session = getSession()!;
  const viewMode = getViewMode();
  const fmt = await getDisplayFormatter();

  // Filter (shared dengan export PDF) — tanggal & ID tidak valid diabaikan
  const flt = buildTransaksiFilter(searchParams, session);
  const {
    filterBranchId, filterSegmentId, filterSubId, filterAccountId, filterUploadId,
    filterCategoryId, filterDirection, filterFrom, filterTo, filterQ, whereSql, params,
  } = flt;
  const page = Math.max(1, Math.floor(Number(searchParams.page ?? 1)) || 1);
  const printMode = searchParams.print === "1";

  // Load cascade options
  const cascade = await getCascadeOptions(
    { branchId: filterBranchId, segmentId: filterSegmentId, subId: filterSubId },
    session.role,
    session.branchId
  );

  // Count
  const total = await queryOne<{ count: string }>(
    `SELECT COUNT(*)::TEXT AS count FROM transactions t WHERE ${whereSql}`,
    params
  );
  const totalCount = Number(total?.count ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  // Aggregate total debit/credit per currency untuk header PDF.
  // Query terpisah supaya total SEMUA row sesuai filter (bukan cuma current page).
  type TotalsRow = {
    currency: string;
    total_debit: string;
    total_credit: string;
    tx_count: string;
  };
  const totalsPerCurrency = await query<TotalsRow>(
    `SELECT t.currency,
            COALESCE(SUM(t.debit), 0)::TEXT  AS total_debit,
            COALESCE(SUM(t.credit), 0)::TEXT AS total_credit,
            COUNT(*)::TEXT                   AS tx_count
       FROM transactions t
      WHERE ${whereSql}
      GROUP BY t.currency
      ORDER BY t.currency`,
    params
  );

  // Data — kalau printMode, tidak pakai LIMIT (fetch semua row untuk PDF lengkap)
  const dataParams = printMode ? params : [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE];
  const limitClause = printMode
    ? ""
    : `LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`;
  const txs = await query<TxRow>(
    `SELECT t.id, t.tx_date::TEXT AS tx_date, t.description, t.bank_branch_code,
            t.debit::TEXT, t.credit::TEXT, t.balance::TEXT, t.direction, t.currency,
            t.category_id, t.is_anomaly, t.anomaly_reasons, t.note,
            c.name AS category_name, c.color AS category_color,
            a.bank, a.account_number, a.purpose AS account_purpose,
            b.name AS branch_name, b.code AS branch_code,
            s.name AS segment_name, ss.name AS sub_name
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       JOIN accounts a ON a.id = t.account_id
       JOIN sub_segments ss ON ss.id = a.sub_segment_id
       JOIN segments s ON s.id = ss.segment_id
       JOIN branches b ON b.id = t.branch_id
      WHERE ${whereSql}
      ORDER BY t.tx_date DESC, t.id DESC
      ${limitClause}`,
    dataParams
  );

  const categories = await query<Category>(
    `SELECT * FROM categories ORDER BY priority ASC, name ASC`
  );

  // Kalau filter upload_id aktif, ambil info upload untuk banner
  const uploadInfo = filterUploadId
    ? await queryOne<{
        id: number; filename: string; uploaded_at: string; tx_inserted: number;
        bank: string; account_number: string; branch_name: string;
      }>(
        `SELECT u.id, u.filename, u.uploaded_at, u.tx_inserted,
                a.bank, a.account_number, b.name AS branch_name
           FROM uploads u
           JOIN accounts a ON a.id = u.account_id
           JOIN branches b ON b.id = u.branch_id
          WHERE u.id = $1`,
        [filterUploadId]
      )
    : null;

  // Pagination QS helper
  const qsBase = new URLSearchParams();
  if (session.role === "global" && filterBranchId) qsBase.set("branch_id", String(filterBranchId));
  if (filterSegmentId) qsBase.set("segment_id", String(filterSegmentId));
  if (filterSubId) qsBase.set("sub_id", String(filterSubId));
  if (filterAccountId) qsBase.set("account_id", String(filterAccountId));
  if (filterUploadId) qsBase.set("upload_id", String(filterUploadId));
  if (filterCategoryId) qsBase.set("category_id", String(filterCategoryId));
  if (filterDirection) qsBase.set("direction", filterDirection);
  if (filterFrom) qsBase.set("from", filterFrom);
  if (filterTo) qsBase.set("to", filterTo);
  if (filterQ) qsBase.set("q", filterQ);

  const pageUrl = (p: number) => {
    const qs = new URLSearchParams(qsBase);
    qs.set("page", String(p));
    return `/transaksi?${qs}`;
  };

  // ── Context lookup untuk print header ──
  const selectedBranchName =
    filterBranchId
      ? cascade.branches.find((b) => b.id === filterBranchId)?.name ?? "—"
      : "Semua Cabang";
  const selectedSegmentName = filterSegmentId
    ? cascade.segments.find((s) => s.id === filterSegmentId)?.name ?? "—"
    : "Semua Tipe Dana";
  const selectedSubName = filterSubId
    ? cascade.subs.find((s) => s.id === filterSubId)?.name ?? "—"
    : "Semua Sub Tipe Dana";
  const selectedAccount = filterAccountId
    ? cascade.accounts.find((a) => a.id === filterAccountId)
    : null;
  const selectedCategoryName = filterCategoryId
    ? categories.find((c) => c.id === filterCategoryId)?.name ?? "—"
    : "Semua Kategori";
  const printedAt = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date());

  // Export PDF server-side (pdfkit) — semua transaksi sesuai filter, konsisten lintas browser
  const exportPdfUrl = `/transaksi/export-pdf?${transaksiFilterQS(flt, session.role === "global")}`;

  return (
    <>
      {/* Auto-print saat mode print=1 aktif (dinavigasi dari tombol "Cetak Semua") */}
      {printMode && <AutoPrint />}

      <Topbar
        title="Transaksi"
        role={session.role}
        subtitle={`${totalCount.toLocaleString("id-ID")} transaksi ditemukan · halaman ${page} dari ${totalPages}`}
        viewMode={viewMode}
      />

      <PageHelp
        intro={
          <>
            Semua transaksi dari mutasi rekening yang sudah di-upload. Gunakan <b>filter</b> untuk mencari transaksi tertentu,
            dan ubah <b>kategori</b> langsung di tabel bila kurang tepat.
          </>
        }
        steps={[
          <>Pilih <b>Cabang → Tipe Dana → Sub Tipe Dana → Rekening</b> untuk mempersempit lokasi dana (boleh hanya sebagian).</>,
          <>Isi kategori, arah (masuk/keluar), rentang tanggal, atau kata kunci keterangan, lalu klik <b>Terapkan filter</b>.</>,
          <>Untuk mengganti kategori sebuah transaksi, pilih kategori baru di kolom <b>Kategori</b> — tersimpan otomatis.</>,
          <>Klik <b>Export PDF</b> untuk mengunduh daftar sesuai filter yang sedang aktif.</>,
        ]}
        terms={[
          { term: "Keluar (Debit)", desc: "uang yang keluar dari rekening." },
          { term: "Masuk (Kredit)", desc: "uang yang masuk ke rekening." },
          { term: "Tanda peringatan kuning", desc: "transaksi yang tidak biasa (mis. nominal sangat besar) — sebaiknya dicek." },
          { term: "Catatan", desc: "keterangan tambahan yang ditulis pengurus pada transaksi." },
        ]}
        tips={[<>Mengubah kategori langsung memengaruhi Laporan Keuangan dan Laporan Fiskal.</>]}
      />

      {/* ─── Print-only header ─── */}
      <div className="print-only mb-4" data-print="show">
        <div className="border-b-2 border-black pb-3 mb-3">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-[16pt] font-bold">ECC Global Finance</h1>
              <p className="text-[10pt] text-gray-700">Daftar Transaksi</p>
            </div>
            <div className="text-right text-[9pt] text-gray-600">
              <div>Dicetak: {printedAt}</div>
              <div>Oleh: {session.role === "global" ? "Global Admin" : "Cabang"}</div>
              {viewMode === "usd" && (
                <div className="font-semibold text-black mt-1"><DollarSign className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Semua nilai dalam USD (konversi)</div>
              )}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-[10pt]">
          <div>
            <span className="text-gray-600">Periode</span> :{" "}
            <strong>
              {filterFrom ? formatDate(filterFrom) : "—"} — {filterTo ? formatDate(filterTo) : "—"}
            </strong>
          </div>
          <div><span className="text-gray-600">Cabang</span> : <strong>{selectedBranchName}</strong></div>
          <div><span className="text-gray-600">Tipe Dana</span> : <strong>{selectedSegmentName}</strong></div>
          <div><span className="text-gray-600">Sub Tipe Dana</span> : <strong>{selectedSubName}</strong></div>
          {selectedAccount && (
            <div className="col-span-2">
              <span className="text-gray-600">Rekening</span> :{" "}
              <strong>
                {selectedAccount.bank} — {selectedAccount.account_number} · {selectedAccount.purpose}
              </strong>
            </div>
          )}
          <div><span className="text-gray-600">Kategori</span> : <strong>{selectedCategoryName}</strong></div>
          <div>
            <span className="text-gray-600">Arah</span> :{" "}
            <strong>{filterDirection === "in" ? "Masuk" : filterDirection === "out" ? "Keluar" : "Semua"}</strong>
          </div>
          {filterQ && (
            <div className="col-span-2">
              <span className="text-gray-600">Kata Kunci</span> : <strong>&ldquo;{filterQ}&rdquo;</strong>
            </div>
          )}
          <div>
            <span className="text-gray-600">Tampilan Angka</span> :{" "}
            <strong>{viewMode === "usd" ? "Konversi USD" : "Currency Asli"}</strong>
          </div>
          <div>
            <span className="text-gray-600">Jumlah Baris</span> :{" "}
            <strong>{printMode ? `${totalCount} (semua)` : `${txs.length} dari ${totalCount}`}</strong>
          </div>
        </div>

        {/* ─── Ringkasan Total Debit / Kredit per currency ─── */}
        {totalsPerCurrency.length > 0 && (
          <div className="mt-3 pt-3 border-t border-gray-400">
            <div className="text-[9pt] text-gray-600 mb-1 uppercase tracking-wider font-semibold">
              Ringkasan Total (sesuai filter)
            </div>
            <table className="w-full text-[10pt] border-collapse">
              <thead>
                <tr className="border-b border-gray-400">
                  <th className="text-left py-1 pr-3 font-semibold text-gray-700">Currency</th>
                  <th className="text-right py-1 pr-3 font-semibold text-gray-700">Jumlah Tx</th>
                  <th className="text-right py-1 pr-3 font-semibold text-gray-700">Total Debit (Keluar)</th>
                  <th className="text-right py-1 pr-3 font-semibold text-gray-700">Total Kredit (Masuk)</th>
                  <th className="text-right py-1 font-semibold text-gray-700">Net</th>
                </tr>
              </thead>
              <tbody>
                {totalsPerCurrency.map((t) => {
                  const debit = parseFloat(t.total_debit);
                  const credit = parseFloat(t.total_credit);
                  const net = credit - debit;
                  return (
                    <tr key={t.currency} className="border-b border-gray-200">
                      <td className="py-1 pr-3 font-semibold">{t.currency}</td>
                      <td className="py-1 pr-3 text-right">{t.tx_count}</td>
                      <td className="py-1 pr-3 text-right">{fmt(debit, t.currency)}</td>
                      <td className="py-1 pr-3 text-right">{fmt(credit, t.currency)}</td>
                      <td
                        className={`py-1 text-right font-semibold ${
                          net >= 0 ? "text-black" : "text-red-700"
                        }`}
                      >
                        {net >= 0 ? "+" : ""}{fmt(net, t.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Action bar — export PDF server-side */}
      <div className="flex justify-end gap-2 mb-4 print-hide">
        <a href={exportPdfUrl} className="btn btn-gold" target="_blank" rel="noopener">
          <Download className="h-4 w-4" aria-hidden />Export PDF ({totalCount.toLocaleString("id-ID")} transaksi)
        </a>
      </div>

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

      {uploadInfo && (
        <div className="card grad-soft mb-4 print-hide">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[12px] font-semibold text-navy">
                <FolderOpen className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Hanya menampilkan transaksi dari file: <span className="text-brand-orange">{uploadInfo.filename}</span>
              </div>
              <div className="text-[11px] text-ink-2 mt-0.5">
                {uploadInfo.branch_name} · {uploadInfo.bank} {uploadInfo.account_number} ·{" "}
                {uploadInfo.tx_inserted} transaksi · di-upload {new Date(uploadInfo.uploaded_at).toLocaleString("id-ID")}
              </div>
            </div>
            <Link href="/transaksi" className="btn btn-outline btn-sm">
              <X className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Tampilkan semua transaksi
            </Link>
          </div>
        </div>
      )}

      {/* Filter — cascade — hide saat print */}
      <div className="card mb-4 print-hide">
        <div className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
          <Filter className="h-4 w-4 text-brand-600" aria-hidden />1. Pilih lokasi dana
        </div>
        <Hint className="mb-3">Langsung berlaku saat dipilih. Kosongkan untuk melihat semua.</Hint>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          {session.role === "global" && (
            <div>
              <label className="form-label">Cabang</label>
              <CascadeSelect
                name="branch_id"
                defaultValue={filterBranchId?.toString() ?? ""}
                options={cascade.branches.map((b) => ({ value: b.id, label: b.name }))}
                resetChildren={["segment_id", "sub_id", "account_id"]}
              />
            </div>
          )}
          <div>
            <label className="form-label">Tipe Dana</label>
            <CascadeSelect
              name="segment_id"
              defaultValue={filterSegmentId?.toString() ?? ""}
              options={cascade.segments.map((s) => ({ value: s.id, label: s.name }))}
              resetChildren={["sub_id", "account_id"]}
            />
            {!filterBranchId && session.role === "global" ? (
              <p className="text-[10px] text-ink-3 mt-1">Pilih cabang dulu untuk filter</p>
            ) : cascade.segments.length === 0 ? (
              <p className="text-[10px] text-bad-2 mt-1">
                Cabang belum punya Tipe Dana.{" "}
                <Link href={`/cabang/${filterBranchId}`} className="underline">
                  Tambah di sini →
                </Link>
              </p>
            ) : null}
          </div>
          <div>
            <label className="form-label">Sub Tipe Dana</label>
            <CascadeSelect
              name="sub_id"
              defaultValue={filterSubId?.toString() ?? ""}
              options={cascade.subs.map((s) => ({ value: s.id, label: s.name }))}
              resetChildren={["account_id"]}
            />
            {!filterSegmentId ? (
              <p className="text-[10px] text-ink-3 mt-1">Pilih Tipe Dana dulu</p>
            ) : cascade.subs.length === 0 ? (
              <p className="text-[10px] text-bad-2 mt-1">
                Tipe Dana ini belum punya Sub Tipe Dana.{" "}
                <Link
                  href={`/cabang/${filterBranchId}/tipe-dana/${filterSegmentId}?show=form`}
                  className="underline"
                >
                  Tambah →
                </Link>
              </p>
            ) : null}
          </div>
          <div>
            <label className="form-label">Rekening</label>
            <CascadeSelect
              name="account_id"
              defaultValue={filterAccountId?.toString() ?? ""}
              options={cascade.accounts.map((a) => ({
                value: a.id,
                label: `${a.bank} ${a.account_number.slice(-4)} · ${a.purpose}`,
              }))}
            />
            {filterBranchId && cascade.accounts.length === 0 && (
              <p className="text-[10px] text-ink-3 mt-1">Belum ada rekening</p>
            )}
          </div>
        </div>

        <form className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          {/* Hidden inputs untuk preserve cascade filter saat submit form atribut */}
          {session.role === "global" && filterBranchId && (
            <input type="hidden" name="branch_id" value={filterBranchId} />
          )}
          {filterSegmentId && <input type="hidden" name="segment_id" value={filterSegmentId} />}
          {filterSubId && <input type="hidden" name="sub_id" value={filterSubId} />}
          {filterAccountId && <input type="hidden" name="account_id" value={filterAccountId} />}
          {filterUploadId && <input type="hidden" name="upload_id" value={filterUploadId} />}

          <div className="col-span-2 md:col-span-4 border-t border-line pt-3 -mt-1">
            <div className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
              <Search className="h-4 w-4 text-brand-600" aria-hidden />2. Saring transaksi
            </div>
            <Hint className="mb-3">Isi yang perlu saja, lalu klik <b>Terapkan filter</b>.</Hint>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="form-label">Kategori</label>
                <select name="category_id" className="form-select" defaultValue={filterCategoryId ?? ""}>
                  <option value="">— Semua —</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">Arah uang</label>
                <select name="direction" className="form-select" defaultValue={filterDirection ?? ""}>
                  <option value="">— Semua —</option>
                  <option value="in">Masuk</option>
                  <option value="out">Keluar</option>
                </select>
              </div>
              <div>
                <label className="form-label">Dari tanggal</label>
                <input type="date" name="from" className="form-input" defaultValue={filterFrom ?? ""} />
              </div>
              <div>
                <label className="form-label">Sampai tanggal</label>
                <input type="date" name="to" className="form-input" defaultValue={filterTo ?? ""} />
              </div>
            </div>
          </div>

          <div className="col-span-2 md:col-span-3">
            <label className="form-label">Cari di keterangan transaksi</label>
            <input type="search" name="q" className="form-input" defaultValue={filterQ} placeholder="mis. nama pemberi, PLN, gaji..." />
          </div>
          <div className="col-span-2 md:col-span-1 flex items-end gap-2 justify-end">
            <Link href="/transaksi" className="btn btn-outline"><RotateCcw className="h-4 w-4" aria-hidden />Reset</Link>
            <button type="submit" className="btn btn-primary"><Search className="h-4 w-4" aria-hidden />Terapkan filter</button>
          </div>
        </form>
      </div>

      {/* Table */}
      <div className="card">
        {totalsPerCurrency.length > 0 && (
          <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 print-hide">
            {totalsPerCurrency.map((t) => {
              const debit = parseFloat(t.total_debit);
              const credit = parseFloat(t.total_credit);
              const net = credit - debit;
              return (
                <div key={t.currency} className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-[12px]">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-semibold text-neutral-900">Total {t.currency}</span>
                    <span className="text-neutral-500">{t.tx_count} transaksi</span>
                  </div>
                  <div className="flex justify-between"><span className="text-neutral-500">Masuk</span><span className="font-medium text-good tabular-nums">{fmt(credit, t.currency)}</span></div>
                  <div className="flex justify-between"><span className="text-neutral-500">Keluar</span><span className="font-medium text-bad-2 tabular-nums">{fmt(debit, t.currency)}</span></div>
                  <div className="mt-1 flex justify-between border-t border-neutral-200 pt-1"><span className="text-neutral-500">Selisih</span><span className={"font-semibold tabular-nums " + (net < 0 ? "text-bad-2" : "text-neutral-900")}>{net >= 0 ? "+" : ""}{fmt(net, t.currency)}</span></div>
                </div>
              );
            })}
          </div>
        )}
        {txs.length > 0 && (
          <Hint className="mb-2 print-hide">Kolom <b>Kategori</b> bisa diganti langsung — pilih kategori baru dan perubahan tersimpan otomatis.</Hint>
        )}
        {txs.length === 0 ? (
          <EmptyState icon={<Search className="h-6 w-6" aria-hidden />} title="Tidak ada transaksi yang cocok">
            Coba longgarkan filter (mis. kosongkan kata kunci atau perlebar rentang tanggal), atau klik <b>Reset</b>.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="text-left">Tanggal</th>
                  <th className="text-left">Rekening</th>
                  <th className="text-left min-w-[240px]">Keterangan</th>
                  <th className="text-left">Kategori</th>
                  <th className="text-right">Keluar (Debit)</th>
                  <th className="text-right">Masuk (Kredit)</th>
                </tr>
              </thead>
              <tbody>
                {txs.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 px-2 whitespace-nowrap text-ink-3">{formatDate(t.tx_date)}</td>
                    <td className="py-2 px-2 text-[11px] max-w-[200px]">
                      <div className="whitespace-nowrap text-[12px] font-medium text-neutral-900">
                        {t.bank} ••{t.account_number.slice(-4)}
                        {session.role === "global" && (
                          <span className="ml-1.5 rounded bg-neutral-100 px-1 py-0.5 text-[10px] font-normal text-neutral-500">{t.branch_code}</span>
                        )}
                      </div>
                      <div className="leading-tight text-neutral-500" title={`${t.segment_name} › ${t.sub_name}`}>
                        {t.segment_name}{t.sub_name !== t.segment_name ? ` › ${t.sub_name}` : ""} · {t.account_purpose}
                      </div>
                    </td>
                    <td className="py-2 px-2 max-w-md">
                      <div className="line-clamp-2" title={t.description}>{t.description}</div>
                      {t.note && (
                        <div className="text-[10px] text-info italic mt-0.5"><StickyNote className="mr-0.5 inline-block h-3 w-3 align-[-2px]" aria-hidden />{t.note}</div>
                      )}
                      {t.is_anomaly && (
                        <div className="flex gap-1 mt-1 flex-wrap">
                          {t.anomaly_reasons.map((r) => (
                            <span key={r} className="chip chip-amber"><AlertTriangle className="mr-0.5 inline-block h-3 w-3 align-[-2px]" aria-hidden />{r}</span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2">
                      {/* Interactive select — hide di print */}
                      <form action={recategorizeAction.bind(null, t.id)} className="inline print-hide">
                        <select
                          name="category_id"
                          defaultValue={t.category_id}
                          data-auto-submit
                          title="Ganti kategori — tersimpan otomatis"
                          className="text-[12px] pl-2 py-1.5 rounded-lg border border-neutral-300 bg-white hover:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                          style={{ borderLeft: `4px solid ${t.category_color}` }}
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </form>
                      {/* Print-only: text kategori dengan warna */}
                      <span
                        className="print-only text-[10pt]"
                        style={{ borderLeft: `3px solid ${t.category_color}`, paddingLeft: 6 }}
                      >
                        {t.category_name}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right text-bad-2 whitespace-nowrap">
                      {parseFloat(t.debit) > 0 ? fmt(t.debit, t.currency) : ""}
                    </td>
                    <td className="py-2 px-2 text-right text-good whitespace-nowrap">
                      {parseFloat(t.credit) > 0 ? fmt(t.credit, t.currency) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4 text-[12px] print-hide">
            <div className="text-ink-3">
              Halaman {page} dari {totalPages} · {totalCount.toLocaleString("id-ID")} transaksi
            </div>
            <div className="flex gap-1">
              {page > 1 && (
                <Link href={pageUrl(page - 1)} className="btn btn-outline btn-sm"><ChevronLeft className="h-4 w-4" aria-hidden />Sebelumnya</Link>
              )}
              {page < totalPages && (
                <Link href={pageUrl(page + 1)} className="btn btn-outline btn-sm">Berikutnya<ChevronRight className="h-4 w-4" aria-hidden /></Link>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Auto-submit untuk select kategori per row (re-categorize inline) */}
      <script
        dangerouslySetInnerHTML={{
          __html: `
            document.querySelectorAll('[data-auto-submit]').forEach(function (sel) {
              sel.addEventListener('change', function () {
                if (sel.form) sel.form.requestSubmit();
              });
            });
          `,
        }}
      />
    </>
  );
}
