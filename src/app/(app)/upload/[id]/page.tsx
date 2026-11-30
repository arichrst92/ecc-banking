import { AlertTriangle, Bot, Check, CheckCircle2, Clock, Landmark, Pin, Sparkles, Type, XCircle } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { PageHelp, Hint } from "@/components/page-help";
import { getSession } from "@/lib/session";
import { db, queryOne, query } from "@/lib/db";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { readUploadFile } from "@/lib/upload-storage";
import { detectAndParse } from "@/parsers/registry";
import { batchCategorize, type BatchCategorizeResult } from "@/parsers/ai-categorizer";
import type { ParsedTransaction } from "@/parsers/types";
import { computeDupHash } from "@/lib/dup-hash";
import type { Category } from "@/lib/types";
import { LoadingButton } from "@/components/loading-button";
import { confirmUploadAction, cancelUploadAction } from "./actions";

export const dynamic = "force-dynamic";

type UploadRow = {
  id: number;
  account_id: number;
  branch_id: number;
  filename: string;
  parser_name: string;
  format_profile_id: number | null;
  status: "pending" | "processing" | "success" | "failed";
  storage_path: string | null;
  date_from: string;
  date_to: string;
  currency: string;
  opening_balance: string | null;
  closing_balance: string | null;
  total_debit_period: string | null;
  total_credit_period: string | null;
  total_debit_count: number | null;
  total_credit_count: number | null;
  tx_count: number;
  uploaded_at: string;
  // joined
  bank: string;
  account_number: string;
  account_holder: string;
  purpose: string;
  account_currency: string | null;
  branch_name: string;
  branch_code: string;
  segment_name: string;
  segment_id: number;
  sub_name: string;
  sub_id: number;
};

