import Link from "next/link";
import { LoadingButton } from "@/components/loading-button";
import { redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { PageHelp } from "@/components/page-help";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { getSession } from "@/lib/session";
import { query } from "@/lib/db";
import type { CategoryGroup } from "@/lib/types";
import { createGroupAction, updateGroupAction, deleteGroupAction } from "./actions";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  revenue: "Revenue (pemasukan)",
  expense: "Expense (pengeluaran)",
  other: "Lainnya (net)",
};

export default async function GrupPage({
  searchParams,
}: {
  searchParams: { show?: string; edit?: string; err?: string; msg?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const groups = await query<CategoryGroup & { cat_count: number }>(
    `SELECT g.*, COUNT(c.id)::INT AS cat_count
       FROM category_groups g
       LEFT JOIN categories c ON c.group_id = g.id
      GROUP BY g.id
      ORDER BY g.display_order, g.name`
  );

  const showForm = searchParams.show === "form" || !!searchParams.edit;
  const editing = searchParams.edit ? groups.find((g) => g.id === Number(searchParams.edit)) : null;
  const isEdit = !!editing;

  return (
    <>
      <Topbar
        title="Grup Kategori"
        role={session.role}
        subtitle="Kelompok besar yang menyusun Laporan Fiskal (mis. Revenue Accounts, Expenses)."
      />

      <PageHelp
        intro={
          <>
            Grup menentukan <b>bagian</b> mana sebuah kategori muncul di Laporan Fiskal dan bagaimana dihitung.
            Contoh: grup <b>Revenue Accounts</b> berisi semua kategori pemasukan.
          </>
        }
        steps={[
          <>Klik <b>Tambah grup</b>, isi nama, pilih jenis, dan urutan tampil.</>,
          <>Masukkan kategori ke grup lewat menu <b>Kategori</b> → Ubah → pilih Grup.</>,
        ]}
        terms={[
          { term: "Revenue", desc: "grup pendapatan — menambah surplus." },
          { term: "Expense", desc: "grup biaya — mengurangi surplus." },
          { term: "Lainnya", desc: "dihitung apa adanya (masuk − keluar)." },
          { term: "Urutan", desc: "posisi grup di laporan; angka kecil tampil lebih atas." },
        ]}
        tips={[<>Menghapus grup tidak menghapus kategorinya — kategori hanya menjadi &ldquo;tanpa grup&rdquo;.</>]}
      />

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

      <div className="mb-4 flex justify-between items-center">
        <Link href="/kategori" className="btn btn-outline btn-sm">← Kembali ke Kategori</Link>
        {!showForm && <Link href="/kategori/grup?show=form" className="btn btn-gold"><Plus className="h-4 w-4" aria-hidden />Tambah grup</Link>}
      </div>

      {showForm && (
        <div className="card mb-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-[14px]">{isEdit ? "Ubah grup" : "Tambah grup"}</h2>
            <Link href="/kategori/grup" className="btn btn-outline btn-sm">Batal</Link>
          </div>
          <form
            action={isEdit ? updateGroupAction.bind(null, editing!.id) : createGroupAction}
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            <div>
              <label className="form-label">Nama Grup</label>
              <input name="name" className="form-input" defaultValue={editing?.name ?? ""} placeholder="Mis. Revenue Accounts" required />
            </div>
            <div>
              <label className="form-label">Jenis</label>
              <select name="kind" className="form-select" defaultValue={editing?.kind ?? "expense"}>
                <option value="revenue">Revenue (pemasukan)</option>
                <option value="expense">Expense (pengeluaran)</option>
                <option value="other">Lainnya (masuk − keluar)</option>
              </select>
            </div>
            <div>
              <label className="form-label">Urutan tampil (kecil = di atas)</label>
              <input name="display_order" type="number" min={0} max={9999} className="form-input" defaultValue={editing?.display_order ?? 100} required />
            </div>
            <div className="md:col-span-3 flex justify-end gap-2 pt-2">
              <Link href="/kategori/grup" className="btn btn-outline">Batal</Link>
              <button type="submit" className="btn btn-primary">{isEdit ? "Simpan perubahan" : "Tambah grup"}</button>
            </div>
          </form>
        </div>
      )}

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th className="text-left">Nama</th>
                <th className="text-left">Jenis</th>
                <th className="text-left">Urutan</th>
                <th className="text-left">Jumlah kategori</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.id}>
                  <td className="py-2.5 px-2 font-medium">{g.name}</td>
                  <td className="py-2.5 px-2 text-ink-2"><span className={"chip " + (g.kind === "revenue" ? "chip-green" : g.kind === "expense" ? "chip-red" : "chip-gray")}>{KIND_LABEL[g.kind] ?? g.kind}</span></td>
                  <td className="py-2.5 px-2 text-ink-2">{g.display_order}</td>
                  <td className="py-2.5 px-2 text-ink-2">{g.cat_count}</td>
                  <td className="py-2.5 px-2 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Link href={`/kategori/grup?edit=${g.id}`} className="btn btn-outline btn-sm"><Pencil className="h-3.5 w-3.5" aria-hidden />Ubah</Link>
                      <form action={deleteGroupAction.bind(null, g.id)} className="inline">
                        <LoadingButton
                          variant="danger"
                          size="sm"
                          loadingText="Menghapus..."
                          confirm={`Hapus grup "${g.name}"?\n\n${g.cat_count} kategori di grup ini akan menjadi "tanpa grup" (kategorinya tidak terhapus).`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />Hapus
                        </LoadingButton>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
              {groups.length === 0 && (
                <tr><td colSpan={5} className="py-8 text-center text-ink-3 text-[13px]">Belum ada grup. Klik <b>Tambah grup</b> untuk membuat yang pertama.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
