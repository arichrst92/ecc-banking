import Link from "next/link";
import { LoadingButton } from "@/components/loading-button";
import { notFound, redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { query, queryOne } from "@/lib/db";
import type { Branch, Segment } from "@/lib/types";
import { createSegmentAction, updateSegmentAction, deleteSegmentAction } from "./actions";

export const dynamic = "force-dynamic";

type SegmentRow = Segment & {
  sub_count: number;
  account_count: number;
};

export default async function CabangDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { show?: string; edit?: string; err?: string; msg?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const branchId = Number(params.id);
  if (isNaN(branchId)) notFound();

  const branch = await queryOne<Branch>(`SELECT * FROM branches WHERE id = $1`, [branchId]);
  if (!branch) notFound();

  const segments = await query<SegmentRow>(
    `SELECT s.*,
            COALESCE((SELECT COUNT(*)::INT FROM sub_segments ss WHERE ss.segment_id = s.id), 0) AS sub_count,
            COALESCE((SELECT COUNT(*)::INT FROM accounts a
                       JOIN sub_segments ss ON ss.id = a.sub_segment_id
                       WHERE ss.segment_id = s.id), 0) AS account_count
       FROM segments s
      WHERE s.branch_id = $1
      ORDER BY s.display_order, s.name`,
    [branchId]
  );

  const showForm = searchParams.show === "form" || !!searchParams.edit;
  const editing = searchParams.edit
    ? segments.find((s) => s.id === Number(searchParams.edit))
    : null;
  const isEdit = !!editing;

  return (
    <>
      <div className="mb-4">
        <Link href="/cabang" className="text-[12px] text-ink-3 hover:text-navy">
          ← Kembali ke daftar cabang
        </Link>
      </div>

      <Topbar
        title={`Tipe Dana — ${branch.name}`}
        role={session.role}
        subtitle={`${branch.code} · PIC: ${branch.pic_name}${branch.pic_phone ? " · " + branch.pic_phone : ""}`}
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

      {!showForm && (
        <div className="mb-4 flex justify-end">
          <Link href={`/cabang/${branchId}?show=form`} className="btn btn-gold">
            + Tambah Tipe Dana
          </Link>
        </div>
      )}

      {showForm && (
        <div className="card mb-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-[14px]">
              {isEdit ? `Edit Tipe Dana — ${editing!.name}` : "Tambah Tipe Dana Baru"}
            </h2>
            <Link href={`/cabang/${branchId}`} className="btn btn-outline btn-sm">Batal</Link>
          </div>

          <form
            action={
              isEdit
                ? updateSegmentAction.bind(null, branchId, editing!.id)
                : createSegmentAction.bind(null, branchId)
            }
            className="grid grid-cols-1 md:grid-cols-2 gap-3"
          >
            <div className="md:col-span-2">
              <label className="form-label">Nama Tipe Dana</label>
              <input
                name="name"
                className="form-input"
                defaultValue={editing?.name ?? ""}
                placeholder="Mis. Dana Operasional / Dana Pelayanan"
                required
              />
            </div>

            <div>
              <label className="form-label">Kode (opsional)</label>
              <input
                name="code"
                className="form-input uppercase"
                defaultValue={editing?.code ?? ""}
                placeholder="Mis. OPS, PEL"
                maxLength={16}
              />
            </div>

            <div>
              <label className="form-label">Status</label>
              <select name="status" className="form-select" defaultValue={editing?.status ?? "aktif"}>
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Non-aktif</option>
              </select>
            </div>

            <div>
              <label className="form-label">Urutan Tampil</label>
              <input
                name="display_order"
                type="number"
                className="form-input"
                min={0}
                max={9999}
                defaultValue={editing?.display_order ?? 0}
              />
              <p className="text-[10px] text-ink-3 mt-1">Angka kecil tampil duluan.</p>
            </div>

            <div className="md:col-span-2">
              <label className="form-label">Catatan</label>
              <textarea
                name="notes"
                className="form-textarea"
                rows={2}
                defaultValue={editing?.notes ?? ""}
              />
            </div>

            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <Link href={`/cabang/${branchId}`} className="btn btn-outline">Batal</Link>
              <button type="submit" className="btn btn-primary">
                {isEdit ? "Simpan Perubahan" : "Tambah"}
              </button>
            </div>
          </form>
        </div>
      )}

      {segments.length === 0 ? (
        <div className="card text-center py-8">
          <p className="text-[12px] text-ink-3">
            Belum ada Tipe Dana. Klik <strong>+ Tambah Tipe Dana</strong> untuk mulai.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {segments.map((s) => (
            <div key={s.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-navy text-[14px]">{s.name}</span>
                    {s.code && <span className="chip chip-navy">{s.code}</span>}
                    <span className={`chip ${s.status === "aktif" ? "chip-green" : "chip-gray"}`}>
                      {s.status}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[12px] text-ink-2">
                    <strong>{s.sub_count}</strong> Sub Tipe Dana · <strong>{s.account_count}</strong> Rekening
                  </div>
                  {s.notes && (
                    <p className="text-[11px] text-ink-3 italic mt-1">{s.notes}</p>
                  )}
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <Link href={`/cabang/${branchId}/tipe-dana/${s.id}`} className="btn btn-outline btn-sm">
                    Kelola Sub
                  </Link>
                  <Link href={`/cabang/${branchId}?edit=${s.id}`} className="btn btn-outline btn-sm">
                    Edit
                  </Link>
                  <form action={deleteSegmentAction.bind(null, branchId, s.id)} className="inline">
                    <LoadingButton variant="danger" size="sm" loadingText="Menghapus..." confirm={`Hapus Tipe Dana "${s.name}"?`}>Hapus</LoadingButton>
                  </form>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
