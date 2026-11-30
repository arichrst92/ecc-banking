import Link from "next/link";
import { Topbar } from "@/components/topbar";
import { PageHelp, Hint, EmptyState } from "@/components/page-help";
import { Upload, Wallet, Settings2, FileBarChart } from "lucide-react";
import { getSession } from "@/lib/session";
import { query } from "@/lib/db";
import { formatMoney, formatDateTime } from "@/lib/format";
import { getViewMode, getDisplayFormatter } from "@/lib/view-mode";

export const dynamic = "force-dynamic";

type BranchRow = {
  branch_id: number;
  branch_name: string;
  branch_code: string;
  branch_status: string;
  currency: string;
  total_balance: string;
  account_count: number;
  month_in: string;
  month_out: string;
  tx_count: number;
};

type StatRow = {
  currency: string;
  total_balance: string;
  month_in: string;
  month_out: string;
  tx_count: number;
};

type SegmentRow = {
  branch_id: number;
  branch_name: string;
  segment_id: number;
  segment_name: string;
  currency: string;
  total_balance: string;
  month_in: string;
  month_out: string;
  account_count: number;
  sub_count: number;
};

export default async function DashboardPage() {
  const session = getSession()!;
  const viewMode = getViewMode();
  const fmt = await getDisplayFormatter();
  const branchFilter = session.role === "branch" && session.branchId
    ? `AND b.id = ${session.branchId}`
    : "";

  // Per-cabang per-currency: total balance + month in/out
  const rows = await query<BranchRow>(`
    SELECT b.id AS branch_id, b.name AS branch_name, b.code AS branch_code, b.status AS branch_status,
           COALESCE(a.currency, 'IDR') AS currency,
           COALESCE(SUM(a.current_balance), 0)::TEXT AS total_balance,
           COUNT(a.id)::INT AS account_count,
           COALESCE((
             SELECT SUM(t.credit) FROM transactions t
              WHERE t.branch_id = b.id
                AND COALESCE(t.currency, 'IDR') = COALESCE(a.currency, 'IDR')
                AND t.tx_date >= date_trunc('month', CURRENT_DATE)
                AND t.archived_at IS NULL
           ), 0)::TEXT AS month_in,
           COALESCE((
             SELECT SUM(t.debit) FROM transactions t
              WHERE t.branch_id = b.id
                AND COALESCE(t.currency, 'IDR') = COALESCE(a.currency, 'IDR')
                AND t.tx_date >= date_trunc('month', CURRENT_DATE)
                AND t.archived_at IS NULL
           ), 0)::TEXT AS month_out,
           COALESCE((
             SELECT COUNT(*)::INT FROM transactions t
              WHERE t.branch_id = b.id
                AND COALESCE(t.currency, 'IDR') = COALESCE(a.currency, 'IDR')
                AND t.tx_date >= date_trunc('month', CURRENT_DATE)
                AND t.archived_at IS NULL
           ), 0) AS tx_count
      FROM branches b
      LEFT JOIN accounts a ON a.branch_id = b.id
     WHERE b.status = 'aktif' ${branchFilter}
     GROUP BY b.id, b.name, b.code, b.status, a.currency
     ORDER BY b.name, currency
  `);

  // Konsolidasi per currency (untuk stat-card)
  const totals = await query<StatRow>(`
    WITH t_month AS (
      SELECT COALESCE(t.currency, 'IDR') AS currency,
             SUM(t.credit) AS month_in,
             SUM(t.debit) AS month_out,
             COUNT(*)::INT AS tx_count
        FROM transactions t
        JOIN branches b ON b.id = t.branch_id
       WHERE t.tx_date >= date_trunc('month', CURRENT_DATE)
         AND t.archived_at IS NULL
         ${branchFilter}
       GROUP BY t.currency
    ),
    a_total AS (
      SELECT COALESCE(a.currency, 'IDR') AS currency,
             SUM(a.current_balance) AS total_balance
        FROM accounts a
        JOIN branches b ON b.id = a.branch_id
       WHERE a.status = 'aktif' ${branchFilter}
       GROUP BY a.currency
    )
    SELECT COALESCE(t.currency, a.currency) AS currency,
           COALESCE(a.total_balance, 0)::TEXT AS total_balance,
           COALESCE(t.month_in, 0)::TEXT AS month_in,
           COALESCE(t.month_out, 0)::TEXT AS month_out,
           COALESCE(t.tx_count, 0) AS tx_count
      FROM a_total a
      FULL OUTER JOIN t_month t ON a.currency = t.currency
     ORDER BY currency
  `);

  // Per Tipe Dana (segments) per cabang per currency
  const segmentRows = await query<SegmentRow>(`
    SELECT b.id AS branch_id, b.name AS branch_name,
           s.id AS segment_id, s.name AS segment_name,
           COALESCE(a.currency, 'IDR') AS currency,
           COALESCE(SUM(a.current_balance), 0)::TEXT AS total_balance,
           COUNT(DISTINCT a.id)::INT AS account_count,
           COUNT(DISTINCT ss.id)::INT AS sub_count,
           COALESCE((
             SELECT SUM(t.credit) FROM transactions t
              WHERE t.account_id = ANY(ARRAY_AGG(a.id) FILTER (WHERE a.id IS NOT NULL))
                AND t.tx_date >= date_trunc('month', CURRENT_DATE)
                AND t.archived_at IS NULL
           ), 0)::TEXT AS month_in,
           COALESCE((
             SELECT SUM(t.debit) FROM transactions t
              WHERE t.account_id = ANY(ARRAY_AGG(a.id) FILTER (WHERE a.id IS NOT NULL))
                AND t.tx_date >= date_trunc('month', CURRENT_DATE)
                AND t.archived_at IS NULL
           ), 0)::TEXT AS month_out
      FROM branches b
      JOIN segments s ON s.branch_id = b.id
      LEFT JOIN sub_segments ss ON ss.segment_id = s.id
      LEFT JOIN accounts a ON a.sub_segment_id = ss.id AND a.status = 'aktif'
     WHERE b.status = 'aktif' AND s.status = 'aktif' ${branchFilter}
     GROUP BY b.id, b.name, s.id, s.name, a.currency
     HAVING COUNT(a.id) > 0
     ORDER BY b.name, s.display_order, s.name
  `);

  // Branch info kalau role=branch
  const subtitle =
    session.role === "branch"
      ? `Cabang Anda — periode ${new Date().toLocaleDateString("id-ID", {
          month: "long", year: "numeric",
        })}`
      : `Konsolidasi semua cabang aktif — periode ${new Date().toLocaleDateString("id-ID", {
          month: "long", year: "numeric",
        })}`;

  const hasAnyData = rows.length > 0;

  return (
    <>
      <Topbar title="Dashboard" role={session.role} subtitle={subtitle} viewMode={viewMode} />

      <PageHelp
        intro={
          <>
            Ringkasan cepat keuangan <b>bulan ini</b>: total saldo semua rekening, uang masuk, dan uang keluar.
            Angka diperbarui setiap kali mutasi rekening di-upload di menu <b>Upload</b>.
          </>
        }
        steps={[
          <>Upload file mutasi rekening bank lewat tombol <b>Upload Mutasi</b>.</>,
          <>Setelah dikonfirmasi, saldo dan arus kas di halaman ini langsung ikut berubah.</>,
          <>Klik <b>Lihat laporan</b> di baris cabang untuk melihat rincian per kategori.</>,
          <>Tombol <b>USD / Mata uang asli</b> di kanan atas mengubah semua angka ke Dolar atau kembali ke mata uang rekening.</>,
        ]}
        terms={[
          { term: "Total saldo", desc: "saldo terakhir dari semua rekening aktif (diambil dari mutasi terakhir yang di-upload)." },
          { term: "Masuk / Keluar bulan ini", desc: "jumlah uang yang masuk / keluar sejak tanggal 1 bulan ini." },
          { term: "Selisih bulan ini", desc: "uang masuk dikurangi uang keluar. Hijau = surplus, merah = defisit." },
          { term: "Tipe Dana", desc: "kelompok penggunaan dana di cabang (mis. Umum, Pembangunan, Misi)." },
        ]}
      />

      {/* Stat cards per currency */}
      {totals.length === 0 && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 mb-5">
          {[
            { label: "Total saldo", value: "Rp 0", cls: "" },
            { label: "Masuk bulan ini", value: "Rp 0", cls: "text-good" },
            { label: "Keluar bulan ini", value: "Rp 0", cls: "text-bad" },
            { label: "Selisih bulan ini", value: "Rp 0", cls: "text-brand-orange" },
          ].map((s) => (
            <div key={s.label} className="stat-card">
              <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1.5">{s.label}</div>
              <div className={`text-[22px] font-bold leading-none ${s.cls}`}>{s.value}</div>
              <div className="text-[11px] text-ink-3 mt-1.5">belum ada transaksi</div>
            </div>
          ))}
        </div>
      )}

      {totals.map((t) => {
        const net = parseFloat(t.month_in) - parseFloat(t.month_out);
        return (
          <div key={t.currency} className="mb-5">
            {totals.length > 1 && (
              <h3 className="font-semibold text-[14px] text-navy mb-2">
                Mata Uang: <span className="font-mono">{t.currency}</span>
              </h3>
            )}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
              <div className="stat-card">
                <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1.5">Total saldo</div>
                <div className="text-[22px] font-bold leading-none">
                  {fmt(t.total_balance, t.currency)}
                </div>
                <div className="text-[11px] text-ink-3 mt-1.5">semua rekening aktif</div>
              </div>
              <div className="stat-card">
                <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1.5">Masuk bulan ini</div>
                <div className="text-[22px] font-bold leading-none text-good">
                  {fmt(t.month_in, t.currency)}
                </div>
                <div className="text-[11px] text-ink-3 mt-1.5">dari {t.tx_count} transaksi</div>
              </div>
              <div className="stat-card">
                <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1.5">Keluar bulan ini</div>
                <div className="text-[22px] font-bold leading-none text-bad">
                  {fmt(t.month_out, t.currency)}
                </div>
                <div className="text-[11px] text-ink-3 mt-1.5">dari {t.tx_count} transaksi</div>
              </div>
              <div className="stat-card">
                <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1.5">Selisih bulan ini</div>
                <div className={`text-[22px] font-bold leading-none ${
                  net >= 0 ? "text-good" : "text-bad"
                }`}>
                  {net >= 0 ? "+" : ""}{fmt(net, t.currency)}
                </div>
                <div className="text-[11px] text-ink-3 mt-1.5">masuk − keluar</div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Per Cabang */}
      <div className="card mb-4">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="font-semibold text-[15px] text-neutral-900">
              {session.role === "global" ? "Saldo per cabang" : "Saldo rekening cabang Anda"}
            </h3>
            <Hint className="mt-0.5">Satu baris = satu cabang untuk satu mata uang. Angka masuk/keluar dihitung dari tanggal 1 bulan ini.</Hint>
          </div>
          <Link href="/upload" className="btn btn-gold btn-sm"><Upload className="h-4 w-4" aria-hidden />Upload Mutasi</Link>
        </div>

        {!hasAnyData ? (
          <EmptyState
            icon={<Wallet className="h-6 w-6" aria-hidden />}
            title="Belum ada data rekening"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/cabang" className="btn btn-outline btn-sm"><Settings2 className="h-4 w-4" aria-hidden />Atur rekening</Link>
                <Link href="/upload" className="btn btn-gold btn-sm"><Upload className="h-4 w-4" aria-hidden />Upload Mutasi</Link>
              </div>
            }
          >
            Langkah pertama: daftarkan rekening bank cabang di <b>Pengaturan → Kelola Cabang</b>, lalu upload file mutasi rekening.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="text-left">Cabang</th>
                  <th className="text-left">Mata uang</th>
                  <th className="text-right">Saldo</th>
                  <th className="text-right">Masuk bln ini</th>
                  <th className="text-right">Keluar bln ini</th>
                  <th className="text-right">Jumlah rekening</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.branch_id}-${r.currency}`} >
                    <td className="py-2.5 px-2 font-medium">
                      {r.branch_name}{" "}
                      <span className="text-[10px] text-ink-3 font-normal">({r.branch_code})</span>
                    </td>
                    <td className="py-2.5 px-2 text-ink-3 font-mono text-[11px]">{r.currency}</td>
                    <td className="py-2.5 px-2 text-right font-semibold">
                      {fmt(r.total_balance, r.currency)}
                    </td>
                    <td className="py-2.5 px-2 text-right text-good">
                      {fmt(r.month_in, r.currency)}
                    </td>
                    <td className="py-2.5 px-2 text-right text-bad-2">
                      {fmt(r.month_out, r.currency)}
                    </td>
                    <td className="py-2.5 px-2 text-right text-ink-2">{r.account_count}</td>
                    <td className="py-2.5 px-2 text-right">
                      {session.role === "global" && (
                        <Link
                          href={`/laporan?branch_id=${r.branch_id}`}
                          className="btn btn-outline btn-sm whitespace-nowrap"
                        >
                          <FileBarChart className="h-3.5 w-3.5" aria-hidden />Lihat laporan
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Per Tipe Dana */}
      {segmentRows.length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-semibold text-[15px] text-neutral-900">Saldo per Tipe Dana</h3>
              <Hint className="mt-0.5">
                Rincian saldo dan uang masuk/keluar bulan ini untuk tiap kelompok dana di setiap cabang.
                Tombol <b>Kelola</b> membuka pengaturan rekening di kelompok dana tersebut.
              </Hint>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {session.role === "global" && (
                    <th className="text-left">Cabang</th>
                  )}
                  <th className="text-left">Tipe Dana</th>
                  <th className="text-left">Mata uang</th>
                  <th className="text-right">Saldo</th>
                  <th className="text-right">Masuk bln ini</th>
                  <th className="text-right">Keluar bln ini</th>
                  <th className="text-right">Isi</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {segmentRows.map((s, i) => {
                  const prevBranch = i > 0 ? segmentRows[i - 1].branch_id : null;
                  const isBranchBoundary = prevBranch !== null && prevBranch !== s.branch_id;
                  return (
                    <tr
                      key={`${s.branch_id}-${s.segment_id}-${s.currency}`}
                      className={`${
                        isBranchBoundary ? "dt-branch-start" : ""
                      }`}
                    >
                      {session.role === "global" && (
                        <td className="py-2 px-2 text-[11px] text-ink-2">
                          {prevBranch !== s.branch_id ? s.branch_name : (
                            <span className="text-ink-3">↳</span>
                          )}
                        </td>
                      )}
                      <td className="py-2 px-2 font-medium">{s.segment_name}</td>
                      <td className="py-2 px-2 text-ink-3 font-mono text-[11px]">{s.currency}</td>
                      <td className="py-2 px-2 text-right font-semibold">
                        {fmt(s.total_balance, s.currency)}
                      </td>
                      <td className="py-2 px-2 text-right text-good">
                        {fmt(s.month_in, s.currency)}
                      </td>
                      <td className="py-2 px-2 text-right text-bad-2">
                        {fmt(s.month_out, s.currency)}
                      </td>
                      <td className="py-2 px-2 text-right text-ink-2 text-[11px]">
                        {s.sub_count} sub-kelompok · {s.account_count} rekening
                      </td>
                      <td className="py-2 px-2 text-right">
                        {session.role === "global" && (
                          <Link
                            href={`/cabang/${s.branch_id}/tipe-dana/${s.segment_id}`}
                            className="btn btn-outline btn-sm whitespace-nowrap"
                          >
                            <Settings2 className="h-3.5 w-3.5" aria-hidden />Kelola
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
