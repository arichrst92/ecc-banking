import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, FolderOpen, HelpCircle, KeyRound, Landmark, Pencil, Phone, Plus, Trash2, Upload, User, Wallet } from "lucide-react";
import { LoadingButton } from "@/components/loading-button";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { query, queryOne } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import type { Account, Branch, Segment, SubSegment } from "@/lib/types";
import { updateBranchAction, deleteBranchAction } from "../actions";
import { createSegmentAction, updateSegmentAction, deleteSegmentAction } from "./actions";
import { deleteSubSegmentAction } from "./tipe-dana/[segId]/actions";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  aktif: { text: "Aktif", cls: "chip-green" },
  review: { text: "Sedang ditinjau", cls: "chip-amber" },
  nonaktif: { text: "Nonaktif", cls: "chip-gray" },
};

function sejak(iso: string | null): string {
  if (!iso) return "belum pernah";
  const ms = Date.now() - new Date(iso).getTime();
  const hari = Math.floor(ms / 86_400_000);
  if (hari <= 0) return "hari ini";
  if (hari === 1) return "kemarin";
  if (hari < 30) return `${hari} hari lalu`;
  const bln = Math.floor(hari / 30);
  return bln < 12 ? `${bln} bulan lalu` : `${Math.floor(bln / 12)} tahun lalu`;
}