export default async function UploadPreviewPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { llm?: string; profile?: string };
}) {
  const session = getSession()!;
  const uploadId = Number(params.id);
  if (isNaN(uploadId)) notFound();

  const u = await queryOne<UploadRow>(
    `SELECT u.id, u.account_id, u.branch_id, u.filename, u.parser_name, u.format_profile_id,
            u.status, u.storage_path, u.date_from, u.date_to, u.currency,
            u.opening_balance, u.closing_balance,
            u.total_debit_period, u.total_credit_period,
            u.total_debit_count, u.total_credit_count,
            u.tx_count, u.uploaded_at,
            a.bank, a.account_number, a.account_holder, a.purpose,
            a.currency AS account_currency,
            b.name AS branch_name, b.code AS branch_code,
            s.id AS segment_id, s.name AS segment_name,
            ss.id AS sub_id, ss.name AS sub_name
       FROM uploads u
       JOIN accounts a ON a.id = u.account_id
       JOIN sub_segments ss ON ss.id = a.sub_segment_id
       JOIN segments s ON s.id = ss.segment_id
       JOIN branches b ON b.id = u.branch_id
      WHERE u.id = $1`,
    [uploadId]
  );

  if (!u) notFound();

  // RBAC
  if (session.role === "branch" && u.branch_id !== session.branchId) {
    redirect("/upload?err=Akses%20ditolak");
  }

  // Status guards
  if (u.status === "success") {
    redirect(`/transaksi?upload_id=${u.id}`);
  }
  if (u.status === "failed") {
    redirect(`/upload?err=${encodeURIComponent(`Upload ${u.id} gagal — silakan upload ulang`)}`);
  }

  // Read file dan parse ulang untuk preview semua transaksi + AI categorize
  let sampleTxs: ParsedTransaction[] = [];
  let parseError: string | null = null;
  let catCache: BatchCategorizeResult | null = null;
  let catError: string | null = null;

  if (u.storage_path) {
    try {
      const content = await readUploadFile(u.storage_path);
      const detected = await detectAndParse(content, u.filename, {
        actor_role: session.role,
        allow_llm_fallback: false,
        force_profile_id: u.format_profile_id, // bypass detect, langsung pakai profile yg tersimpan
      });
      sampleTxs = detected.result.transactions;

      // Load categories untuk classification
      const categories = await query<Category>(
        `SELECT * FROM categories ORDER BY priority ASC, name ASC`
      );

      // Check cache di uploads row
      const cachedRow = await queryOne<{ categorization_cache: BatchCategorizeResult | null }>(
        `SELECT categorization_cache FROM uploads WHERE id = $1`, [u.id]
      );
      if (cachedRow?.categorization_cache) {
        catCache = cachedRow.categorization_cache;
      } else {
        // Belum ada cache: jalankan batch categorize (AI atau keyword fallback)
        try {
          catCache = await batchCategorize(u.account_id, sampleTxs, categories);
          // Persist cache + cost
          await db.query(
            `UPDATE uploads
                SET categorization_cache = $1::jsonb,
                    ai_categorization_cost_usd = $2
              WHERE id = $3`,
            [JSON.stringify(catCache), catCache.cost_usd.toFixed(4), u.id]
          );
        } catch (e: any) {
          catError = e.message ?? String(e);
        }
      }
    } catch (e: any) {
      parseError = e.message ?? String(e);
    }
  } else {
    parseError = "File hilang dari penyimpanan";
  }

  // Balance computation (preview)
  const open = parseFloat(u.opening_balance ?? "0");
  const sumCredit = sampleTxs.reduce((s, t) => s + t.credit, 0);
  const sumDebit = sampleTxs.reduce((s, t) => s + t.debit, 0);
  const computedClose = open + sumCredit - sumDebit;
  const close = parseFloat(u.closing_balance ?? "0");
  const balanceOk = u.closing_balance !== null ? Math.abs(close - computedClose) <= 1 : null;

  const currencyMismatch = u.account_currency !== u.currency;

  return (
    <>
      <div className="mb-4">
        <Link href="/upload" className="btn btn-outline btn-sm">
          ← Kembali ke Upload
        </Link>
      </div>

      <Topbar
        title="Tinjau Upload"
        role={session.role}
        subtitle={`File ${u.filename} · di-upload ${formatDateTime(u.uploaded_at)}`}
      />

      <PageHelp
        intro={
          <>
            Ini <b>pratinjau</b> isi file mutasi — <b>belum disimpan</b>. Periksa rekening, saldo, dan daftar transaksi di bawah.
            Jika sudah benar, klik <b>Simpan transaksi</b> di bagian paling bawah.
          </>
        }
        steps={[
          <>Pastikan <b>rekening yang terdeteksi</b> sesuai dengan rekening di file (nomor &amp; nama bank).</>,
          <>Lihat kotak <b>Cek saldo</b>: jika <b>Cocok</b>, semua transaksi terbaca lengkap. Jika <b>Tidak cocok</b>, kemungkinan ada baris yang terlewat — cek file asli.</>,
          <>Periksa kolom <b>Kategori</b>. Kategori bisa diubah per transaksi nanti di menu <b>Transaksi</b>.</>,
          <>Klik <b>Simpan transaksi</b>. Jika file salah, klik <b>Batalkan upload</b> (file dihapus, tidak ada data tersimpan).</>,
        ]}
        terms={[
          { term: "Debit", desc: "uang keluar dari rekening (merah)." },
          { term: "Kredit", desc: "uang masuk ke rekening (hijau)." },
          { term: "Saldo", desc: "sisa uang di rekening setelah transaksi tersebut." },
          { term: "Warna kategori", desc: "hijau = sistem yakin, kuning = cukup yakin, merah = kurang yakin (sebaiknya dicek)." },
        ]}
      />

      {searchParams.llm === "1" && (
        <div className="card mb-4 border-blue-200 bg-gradient-to-br from-blue-50 to-white">
          <h3 className="font-semibold text-[13px] text-blue-700 mb-1">
            <Sparkles className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Format bank baru berhasil dipelajari
          </h3>
          <p className="text-[12px] text-neutral-700">
            Ini pertama kalinya format file seperti ini di-upload, jadi sistem mempelajarinya otomatis
            (disimpan sebagai <strong>{searchParams.profile ?? "format baru"}</strong>).
            Mohon periksa pratinjau di bawah lebih teliti. Upload berikutnya dengan format yang sama akan jauh lebih cepat.
          </p>
        </div>
      )}

      {parseError && (
        <div className="card bg-red-50 border-red-200 mb-4">
          <p className="text-[12px] text-bad-2"><AlertTriangle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />File tidak bisa dibaca dengan benar: {parseError}</p>
        </div>
      )}

      {/* Detection panel */}
      <div className="card mb-4 grad-soft">
        <div className="text-[11px] uppercase tracking-wider text-ink-3 font-semibold mb-2">
          <CheckCircle2 className="mr-1 inline-block h-4 w-4 align-[-3px] text-green-600" aria-hidden />Rekening yang terdeteksi dari file
        </div>
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white flex items-center justify-center text-lg shrink-0">
            <Landmark className="h-5 w-5" aria-hidden />
          </div>
          <div className="flex-1">
            <div className="font-semibold text-navy text-[14px]">
              No. Rekening: {u.account_number}
            </div>
            <div className="text-[11px] text-ink-3">
              Dibaca dari bagian atas file mutasi dan cocok dengan rekening yang terdaftar
            </div>
          </div>
          <span className="chip chip-green">Terdaftar</span>
        </div>

        <div className="mt-4 pt-3 border-t border-brand-100">
          <div className="text-[11px] uppercase tracking-wider text-ink-3 font-semibold mb-2">
            Transaksi akan masuk ke
          </div>
          <div className="flex items-center gap-1.5 flex-wrap text-[12px] mb-3 bg-white/60 rounded-lg px-3 py-2">
            <Link href={`/cabang/${u.branch_id}`} className="font-medium text-ink hover:text-brand-orange">
              {u.branch_name}
            </Link>
            <span className="text-ink-3">›</span>
            <Link
              href={`/cabang/${u.branch_id}/tipe-dana/${u.segment_id}`}
              className="font-medium text-ink hover:text-brand-orange"
            >
              {u.segment_name}
            </Link>
            <span className="text-ink-3">›</span>
            <Link
              href={`/cabang/${u.branch_id}/tipe-dana/${u.segment_id}/sub/${u.sub_id}`}
              className="font-medium text-ink hover:text-brand-orange"
            >
              {u.sub_name}
            </Link>
            <span className="text-ink-3">›</span>
            <span className="font-semibold text-brand-orange">{u.bank} {u.account_number.slice(-4)}</span>
          </div>

          <div className="text-[11px] uppercase tracking-wider text-ink-3 font-semibold mb-2">
            Detail rekening
          </div>
          <div className="flex items-center gap-2 flex-wrap text-[13px]">
            <span className="font-semibold">{u.bank} — {u.account_number}</span>
            <span className="text-ink-2">a.n. {u.account_holder}</span>
            <span className="chip chip-purple"><Pin className="mr-0.5 inline-block h-3 w-3 align-[-2px]" aria-hidden />{u.purpose}</span>
            <span className="chip chip-amber">{u.currency}</span>
          </div>
        </div>

        {currencyMismatch && (
          <div className="mt-3 p-2 bg-red-50 border border-red-200 rounded text-[11px] text-bad-2">
            <AlertTriangle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Mata uang tidak sama: file memakai <strong>{u.currency}</strong>, sedangkan rekening terdaftar memakai{" "}
            <strong>{u.account_currency}</strong>. Upload ini tidak bisa disimpan — periksa apakah file-nya benar.
          </div>
        )}
      </div>

      {/* Period + balance summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div className="stat-card">
          <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1">Periode mutasi</div>
          <div className="text-[13px] font-semibold text-navy">
            {formatDate(u.date_from)} —<br />{formatDate(u.date_to)}
          </div>
        </div>
        <div className="stat-card">
          <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1">Saldo awal</div>
          <div className="text-[16px] font-bold">{formatMoney(u.opening_balance, u.currency)}</div>
        </div>
        <div className="stat-card">
          <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1">Saldo akhir</div>
          <div className="text-[16px] font-bold">{formatMoney(u.closing_balance, u.currency)}</div>
        </div>
        <div className="stat-card">
          <div className="text-[10px] uppercase tracking-wider text-ink-3 mb-1">Jumlah transaksi</div>
          <div className="text-[22px] font-bold">{u.tx_count}</div>
          <div className="text-[10px] text-ink-3 mt-0.5">
            {u.total_credit_count ?? 0} masuk · {u.total_debit_count ?? 0} keluar
          </div>
        </div>
      </div>

      {/* Balance check */}
      {u.opening_balance !== null && u.closing_balance !== null && (
        <div
          className={`card mb-4 ${
            balanceOk === false
              ? "bg-red-50 border-red-200"
              : balanceOk === true
              ? "bg-green-50 border-green-200"
              : ""
          }`}
        >
          <div className="text-[12px] font-semibold mb-2">
            Cek saldo{" "}{balanceOk === true ? (<span className="text-green-700"><CheckCircle2 className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Cocok — semua transaksi terbaca lengkap</span>) : balanceOk === false ? (<span className="text-red-700"><XCircle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Tidak cocok</span>) : (<Clock className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />)}
          </div>
          <div className="text-[11px] text-ink-2 space-y-1">
            <div>Saldo awal: <strong>{formatMoney(open, u.currency)}</strong></div>
            <div>+ Total uang masuk: <strong>{formatMoney(sumCredit, u.currency)}</strong></div>
            <div>− Total uang keluar: <strong>{formatMoney(sumDebit, u.currency)}</strong></div>
            <div>= Saldo akhir menurut hitungan: <strong>{formatMoney(computedClose, u.currency)}</strong></div>
            <div>Saldo akhir tertulis di file: <strong>{formatMoney(close, u.currency)}</strong></div>
            {balanceOk === false && (
              <div className="text-bad-2 mt-2">
                <AlertTriangle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Selisih {formatMoney(Math.abs(close - computedClose), u.currency)}.
                Kemungkinan ada transaksi yang tidak terbaca. Tetap bisa disimpan, tapi sebaiknya cocokkan dengan file asli.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Categorization status banner */}
      {catError && (
        <div className="card bg-red-50 border-red-200 mb-4">
          <p className="text-[12px] text-bad-2">
            <strong>Penentuan kategori otomatis gagal:</strong> {catError}
            <br />
            <span className="text-[11px]">
              Saat disimpan, kategori ditentukan dari kata kunci di menu Kategori. Anda tetap bisa mengubah kategori di menu Transaksi.
            </span>
          </p>
        </div>
      )}

      {catCache && (
        <div className={`card mb-4 ${
          catCache.method === "ai" ? "border-blue-200 bg-gradient-to-br from-blue-50 to-white" : "border-amber-200 bg-gradient-to-br from-amber-50 to-white"
        }`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1">
              <h3 className="font-semibold text-[13px] mb-1">
                {catCache.method === "ai" ? (<><Bot className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Kategori ditentukan otomatis oleh AI</>) : (<><Type className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Kategori ditentukan dari kata kunci</>)}
              </h3>
              <p className="text-[11px] text-ink-2">
                {catCache.method === "ai"
                  ? "Sistem membaca keterangan tiap transaksi lalu memilihkan kategori yang paling cocok."
                  : "Kategori dipilih berdasarkan kata kunci yang diatur di menu Kategori."}
                {" "}Semua kategori bisa diubah per transaksi setelah disimpan, di menu Transaksi.
              </p>
            </div>
            {(() => {
              const aiCount = Object.values(catCache.classifications).filter((c) => c.method === "ai").length;
              const kwCount = Object.values(catCache.classifications).filter((c) => c.method === "keyword").length;
              return (
                <div className="text-right text-[10px] text-ink-3 shrink-0">
                  <div>{aiCount} oleh AI</div>
                  <div>{kwCount} dari kata kunci</div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* All transactions with classification */}
      <div className="card mb-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-semibold text-[15px] text-neutral-900">
            Daftar transaksi di file ({sampleTxs.length})
          </h3>
          <div className="text-[12px] text-ink-3">
            Masuk / keluar: <span className="text-good font-semibold">
              +{formatMoney(sampleTxs.reduce((s, t) => s + t.credit, 0), u.currency)}
            </span>
            {" / "}
            <span className="text-bad-2 font-semibold">
              −{formatMoney(sampleTxs.reduce((s, t) => s + t.debit, 0), u.currency)}
            </span>
          </div>
        </div>

        <div className="table-wrap max-h-[600px] overflow-y-auto">
          <table className="data-table data-table-sm data-table-sticky">
            <thead>
              <tr>
                <th className="text-left">#</th>
                <th className="text-left">Tanggal</th>
                <th className="text-left min-w-[220px]">Keterangan</th>
                <th className="text-left">Kategori</th>
                <th className="text-right">Keluar (Debit)</th>
                <th className="text-right">Masuk (Kredit)</th>
                <th className="text-right">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {sampleTxs.map((t, i) => {
                const hash = computeDupHash(
                  u.account_id, t.tx_date, t.debit, t.credit, t.description_normalized
                );
                const cls = catCache?.classifications[hash];
                return (
                  <tr key={i}>
                    <td className="py-1.5 px-2 text-ink-3 text-[10px]">{i + 1}</td>
                    <td className="py-1.5 px-2 text-ink-3 whitespace-nowrap">
                      {formatDate(t.tx_date)}
                      {t.tx_time && (
                        <div className="text-[9px] text-ink-3">{t.tx_time}</div>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-ink-2 text-[11px] max-w-md">
                      <span className="line-clamp-2" title={t.description}>{t.description}</span>
                    </td>
                    <td className="py-1.5 px-2">
                      {cls ? (
                        <div title={`Dipilih ${cls.method === "ai" ? "oleh AI" : "dari kata kunci"} · keyakinan ${(cls.confidence * 100).toFixed(0)}%\n${cls.reason}`}>
                          <span className="chip" style={{
                            background: cls.confidence >= 0.7 ? "#f0fdf4" : cls.confidence >= 0.5 ? "#fffbeb" : "#fef2f2",
                            color: cls.confidence >= 0.7 ? "#15803d" : cls.confidence >= 0.5 ? "#b45309" : "#b91c1c",
                          }}>
                            {cls.method === "ai" ? <Bot className="mr-0.5 inline-block h-3 w-3 align-[-2px]" aria-hidden /> : null}{cls.category_name}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-ink-3 italic">—</span>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-right text-bad-2 whitespace-nowrap">
                      {t.debit > 0 ? formatMoney(t.debit, u.currency) : ""}
                    </td>
                    <td className="py-1.5 px-2 text-right text-good whitespace-nowrap">
                      {t.credit > 0 ? formatMoney(t.credit, u.currency) : ""}
                    </td>
                    <td className="py-1.5 px-2 text-right text-ink-3 whitespace-nowrap text-[11px]">
                      {t.balance !== null ? formatMoney(t.balance, u.currency) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Hint className="mt-2">
          Geser tabel ke bawah untuk melihat semua baris. Arahkan kursor ke label kategori untuk melihat alasan pemilihannya.
          Warna label: hijau = yakin, kuning = cukup yakin, merah = sebaiknya dicek.
        </Hint>
      </div>

      {/* Action buttons */}
      <div className="card grad-soft">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="text-[12px] text-ink-2 flex-1 min-w-[280px]">
            <p className="font-semibold text-[14px] text-neutral-900">Sudah sesuai?</p>
            <p className="text-ink-3 mt-1">
              Klik <strong>Simpan transaksi</strong> untuk mencatat <strong>{u.tx_count}</strong> transaksi beserta kategorinya.
              Transaksi yang sudah pernah di-upload sebelumnya otomatis dilewati (tidak dobel).
            </p>
            {currencyMismatch && (
              <p className="text-bad-2 mt-2 font-medium">
                <AlertTriangle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Tidak bisa disimpan: mata uang file ({u.currency}) berbeda dengan rekening ({u.account_currency}).
              </p>
            )}
            {parseError && (
              <p className="text-bad-2 mt-2 font-medium">
                <AlertTriangle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Tidak bisa disimpan: file tidak terbaca dengan benar ({parseError}).
              </p>
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            <form action={cancelUploadAction.bind(null, u.id)} className="inline">
              <LoadingButton
                variant="danger"
                loadingText="Menghapus..."
                confirm="Batalkan upload ini? File akan dihapus dan tidak ada transaksi yang disimpan."
              >
                <XCircle className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Batalkan upload
              </LoadingButton>
            </form>
            <form action={confirmUploadAction.bind(null, u.id)} className="inline">
              <LoadingButton
                variant="gold"
                loadingText="Menyimpan transaksi..."
                disabled={!!currencyMismatch || !!parseError}
              >
                <Check className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Simpan transaksi
              </LoadingButton>
            </form>
          </div>
        </div>
      </div>
    </>
  );
}
