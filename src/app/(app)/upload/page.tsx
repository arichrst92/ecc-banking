import { Archive, CheckCircle2, Eye, FileText, RotateCcw } from "lucide-react";
import Link from "next/link";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { query } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import { LoadingButton } from "@/components/loading-button";
import { FormPendingOverlay } from "@/components/form-pending-overlay";
import { uploadFileAction, deleteUploadAction, restoreUploadAction } from "./actions";

export const dynamic = "force-dynamic";

type RecentUpload = {
  id: number;
  filename: string;
  status: "pending" | "processing" | "success" | "failed";
  tx_inserted: number;
  tx_duplicates: number;
  parser_name: string;
  uploaded_at: string;
  branch_name: string;
  branch_code: string;
  segment_name: string;
  sub_name: string;
  bank: string;
  account_number: string;
  account_purpose: string;
  currency: string;
  opening_balance: string | null;
  closing_balance: string | null;
  archived_at: string | null;
  stuck: boolean;
};

export default async function UploadPage({
  searchParams,
}: {
  searchParams: { err?: string; msg?: string; arsip?: string; cabang?: string };
}) {
  const session = getSession()!;

  // Recent uploads (filter by branch kalau role branch)
  const showArchived = searchParams.arsip === "1";
  const conds = [showArchived ? "u.archived_at IS NOT NULL" : "u.archived_at IS NULL"];
  const params: unknown[] = [];
  if (session.role === "branch") {
    params.push(session.branchId);
    conds.push(`u.branch_id = $${params.length}`);
  }
  const where = `WHERE ${conds.join(" AND ")}`;
  // Per cabang tampil 15 upload terbaru; "Lihat semua" membuka seluruh upload cabang itu.
  const PER_BRANCH = 15;
  const expandBranch = Number(searchParams.cabang) || 0;
  params.push(PER_BRANCH, expandBranch);
  const pLimit = params.length - 1, pExpand = params.length;
  const recent = await query<RecentUpload & { branch_id: number; rn: number; branch_total: number; branch_pending: number }>(
    `SELECT * FROM (
       SELECT u.id, u.branch_id, u.filename, u.status, u.tx_inserted, u.tx_duplicates, u.parser_name,
              u.uploaded_at, u.currency, u.opening_balance, u.closing_balance, u.archived_at,
              (u.status = 'processing' AND u.uploaded_at < NOW() - INTERVAL '10 minutes') AS stuck,
              b.name AS branch_name, b.code AS branch_code,
              s.name AS segment_name, ss.name AS sub_name,
              a.bank, a.account_number, a.purpose AS account_purpose,
              ROW_NUMBER() OVER (PARTITION BY u.branch_id ORDER BY COALESCE(u.archived_at, u.uploaded_at) DESC)::INT AS rn,
              COUNT(*) OVER (PARTITION BY u.branch_id)::INT AS branch_total,
              COUNT(*) FILTER (
                WHERE u.status = 'pending'
                   OR (u.status = 'processing' AND u.uploaded_at < NOW() - INTERVAL '10 minutes')
              ) OVER (PARTITION BY u.branch_id)::INT AS branch_pending
         FROM uploads u
         JOIN accounts a ON a.id = u.account_id
         JOIN sub_segments ss ON ss.id = a.sub_segment_id
         JOIN segments s ON s.id = ss.segment_id
         JOIN branches b ON b.id = u.branch_id
         ${where}
     ) x
     WHERE x.rn <= $${pLimit} OR x.branch_id = $${pExpand}
     ORDER BY COALESCE(x.archived_at, x.uploaded_at) DESC`,
    params
  );

  // Kelompokkan per cabang — urutan cabang mengikuti upload terbarunya
  type Group = { branchId: number; name: string; code: string; total: number; pending: number; rows: typeof recent };
  const groupMap = new Map<number, Group>();
  for (const r of recent) {
    let g = groupMap.get(r.branch_id);
    if (!g) {
      g = { branchId: r.branch_id, name: r.branch_name, code: r.branch_code, total: r.branch_total, pending: r.branch_pending, rows: [] };
      groupMap.set(r.branch_id, g);
    }
    g.rows.push(r);
  }
  const groups = [...groupMap.values()];

  return (
    <>
      <Topbar
        title="Upload Mutasi"
        role={session.role}
        subtitle="Pilih file mutasi rekening (CSV atau PDF e-statement). Format baru dipelajari otomatis."
      />

      {searchParams.err && (
        <div className="card bg-[#fef3f2] border-[#f5c5c2] mb-4">
          <p className="text-[12px] text-bad-2">{searchParams.err}</p>
        </div>
      )}
      {searchParams.msg && (
        <div className="card bg-[#eef8f5] border-[#b8ddd8] mb-4">
          <p className="text-[12px] text-good">{searchParams.msg}</p>
        </div>
      )}

      <div className="card mb-5">
        <h3 className="font-semibold text-[14px] mb-2">Upload File Mutasi</h3>
        <p className="text-[12px] text-ink-3 mb-4">
          Drag-drop atau klik untuk pilih file. Sistem akan deteksi nomor rekening dari isi file
          dan tampilkan preview sebelum simpan.
        </p>

        <form action={uploadFileAction} className="space-y-3">
          <FormPendingOverlay
            title="Memproses File Mutasi"
            steps={[
              "Parse struktur file mutasi",
              "Deteksi format (AI bootstrap kalau format baru)",
              "Simpan ke database",
            ]}
            estimate="Estimasi 10–90 detik. Format baru perlu LLM analisa (~30-60 detik). Format dikenal langsung ~3-5 detik."
          />
          <label
            htmlFor="file-input"
            className="block border-2 border-dashed border-line rounded-2xl py-10 px-6 text-center cursor-pointer hover:border-brand-orange hover:bg-gradient-to-br hover:from-brand-50 hover:to-white transition-colors"
            id="file-label"
          >
            <div className="mb-2 flex justify-center text-neutral-400">
              <FileText className="h-10 w-10" id="file-icon" aria-hidden />
              <CheckCircle2 className="hidden h-10 w-10 text-green-600" id="file-icon-ok" aria-hidden />
            </div>
            <div className="font-semibold text-[14px] text-navy" id="file-title">
              Klik untuk pilih file
            </div>
            <div className="text-[11px] text-ink-3 mt-1" id="file-subtitle">
              Upload file CSV atau PDF dari mutasi perbankan bank apapun di sini
            </div>
            <input
              id="file-input"
              name="file"
              type="file"
              accept=".csv,.pdf,text/csv,application/pdf"
              required
              className="hidden"
            />
          </label>

          <div className="flex justify-end gap-2">
            <LoadingButton
              variant="gold"
              loadingText="Memproses... (parse + AI categorize)"
            >
              Deteksi &amp; Preview
            </LoadingButton>
          </div>
          <p className="text-[11px] text-ink-3 text-center">
            Format baru memakan waktu 10–30 detik (LLM analisa struktur + klasifikasi kategori).
            Format yang sudah dikenal: ~3-5 detik.
          </p>
          <p className="text-[11px] text-ink-3 text-center">
            Untuk PDF, gunakan e-statement asli hasil download dari internet banking.
            Hasil scan atau foto belum didukung.
          </p>

          <script
            dangerouslySetInnerHTML={{
              __html: `
                (function () {
                  const inp = document.getElementById('file-input');
                  const title = document.getElementById('file-title');
                  const subtitle = document.getElementById('file-subtitle');
                  const icon = document.getElementById('file-icon');
                  const iconOk = document.getElementById('file-icon-ok');
                  const label = document.getElementById('file-label');
                  inp.addEventListener('change', () => {
                    if (inp.files && inp.files[0]) {
                      const f = inp.files[0];
                      icon.classList.add('hidden'); iconOk.classList.remove('hidden');
                      title.textContent = f.name;
                      title.classList.remove('text-navy');
                      title.classList.add('text-good');
                      subtitle.textContent = (f.size / 1024).toFixed(1) + ' KB · klik untuk ganti file';
                      label.classList.remove('border-line');
                      label.classList.add('border-good', 'grad-soft');
                    }
                  });
                })();
              `,
            }}
          />
        </form>
      </div>

      <div className="card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-[14px]">{showArchived ? "Arsip Upload per Cabang" : "Upload per Cabang"}</h3>
          <Link href={showArchived ? "/upload" : "/upload?arsip=1"} className="btn btn-outline btn-sm">
            {showArchived ? "← Upload aktif" : (<><Archive className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Lihat Arsip</>)}
          </Link>
        </div>
        {showArchived && (
          <p className="mb-3 text-[11px] text-ink-3">
            Upload yang diarsipkan tidak dihitung di laporan. Klik <b>Pulihkan</b> untuk mengembalikan transaksinya.
          </p>
        )}
        {recent.length === 0 ? (
          <p className="text-[12px] text-ink-3">{showArchived ? "Arsip kosong." : "Belum ada upload."}</p>
        ) : (
          <div className="space-y-3">
            {groups.map((g) => (
              <details key={g.branchId} open className="overflow-hidden rounded-xl border border-neutral-200">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 bg-neutral-50 px-3 py-2.5 hover:bg-neutral-100 [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[13px] font-semibold text-neutral-900">{g.name}</span>
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-neutral-500 ring-1 ring-neutral-200">{g.code}</span>
                  </span>
                  <span className="flex items-center gap-2 text-[11px] text-neutral-500">
                    {g.pending > 0 && <span className="chip chip-amber">{g.pending} perlu ditinjau</span>}
                    <span>{g.total} upload</span>
                  </span>
                </summary>
                <div className="overflow-x-auto">
                  <table className="w-full text-[12px]">
                    <thead>
                      <tr className="border-b border-line">
                        <th className="text-left py-2 px-2 text-[10px] uppercase tracking-wider text-ink-3 font-medium">Waktu</th>
                        <th className="text-left py-2 px-2 text-[10px] uppercase tracking-wider text-ink-3 font-medium">Path Akun</th>
                        <th className="text-left py-2 px-2 text-[10px] uppercase tracking-wider text-ink-3 font-medium">File</th>
                        <th className="text-right py-2 px-2 text-[10px] uppercase tracking-wider text-ink-3 font-medium">Saldo Awal → Akhir</th>
                        <th className="text-center py-2 px-2 text-[10px] uppercase tracking-wider text-ink-3 font-medium">Status</th>
                        <th className="text-right py-2 px-2 text-[10px] uppercase tracking-wider text-ink-3 font-medium">Trx</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.rows.map((r) => (
                        <tr key={r.id} className="border-b border-line hover:bg-cream">
                          <td className="py-2.5 px-2 text-ink-3 whitespace-nowrap">{formatDateTime(r.uploaded_at)}</td>
                          <td className="py-2.5 px-2 text-[11px]">
                            <div className="text-ink-2 leading-tight">
                              <span className="text-ink-3">›</span> {r.segment_name}
                            </div>
                            <div className="text-ink-2 leading-tight">
                              <span className="text-ink-3">›</span> {r.sub_name}
                            </div>
                            <div className="text-ink-2 leading-tight font-medium">
                              <span className="text-ink-3">›</span> {r.bank} {r.account_number.slice(-4)}
                            </div>
                            <div className="text-[10px] text-ink-3 italic">{r.account_purpose} · {r.currency}</div>
                          </td>
                          <td className="py-2.5 px-2 text-ink-2 text-[11px]">
                            <div>{r.filename}</div>
                            <div className="text-[10px] text-ink-3">{r.parser_name}</div>
                          </td>
                          <td className="py-2.5 px-2 text-right text-[11px] text-ink-2">
                            <div>{formatMoney(r.opening_balance, r.currency)}</div>
                            <div className="text-good">→ {formatMoney(r.closing_balance, r.currency)}</div>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <span
                              className={`chip ${
                                r.status === "success"
                                  ? "chip-green"
                                  : r.status === "pending"
                                  ? "chip-amber"
                                  : r.status === "processing"
                                  ? "chip-blue"
                                  : "chip-red"
                              }`}
                            >
                              {r.status}
                            </span>
                            {r.archived_at && <div className="mt-1"><span className="chip chip-gray">diarsipkan</span></div>}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <div className="font-semibold">{r.tx_inserted}</div>
                            {r.tx_duplicates > 0 && (
                              <div className="text-[10px] text-ink-3">+{r.tx_duplicates} dup</div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <div className="inline-flex gap-1.5">
                              {r.status === "pending" && (
                                <Link href={`/upload/${r.id}`} className="btn btn-outline btn-sm">
                                  Review
                                </Link>
                              )}
                              {r.status === "success" && r.tx_inserted > 0 && !r.archived_at && (
                                <Link
                                  href={`/transaksi?upload_id=${r.id}`}
                                  className="btn btn-primary btn-sm"
                                >
                                  <Eye className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Lihat Transaksi
                                </Link>
                              )}
                              {r.archived_at ? (
                                <form action={restoreUploadAction.bind(null, r.id)} className="inline">
                                  <LoadingButton
                                    variant="success"
                                    size="sm"
                                    loadingText="Memulihkan..."
                                    confirm={`Pulihkan upload "${r.filename}" beserta transaksinya?`}
                                  >
                                    <RotateCcw className="mr-1 inline-block h-4 w-4 align-[-3px]" aria-hidden />Pulihkan
                                  </LoadingButton>
                                </form>
                              ) : (r.status !== "processing" || r.stuck) && (
                                <form action={deleteUploadAction.bind(null, r.id)} className="inline">
                                  <LoadingButton
                                    variant="danger"
                                    size="sm"
                                    loadingText="Memproses..."
                                    confirm={
                                      r.status === "success"
                                        ? `Arsipkan upload "${r.filename}"?\n\n${r.tx_inserted} transaksi akan disembunyikan dari semua laporan dan saldo akun dihitung ulang.\n\nBisa dipulihkan kapan saja dari menu Arsip.`
                                        : `Hapus upload "${r.filename}"?\n\nUpload ini masih ${r.stuck ? "macet di processing" : r.status}, belum ada transaksi tersimpan.`
                                    }
                                  >
                                    {r.status === "success" ? "Arsipkan" : "Hapus"}
                                  </LoadingButton>
                                </form>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {g.total > g.rows.length && (
                  <div className="border-t border-neutral-100 px-3 py-2 text-right">
                    <Link
                      href={`/upload?${showArchived ? "arsip=1&" : ""}cabang=${g.branchId}`}
                      className="text-[12px] font-medium text-brand-600 hover:underline"
                    >
                      Lihat semua {g.total} upload {g.name} →
                    </Link>
                  </div>
                )}
              </details>
            ))}
          </div>
        )}
      </div>

    </>
  );
}
