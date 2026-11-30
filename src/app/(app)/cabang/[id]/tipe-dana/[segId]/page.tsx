import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { LoadingButton } from "@/components/loading-button";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { queryOne } from "@/lib/db";
import type { Branch, Segment, SubSegment } from "@/lib/types";
import { createSubSegmentAction, updateSubSegmentAction } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Form tambah / ubah sub-kelompok (Sub Tipe Dana). Daftarnya sendiri tampil di
 * halaman cabang (/cabang/[id]) — halaman ini hanya untuk mengisi form.
 */
export default async function SubKelompokFormPage({
  params,
  searchParams,
}: {
  params: { id: string; segId: string };
  searchParams: { show?: string; edit?: string; err?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const branchId = Number(params.id);
  const segmentId = Number(params.segId);
  if (!Number.isInteger(branchId) || !Number.isInteger(segmentId)) notFound();

  const back = `/cabang/${branchId}#seg-${segmentId}`;
  if (searchParams.show !== "form" && !searchParams.edit) redirect(back);

  const branch = await queryOne<Branch>(`SELECT * FROM branches WHERE id = $1`, [branchId]);
  if (!branch) notFound();
  const segment = await queryOne<Segment>(`SELECT * FROM segments WHERE id = $1 AND branch_id = $2`, [segmentId, branchId]);
  if (!segment) notFound();

  const editing = searchParams.edit
    ? await queryOne<SubSegment>(`SELECT * FROM sub_segments WHERE id = $1 AND segment_id = $2`, [Number(searchParams.edit), segmentId])
    : null;
  if (searchParams.edit && !editing) notFound();

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={back} className="mb-4 inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-brand-600">
        <ArrowLeft className="h-4 w-4" /> Kembali ke {branch.name}
      </Link>

      <Topbar
        title={editing ? "Ubah sub-kelompok" : "Tambah sub-kelompok"}
        role={session.role}
        subtitle={`${branch.name} › ${segment.name}`}
      />

      {searchParams.err && (
        <div className="mb-4 flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {searchParams.err}
        </div>
      )}

      <form
        action={editing ? updateSubSegmentAction.bind(null, branchId, segmentId, editing.id) : createSubSegmentAction.bind(null, branchId, segmentId)}
        className="card space-y-4"
      >
        <p className="text-sm text-neutral-500">
          Sub-kelompok membagi Tipe Dana <b className="text-neutral-800">{segment.name}</b> menjadi bagian lebih kecil,
          mis. &ldquo;Kas Kecil&rdquo; atau &ldquo;Rekening Persembahan&rdquo;. Kalau tidak perlu, cukup pakai yang sudah ada.
        </p>
        <label className="block">
          <span className="form-label">Nama sub-kelompok</span>
          <input name="name" className="form-input" defaultValue={editing?.name ?? ""} placeholder="Mis. Kas Kecil" required autoFocus />
        </label>
        <details className="rounded-lg border border-neutral-200 px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium text-neutral-600">Pengaturan lanjutan (boleh dilewati)</summary>
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="block">
              <span className="form-label">Kode singkat</span>
              <input name="code" className="form-input uppercase" defaultValue={editing?.code ?? ""} maxLength={16} />
            </label>
            <label className="block">
              <span className="form-label">Status</span>
              <select name="status" className="form-select" defaultValue={editing?.status ?? "aktif"}>
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
              </select>
            </label>
            <label className="block">
              <span className="form-label">Urutan tampil</span>
              <input name="display_order" type="number" min={0} max={9999} className="form-input" defaultValue={editing?.display_order ?? 0} />
            </label>
            <label className="block md:col-span-3">
              <span className="form-label">Catatan</span>
              <textarea name="notes" className="form-textarea" rows={2} defaultValue={editing?.notes ?? ""} />
            </label>
          </div>
        </details>
        <div className="flex justify-end gap-2">
          <Link href={back} className="btn btn-outline">Batal</Link>
          <LoadingButton variant="primary" loadingText="Menyimpan...">{editing ? "Simpan" : "Tambah"}</LoadingButton>
        </div>
      </form>
    </div>
  );
}
