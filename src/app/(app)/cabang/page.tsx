import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronRight, KeyRound, Landmark, Plus, Search, User, Wallet } from "lucide-react";
import { Topbar } from "@/components/topbar";
import { PageHelp } from "@/components/page-help";
import { getSession } from "@/lib/session";
import { query } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { LoadingButton } from "@/components/loading-button";
import { createBranchAction } from "./actions";

export const dynamic = "force-dynamic";

type BranchRow = {
  id: number;
  name: string;
  code: string;
  pic_name: string;
  pic_phone: string | null;
  status: "aktif" | "nonaktif" | "review";
  account_count: number;
  saldo_summary: Array<{ currency: string; total: string }>;
  last_upload_at: string | null;
  code_not_set: boolean;
};

const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  aktif: { text: "Aktif", cls: "chip-green" },
  review: { text: "Sedang ditinjau", cls: "chip-amber" },
  nonaktif: { text: "Nonaktif", cls: "chip-gray" },
};

function sejak(iso: string | null): string {
  if (!iso) return "belum pernah upload";
  const hari = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (hari <= 0) return "upload hari ini";
  if (hari === 1) return "upload kemarin";
  if (hari < 30) return `upload ${hari} hari lalu`;
  return `upload ${Math.floor(hari / 30)} bulan lalu`;
}

