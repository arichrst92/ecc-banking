import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, Trash2 } from "lucide-react";
import { LoadingButton } from "@/components/loading-button";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { queryOne } from "@/lib/db";
import type { Account, Branch, Segment, SubSegment } from "@/lib/types";
import { createAccountAction, updateAccountAction, deleteAccountAction } from "./actions";

export const dynamic = "force-dynamic";

const BANK_OPTIONS = ["BCA", "Mandiri", "BNI", "BRI", "CIMB Niaga", "Danamon", "BTN", "Permata", "Westpac", "Maybank"];
const CURRENCY_OPTIONS: [string, string][] = [
  ["IDR", "IDR — Rupiah"],
  ["USD", "USD — Dolar AS"],
  ["SGD", "SGD — Dolar Singapura"],
  ["MYR", "MYR — Ringgit"],
  ["AUD", "AUD — Dolar Australia"],
  ["EUR", "EUR — Euro"],
  ["GBP", "GBP — Pound"],
  ["JPY", "JPY — Yen"],
];

/**
 * Form tambah / ubah rekening bank. Daftar rekening tampil di halaman cabang
 * (/cabang/[id]); halaman ini hanya untuk mengisi form.
 */
export default async function RekeningFormPage({
  params,
  searchParams,
}: {
  params: { id: string; segId: string; subId: string };
  searchParams: { show?: string; edit?: string; err?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const branchId = Number(params.id);
  const segmentId = Number(params.segId);
  const subId = Number(params.subId);
  if (![branchId, segmentId, subId].every(Number.isInteger)) notFound();

  const back = `/cabang/${branchId}#sub-${subId}`;
  if (searchParams.show !== "form" && !searchParams.edit) redirect(back);

  const branch = await queryOne<Branch>(`SELECT * FROM branches WHERE id = $1`, [branchId]);
  if (!branch) notFound();
  const segment = await queryOne<Segment>(`SELECT * FROM segments WHERE id = $1 AND branch_id = $2`, [segmentId, branchId]);
  if (!segment) notFound();
  const sub = await queryOne<SubSegment>(`SELECT * FROM sub_segments WHERE id = $1 AND segment_id = $2`, [subId, segmentId]);
  if (!sub) notFound();

  const editing = searchParams.edit
    ? await queryOne<Account>(`SELECT * FROM accounts WHERE id = $1 AND sub_segment_id = $2`, [Number(searchParams.edit), subId])
    : null;
  if (searchParams.edit && !editing) notFound();

  const where = [branch.name, segment.name, sub.name !== "Umum" ? sub.name : null].filter(Boolean).join(" › ");
  const cur = editing?.currency ?? "IDR";
  const curOptions = CURRENCY_OPTIONS.some(([c]) => c === cur) ? CURRENCY_OPTIONS : [[cur, cur] as [string, string], ...CURRENCY_OPTIONS];

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={back} className="mb-4 inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-brand-600">
        <ArrowLeft className="h-4 w-4" /> Kembali ke {branch.name}
      </Link>

      <Topbar title={editing ? "Ubah rekening" : "Tambah rekening bank"} role={session.role} subtitle={`Masuk ke: ${where}`} />

      {searchParams.err && (
        <div className="mb-4 flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {searchParams.err}
        </div>
      )}

      <form
        action={
          editing
            ? updateAccountAction.bind(null, branchId, segmentId, subId, editing.id)
            : createAccountAction.bind(null, branchId, segmentId, subId)
        }
        className="card space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block">
            <span className="form-label">Bank</span>
            <input name="bank" className="form-input" list="bank-list" defaultValue={editing?.bank ?? ""} placeholder="Pilih atau ketik, mis. BCA" required autoFocus={!editing} />
            <datalist id="bank-list">
              {BANK_OPTIONS.map((b) => <option key={b} value={b} />)}
            </datalist>
          </label>
          <label className="block">
            <span className="form-label">Nomor rekening</span>
            <input
              name="account_number"
              className="form-input font-mono"
              inputMode="numeric"
              defaultValue={editing?.account_number ?? ""}
              placeholder="Angka saja, tanpa spasi"
              pattern="\d{5,30}"
              title="Isi angka saja (5–30 digit), tanpa spasi atau tanda strip"
              required
            />
            <span className="mt-1 block text-xs text-neutral-500">Harus sama dengan nomor di file mutasi bank.</span>
          </label>
          <label className="block md:col-span-2">
            <span className="form-label">Nama pemilik rekening</span>
            <input name="account_holder" className="form-input" defaultValue={editing?.account_holder ?? ""} placeholder="Sesuai buku tabungan, mis. GKI Jakarta Pusat" required />
          </label>
          <label className="block md:col-span-2">
            <span className="form-label">Rekening ini dipakai untuk</span>
            <input name="purpose" className="form-input" defaultValue={editing?.purpose ?? ""} placeholder="Mis. Kas Umum, Persembahan, Dana Sosial" required />
            <span className="mt-1 block text-xs text-neutral-500">Nama ini yang tampil di laporan & dashboard.</span>
          </label>
          <label className="block">
            <span className="form-label">Mata uang</span>
            <select name="currency" className="form-select" defaultValue={cur}>
              {curOptions.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="form-label">Status</span>
            <select name="status" className="form-select" defaultValue={editing?.status ?? "aktif"}>
              <option value="aktif">Aktif — dipakai</option>
              <option value="nonaktif">Nonaktif — sudah tidak dipakai</option>
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <Link href={back} className="btn btn-outline">Batal</Link>
          <LoadingButton variant="primary" loadingText="Menyimpan...">{editing ? "Simpan" : "Tambah rekening"}</LoadingButton>
        </div>
      </form>

      {editing && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm text-neutral-600">
          <p>Rekening yang sudah punya transaksi tidak bisa dihapus — ubah statusnya menjadi <b>Nonaktif</b>.</p>
          <form action={deleteAccountAction.bind(null, branchId, segmentId, subId, editing.id)}>
            <LoadingButton variant="danger" size="sm" loadingText="Menghapus..." confirm={`Hapus rekening ${editing.bank} ${editing.account_number}?`}>
              <Trash2 className="h-3.5 w-3.5" /> Hapus rekening
            </LoadingButton>
          </form>
        </div>
      )}
    </div>
  );
}