export default async function CabangDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { show?: string; edit?: string; ubah?: string; baru?: string; err?: string; msg?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const branchId = Number(params.id);
  if (!Number.isInteger(branchId) || branchId <= 0) notFound();

  const branch = await queryOne<Branch>(`SELECT * FROM branches WHERE id = $1`, [branchId]);
  if (!branch) notFound();

  const [segments, subs, accounts, codeRow, lastUpload] = await Promise.all([
    query<Segment>(`SELECT * FROM segments WHERE branch_id = $1 ORDER BY display_order, name`, [branchId]),
    query<SubSegment>(
      `SELECT ss.* FROM sub_segments ss JOIN segments s ON s.id = ss.segment_id
        WHERE s.branch_id = $1 ORDER BY ss.display_order, ss.name`,
      [branchId]
    ),
    query<Account>(
      `SELECT * FROM accounts WHERE branch_id = $1 ORDER BY status, bank, account_number`,
      [branchId]
    ),
    queryOne<{ placeholder: boolean }>(
      `SELECT code_hash LIKE 'PLACEHOLDER%' AS placeholder FROM auth_codes
        WHERE scope = 'branch' AND branch_id = $1 AND is_active = true LIMIT 1`,
      [branchId]
    ),
    queryOne<{ at: string | null }>(`SELECT MAX(uploaded_at)::TEXT AS at FROM uploads WHERE branch_id = $1 AND archived_at IS NULL`, [branchId]),
  ]);

  const subsBySeg = new Map<number, SubSegment[]>();
  for (const s of subs) subsBySeg.set(s.segment_id, [...(subsBySeg.get(s.segment_id) ?? []), s]);
  const accBySub = new Map<number, Account[]>();
  for (const a of accounts) accBySub.set(a.sub_segment_id, [...(accBySub.get(a.sub_segment_id) ?? []), a]);
  const accCountSeg = (segId: number) =>
    (subsBySeg.get(segId) ?? []).reduce((n, s) => n + (accBySub.get(s.id)?.length ?? 0), 0);

  const saldo: Record<string, number> = {};
  for (const a of accounts) if (a.status === "aktif") saldo[a.currency] = (saldo[a.currency] ?? 0) + Number(a.current_balance);

  const showSegForm = searchParams.show === "form" || !!searchParams.edit;
  const editingSeg = searchParams.edit ? segments.find((s) => s.id === Number(searchParams.edit)) : null;
  const editInfo = searchParams.ubah === "1";
  const status = STATUS_LABEL[branch.status] ?? STATUS_LABEL.aktif;
  const codeNotSet = codeRow?.placeholder ?? true;

  const subUrl = (segId: number, subId: number, qs = "") => `/cabang/${branchId}/tipe-dana/${segId}/sub/${subId}${qs}`;

  return (
    <>
      <Link href="/cabang" className="mb-4 inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-brand-600">
        <ArrowLeft className="h-4 w-4" /> Semua cabang
      </Link>

      <Topbar title={branch.name} role={session.role} subtitle="Atur informasi cabang, kelompok dana, dan rekening bank di satu halaman." />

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
      {searchParams.baru === "1" && (
        <div className="mb-4 rounded-xl border grad-soft p-4 text-sm text-brand-900">
          <div className="flex items-center gap-1.5 font-semibold"><CheckCircle2 className="h-4 w-4" aria-hidden /> Cabang berhasil dibuat</div>
          <p className="mt-1 text-brand-800">
            Langkah berikutnya: <b>tambahkan rekening bank</b> cabang ini (tombol &ldquo;Tambah rekening&rdquo; di bawah), lalu{" "}
            <Link href="/kode-akses" className="font-medium underline">atur kode akses</Link> untuk bendahara cabang.
          </p>
        </div>
      )}

      {/* ── 1. Info cabang ── */}
      <section className="card mb-4">
        {!editInfo ? (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`chip ${status.cls}`}>{status.text}</span>
                <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] text-neutral-600">{branch.code}</span>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-neutral-700">
                <span className="inline-flex items-center gap-1.5"><User className="h-4 w-4 text-neutral-400" /> {branch.pic_name}</span>
                {branch.pic_phone && (
                  <a
                    href={`https://wa.me/${branch.pic_phone.replace(/[^\d]/g, "")}`}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-1.5 text-green-700 hover:underline"
                  >
                    <Phone className="h-4 w-4" /> {branch.pic_phone}
                  </a>
                )}
              </div>
              {branch.notes && <p className="text-sm text-neutral-500">{branch.notes}</p>}
            </div>
            <Link href={`/cabang/${branchId}?ubah=1`} className="btn btn-outline btn-sm">
              <Pencil className="h-3.5 w-3.5" /> Ubah info
            </Link>
          </div>
        ) : (
          <form action={updateBranchAction.bind(null, branchId)} className="space-y-4">
            <h2 className="text-base font-semibold text-neutral-900">Ubah info cabang</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <label className="block md:col-span-2">
                <span className="form-label">Nama cabang</span>
                <input name="name" className="form-input" defaultValue={branch.name} required />
              </label>
              <label className="block">
                <span className="form-label">Penanggung jawab</span>
                <input name="pic_name" className="form-input" defaultValue={branch.pic_name} required />
                <span className="mt-1 block text-xs text-neutral-500">Orang yang bisa dihubungi soal keuangan cabang.</span>
              </label>
              <label className="block">
                <span className="form-label">No. WhatsApp penanggung jawab</span>
                <input name="pic_phone" className="form-input" defaultValue={branch.pic_phone ?? ""} placeholder="+6281234567890" />
              </label>
              <label className="block">
                <span className="form-label">Status</span>
                <select name="status" className="form-select" defaultValue={branch.status}>
                  <option value="aktif">Aktif — dipakai sehari-hari</option>
                  <option value="review">Sedang ditinjau</option>
                  <option value="nonaktif">Nonaktif — tidak dipakai lagi</option>
                </select>
              </label>
              <label className="block">
                <span className="form-label">Kode singkat</span>
                <input name="code" className="form-input uppercase" defaultValue={branch.code} pattern="[A-Za-z0-9\-]{2,16}" required />
                <span className="mt-1 block text-xs text-neutral-500">Singkatan unik, mis. JKT-P. Huruf/angka/strip.</span>
              </label>
              <label className="block md:col-span-2">
                <span className="form-label">Catatan (boleh dikosongkan)</span>
                <textarea name="notes" className="form-textarea" rows={2} defaultValue={branch.notes ?? ""} />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Link href={`/cabang/${branchId}`} className="btn btn-outline">Batal</Link>
              <LoadingButton variant="primary" loadingText="Menyimpan...">Simpan</LoadingButton>
            </div>
          </form>
        )}
      </section>

      {/* ── 2. Ringkasan ── */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="stat-card">
          <div className="flex items-center gap-2 text-xs text-neutral-500"><Landmark className="h-4 w-4" /> Rekening bank</div>
          <div className="mt-1 text-2xl font-bold text-neutral-900">{accounts.length}</div>
        </div>
        <div className="stat-card">
          <div className="flex items-center gap-2 text-xs text-neutral-500"><Wallet className="h-4 w-4" /> Total saldo</div>
          <div className="mt-1 space-y-0.5">
            {Object.keys(saldo).length === 0 ? (
              <div className="text-2xl font-bold text-neutral-300">—</div>
            ) : (
              Object.entries(saldo).map(([cur, v]) => (
                <div key={cur} className="text-lg font-bold text-neutral-900">{formatMoney(v, cur)}</div>
              ))
            )}
          </div>
        </div>
        <div className="stat-card">
          <div className="flex items-center gap-2 text-xs text-neutral-500"><Upload className="h-4 w-4" /> Upload mutasi terakhir</div>
          <div className="mt-1 text-lg font-bold text-neutral-900">{sejak(lastUpload?.at ?? null)}</div>
          <Link href="/upload" className="text-xs font-medium text-brand-600 hover:underline">Upload mutasi →</Link>
        </div>
      </div>

      {codeNotSet && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span className="inline-flex items-center gap-2"><KeyRound className="h-4 w-4" /> Kode akses untuk bendahara cabang ini belum diatur.</span>
          <Link href="/kode-akses" className="btn btn-sm bg-amber-600 text-white hover:bg-amber-700">Atur kode akses</Link>
        </div>
      )}

      {/* ── 3. Struktur dana & rekening ── */}
      <section className="mb-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-neutral-900">Kelompok dana & rekening</h2>
            <p className="text-sm text-neutral-500">Rekening bank dikelompokkan per Tipe Dana (mis. Dana Umum, Dana Pembangunan).</p>
          </div>
          {!showSegForm && (
            <Link href={`/cabang/${branchId}?show=form#form-tipe-dana`} className="btn btn-outline btn-sm">
              <Plus className="h-3.5 w-3.5" /> Tipe Dana baru
            </Link>
          )}
        </div>

        <details className="mb-3 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-600">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-neutral-700 [&::-webkit-details-marker]:hidden">
            <HelpCircle className="h-4 w-4 text-brand-500" /> Apa itu Tipe Dana & sub-kelompok?
          </summary>
          <div className="mt-2 space-y-1 pl-6">
            <p><b>Tipe Dana</b> = kelompok besar uang cabang, mis. <i>Dana Umum</i>, <i>Dana Pembangunan</i>, <i>Dana Misi</i>.</p>
            <p><b>Sub-kelompok</b> (Sub Tipe Dana) = pembagian lebih kecil di dalamnya. Kalau tidak perlu, cukup pakai &ldquo;Umum&rdquo;.</p>
            <p><b>Rekening</b> = rekening bank sungguhan. Setiap mutasi yang di-upload akan masuk ke rekening yang cocok.</p>
          </div>
        </details>

        {showSegForm && (
          <form
            id="form-tipe-dana"
            action={editingSeg ? updateSegmentAction.bind(null, branchId, editingSeg.id) : createSegmentAction.bind(null, branchId)}
            className="card mb-3 space-y-4"
          >
            <h3 className="text-base font-semibold text-neutral-900">{editingSeg ? `Ubah Tipe Dana "${editingSeg.name}"` : "Tambah Tipe Dana"}</h3>
            <label className="block">
              <span className="form-label">Nama Tipe Dana</span>
              <input name="name" className="form-input" defaultValue={editingSeg?.name ?? ""} placeholder="Mis. Dana Pembangunan" required autoFocus />
            </label>
            <details className="rounded-lg border border-neutral-200 px-3 py-2">
              <summary className="cursor-pointer text-sm font-medium text-neutral-600">Pengaturan lanjutan (boleh dilewati)</summary>
              <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
                <label className="block">
                  <span className="form-label">Kode singkat</span>
                  <input name="code" className="form-input uppercase" defaultValue={editingSeg?.code ?? ""} maxLength={16} />
                </label>
                <label className="block">
                  <span className="form-label">Status</span>
                  <select name="status" className="form-select" defaultValue={editingSeg?.status ?? "aktif"}>
                    <option value="aktif">Aktif</option>
                    <option value="nonaktif">Nonaktif</option>
                  </select>
                </label>
                <label className="block">
                  <span className="form-label">Urutan tampil</span>
                  <input name="display_order" type="number" min={0} max={9999} className="form-input" defaultValue={editingSeg?.display_order ?? 0} />
                </label>
                <label className="block md:col-span-3">
                  <span className="form-label">Catatan</span>
                  <textarea name="notes" className="form-textarea" rows={2} defaultValue={editingSeg?.notes ?? ""} />
                </label>
              </div>
            </details>
            <div className="flex justify-end gap-2">
              <Link href={`/cabang/${branchId}`} className="btn btn-outline">Batal</Link>
              <LoadingButton variant="primary" loadingText="Menyimpan...">{editingSeg ? "Simpan" : "Tambah"}</LoadingButton>
            </div>
          </form>
        )}

        {segments.length === 0 ? (
          <div className="card py-10 text-center text-sm text-neutral-500">
            Belum ada Tipe Dana.{" "}
            <Link href={`/cabang/${branchId}?show=form`} className="font-medium text-brand-600 hover:underline">Buat yang pertama</Link>.
          </div>
        ) : (
          <div className="space-y-3">
            {segments.map((seg) => {
              const segSubs = subsBySeg.get(seg.id) ?? [];
              const single = segSubs.length === 1; // cukup satu sub → tampilkan rekening langsung
              const nAcc = accCountSeg(seg.id);
              return (
                <div key={seg.id} id={`seg-${seg.id}`} className="card scroll-mt-4 p-0">
                  {/* Header Tipe Dana */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-50 to-brand-100 text-brand-600">
                        <FolderOpen className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-neutral-900">{seg.name}</div>
                        <div className="text-xs text-neutral-500">
                          {nAcc} rekening{segSubs.length > 1 ? ` · ${segSubs.length} sub-kelompok` : ""}
                          {seg.status !== "aktif" && " · nonaktif"}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link href={`/cabang/${branchId}/tipe-dana/${seg.id}?show=form`} className="btn btn-outline btn-sm" title="Tambah sub-kelompok">
                        <Plus className="h-3.5 w-3.5" /> Sub-kelompok
                      </Link>
                      <Link href={`/cabang/${branchId}?edit=${seg.id}#form-tipe-dana`} className="btn btn-outline btn-sm" title="Ubah Tipe Dana">
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>
                      <form action={deleteSegmentAction.bind(null, branchId, seg.id)}>
                        <LoadingButton
                          variant="danger"
                          size="sm"
                          loadingText="…"
                          confirm={`Hapus Tipe Dana "${seg.name}"?\n\nHanya bisa kalau belum ada rekening di dalamnya.`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </LoadingButton>
                      </form>
                    </div>
                  </div>

                  {/* Sub-kelompok & rekening */}
                  <div className="divide-y divide-neutral-100">
                    {segSubs.length === 0 && (
                      <div className="px-4 py-4 text-sm text-neutral-500">
                        Belum ada sub-kelompok.{" "}
                        <Link href={`/cabang/${branchId}/tipe-dana/${seg.id}?show=form`} className="font-medium text-brand-600 hover:underline">Tambahkan</Link>{" "}
                        dulu sebelum menambah rekening.
                      </div>
                    )}
                    {segSubs.map((sub) => {
                      const accs = accBySub.get(sub.id) ?? [];
                      return (
                        <div key={sub.id} id={`sub-${sub.id}`} className="scroll-mt-4 px-4 py-3">
                          {!single && (
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <div className="text-sm font-semibold text-neutral-700">
                                {sub.name}
                                {sub.status !== "aktif" && <span className="ml-2 chip chip-gray">nonaktif</span>}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Link href={`/cabang/${branchId}/tipe-dana/${seg.id}?edit=${sub.id}`} className="text-xs text-neutral-500 hover:text-brand-600">Ubah</Link>
                                <form action={deleteSubSegmentAction.bind(null, branchId, seg.id, sub.id)}>
                                  <LoadingButton
                                    variant="outline"
                                    size="sm"
                                    className="border-0 px-1.5 py-0.5 text-xs text-neutral-500 hover:text-red-600"
                                    loadingText="…"
                                    confirm={`Hapus sub-kelompok "${sub.name}"?\n\nHanya bisa kalau belum ada rekening di dalamnya.`}
                                  >
                                    Hapus
                                  </LoadingButton>
                                </form>
                              </div>
                            </div>
                          )}

                          {accs.length === 0 ? (
                            <Link
                              href={subUrl(seg.id, sub.id, "?show=form")}
                              className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-neutral-300 py-4 text-sm font-medium text-neutral-500 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700"
                            >
                              <Plus className="h-4 w-4" /> Tambah rekening pertama
                            </Link>
                          ) : (
                            <ul className="space-y-2">
                              {accs.map((a) => (
                                <li
                                  key={a.id}
                                  className={`flex flex-wrap items-center gap-3 rounded-lg border border-neutral-200 px-3 py-2.5 ${a.status !== "aktif" ? "opacity-60" : ""}`}
                                >
                                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-[11px] font-bold text-neutral-600">
                                    {a.bank.slice(0, 3).toUpperCase()}
                                  </span>
                                  <div className="min-w-0 flex-1 basis-[180px]">
                                    <div className="font-medium text-neutral-900">
                                      {a.bank} · <span className="font-mono">{a.account_number}</span>
                                      {a.status !== "aktif" && <span className="ml-2 chip chip-gray">nonaktif</span>}
                                    </div>
                                    <div className="truncate text-xs text-neutral-500">
                                      {a.purpose} · a.n. {a.account_holder}
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <div className="font-semibold text-neutral-900">{formatMoney(a.current_balance, a.currency)}</div>
                                    <div className="text-[11px] text-neutral-500">mutasi: {sejak(a.last_synced_at)}</div>
                                  </div>
                                  <Link href={subUrl(seg.id, sub.id, `?edit=${a.id}`)} className="btn btn-outline btn-sm" title="Ubah rekening">
                                    <Pencil className="h-3.5 w-3.5" /> Ubah
                                  </Link>
                                </li>
                              ))}
                              <li>
                                <Link href={subUrl(seg.id, sub.id, "?show=form")} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
                                  <Plus className="h-4 w-4" /> Tambah rekening
                                </Link>
                              </li>
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── 4. Zona berbahaya ── */}
      <details className="rounded-xl border border-red-200 bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-red-700">Hapus cabang ini</summary>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-red-100 px-4 py-3 text-sm text-neutral-600">
          <p>
            Cabang hanya bisa dihapus kalau sudah tidak punya rekening. Kalau cabang tidak dipakai lagi, sebaiknya{" "}
            <Link href={`/cabang/${branchId}?ubah=1`} className="font-medium text-brand-600 hover:underline">ubah statusnya menjadi Nonaktif</Link>.
          </p>
          <form action={deleteBranchAction.bind(null, branchId)}>
            <LoadingButton variant="danger" size="sm" loadingText="Menghapus..." confirm={`Hapus cabang "${branch.name}" secara permanen?`}>
              <Trash2 className="h-3.5 w-3.5" /> Hapus cabang
            </LoadingButton>
          </form>
        </div>
      </details>
    </>
  );
}