export default async function CabangPage({
  searchParams,
}: {
  searchParams: { show?: string; q?: string; err?: string; msg?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const q = (searchParams.q ?? "").trim();
  const branches = await query<BranchRow>(
    `SELECT b.id, b.name, b.code, b.pic_name, b.pic_phone, b.status,
            (SELECT COUNT(*)::INT FROM accounts a WHERE a.branch_id = b.id) AS account_count,
            COALESCE((
              SELECT json_agg(json_build_object('currency', s.currency, 'total', s.total::TEXT) ORDER BY s.currency)
                FROM (SELECT a.currency, SUM(a.current_balance) AS total
                        FROM accounts a WHERE a.branch_id = b.id AND a.status = 'aktif'
                       GROUP BY a.currency) s
            ), '[]'::json) AS saldo_summary,
            (SELECT MAX(uploaded_at)::TEXT FROM uploads u WHERE u.branch_id = b.id AND u.archived_at IS NULL) AS last_upload_at,
            COALESCE((SELECT code_hash LIKE 'PLACEHOLDER%' FROM auth_codes ac
                       WHERE ac.scope = 'branch' AND ac.branch_id = b.id AND ac.is_active LIMIT 1), true) AS code_not_set
       FROM branches b
      WHERE ($1 = '' OR b.name ILIKE '%' || $1 || '%' OR b.code ILIKE '%' || $1 || '%' OR b.pic_name ILIKE '%' || $1 || '%')
      ORDER BY CASE b.status WHEN 'aktif' THEN 0 WHEN 'review' THEN 1 ELSE 2 END, b.name`,
    [q]
  );

  const showForm = searchParams.show === "form";
  const aktif = branches.filter((b) => b.status === "aktif").length;
  const totalRek = branches.reduce((s, b) => s + b.account_count, 0);

  return (
    <>
      <Topbar
        title="Kelola Cabang"
        role={session.role}
        subtitle="Pilih cabang untuk mengatur rekening bank-nya, atau tambah cabang baru."
      />

      <PageHelp
        intro={
          <>
            Daftar semua cabang gereja. Setiap cabang punya <b>Tipe Dana</b> (kelompok dana) yang berisi <b>rekening bank</b>.
            Rekening harus terdaftar di sini dulu sebelum mutasinya bisa di-upload.
          </>
        }
        steps={[
          <>Klik kartu cabang untuk membuka halaman pengaturannya.</>,
          <>Di halaman cabang: tambahkan <b>Tipe Dana</b> (mis. Dana Umum), lalu <b>rekening bank</b> di dalamnya.</>,
          <>Cabang baru dibuat lewat tombol <b>Tambah cabang</b>. Jangan lupa buatkan kodenya di menu <b>Kode Akses</b>.</>,
        ]}
        terms={[
          { term: "Belum ada rekening", desc: "cabang belum bisa upload mutasi sampai rekening ditambahkan." },
          { term: "Kode akses belum diatur", desc: "pengurus cabang belum bisa masuk ke aplikasi." },
        ]}
      />

      {searchParams.err && (
        <div className="mb-4 flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {searchParams.err}
        </div>
      )}
      {searchParams.msg && (
        <div className="mb-4 flex gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {searchParams.msg}
        </div>
      )}

      {/* Aksi utama: cari + tambah */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form className="flex min-w-0 flex-1 basis-[240px] items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 focus-within:ring-2 focus-within:ring-brand-500">
          <Search className="h-4 w-4 shrink-0 text-neutral-400" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Cari nama cabang, kode, atau penanggung jawab…"
            className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
          />
        </form>
        {!showForm && (
          <Link href="/cabang?show=form" className="btn btn-primary">
            <Plus className="h-4 w-4" /> Tambah cabang
          </Link>
        )}
      </div>

      {/* Form tambah cabang — hanya isian penting, sisanya di "lanjutan" */}
      {showForm && (
        <form action={createBranchAction} className="card mb-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">Tambah cabang baru</h2>
            <p className="text-sm text-neutral-500">Setelah disimpan, Anda langsung diarahkan untuk menambah rekening bank cabang ini.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block md:col-span-2">
              <span className="form-label">Nama cabang</span>
              <input name="name" className="form-input" placeholder="Mis. ECC Jakarta Pusat" required autoFocus />
            </label>
            <label className="block">
              <span className="form-label">Kode singkat</span>
              <input name="code" className="form-input uppercase" placeholder="Mis. JKT-P" pattern="[A-Za-z0-9\-]{2,16}" required />
              <span className="mt-1 block text-xs text-neutral-500">Singkatan unik 2–16 huruf/angka, boleh pakai strip.</span>
            </label>
            <label className="block">
              <span className="form-label">Penanggung jawab</span>
              <input name="pic_name" className="form-input" placeholder="Mis. Bpk. Andreas" required />
            </label>
            <label className="block">
              <span className="form-label">No. WhatsApp penanggung jawab</span>
              <input name="pic_phone" className="form-input" placeholder="+6281234567890" />
            </label>
            <label className="block">
              <span className="form-label">Status</span>
              <select name="status" className="form-select" defaultValue="aktif">
                <option value="aktif">Aktif — dipakai sehari-hari</option>
                <option value="review">Sedang ditinjau</option>
                <option value="nonaktif">Nonaktif — tidak dipakai lagi</option>
              </select>
            </label>
            <label className="block md:col-span-2">
              <span className="form-label">Catatan (boleh dikosongkan)</span>
              <textarea name="notes" className="form-textarea" rows={2} />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Link href="/cabang" className="btn btn-outline">Batal</Link>
            <LoadingButton variant="primary" loadingText="Menyimpan...">Simpan & lanjut tambah rekening</LoadingButton>
          </div>
        </form>
      )}

      {/* Ringkasan singkat */}
      <p className="mb-3 text-sm text-neutral-500">
        {q ? <>Hasil pencarian &ldquo;{q}&rdquo;: </> : null}
        <b className="text-neutral-800">{branches.length}</b> cabang · <b className="text-neutral-800">{aktif}</b> aktif ·{" "}
        <b className="text-neutral-800">{totalRek}</b> rekening
        {q && (
          <Link href="/cabang" className="ml-2 font-medium text-brand-600 hover:underline">Hapus pencarian</Link>
        )}
      </p>

      {branches.length === 0 ? (
        <div className="card py-12 text-center text-sm text-neutral-500">
          {q ? "Tidak ada cabang yang cocok." : "Belum ada cabang."}{" "}
          <Link href="/cabang?show=form" className="font-medium text-brand-600 hover:underline">Tambah cabang</Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {branches.map((b) => {
            const st = STATUS_LABEL[b.status] ?? STATUS_LABEL.aktif;
            return (
              <Link
                key={b.id}
                href={`/cabang/${b.id}`}
                className={`group card flex flex-col gap-3 transition hover:border-brand-300 hover:shadow-md ${b.status === "nonaktif" ? "opacity-70" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-base font-semibold text-neutral-900 group-hover:text-brand-700">{b.name}</span>
                      <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] text-neutral-500">{b.code}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-sm text-neutral-500">
                      <User className="h-3.5 w-3.5" /> {b.pic_name}
                    </div>
                  </div>
                  <span className={`chip shrink-0 ${st.cls}`}>{st.text}</span>
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  <span className="inline-flex items-center gap-1.5 text-neutral-700">
                    <Landmark className="h-4 w-4 text-neutral-400" /> {b.account_count} rekening
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-900">
                    <Wallet className="h-4 w-4 text-neutral-400" />
                    {b.saldo_summary.length === 0 ? <span className="font-normal text-neutral-400">—</span> : b.saldo_summary.map((s) => formatMoney(s.total, s.currency)).join(" · ")}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-xs text-neutral-500">
                  <span>{sejak(b.last_upload_at)}</span>
                  <span className="flex items-center gap-2">
                    {b.account_count === 0 && <span className="chip chip-amber">Belum ada rekening</span>}
                    {b.code_not_set && (
                      <span className="chip chip-amber inline-flex items-center gap-1"><KeyRound className="h-3 w-3" /> Kode akses belum diatur</span>
                    )}
                    <span className="inline-flex items-center font-medium text-brand-600">
                      Atur <ChevronRight className="h-4 w-4" />
                    </span>
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
