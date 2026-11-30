import Link from "next/link";
import { LoadingButton } from "@/components/loading-button";
import { redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { PageHelp, Hint } from "@/components/page-help";
import { Pencil, Plus, Trash2, FolderTree, Lock } from "lucide-react";
import { getSession } from "@/lib/session";
import { query, queryOne } from "@/lib/db";
import type { Category, CategoryGroup } from "@/lib/types";
import { createCategoryAction, updateCategoryAction, deleteCategoryAction } from "./actions";

export const dynamic = "force-dynamic";

// Palette aligned dengan brand ECC (orange + yellow + komplementer)
const COLOR_PALETTE = [
  "#e85d10", // brand orange
  "#fec736", // brand yellow
  "#2e7d6e", // good green
  "#c0392b", // red
  "#2563eb", // info blue
  "#8e44ad", // purple
  "#0a0a0a", // brand black
  "#16a085", // teal
  "#e91e63", // pink
  "#8a8a8a", // neutral gray
];

export default async function KategoriPage({
  searchParams,
}: {
  searchParams: { show?: string; edit?: string; err?: string; msg?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const categories = await query<Category & { group_name: string | null }>(
    `SELECT c.*, g.name AS group_name
       FROM categories c
       LEFT JOIN category_groups g ON g.id = c.group_id
      ORDER BY c.account_code NULLS LAST, c.priority ASC, c.name ASC`
  );
  const groups = await query<CategoryGroup>(
    `SELECT * FROM category_groups ORDER BY display_order, name`
  );

  const showForm = searchParams.show === "form" || !!searchParams.edit;
  const editing = searchParams.edit
    ? categories.find((c) => c.id === Number(searchParams.edit))
    : null;
  const isEdit = !!editing;

  return (
    <>
      <Topbar
        title="Kategori Transaksi"
        role={session.role}
        subtitle="Daftar jenis transaksi (mis. Persembahan, Listrik, Gaji). Berlaku untuk semua cabang."
      />

      <PageHelp
        intro={
          <>
            Setiap transaksi diberi <b>kategori</b> supaya laporan bisa dikelompokkan. Saat mutasi di-upload, sistem memilih kategori
            otomatis berdasarkan <b>kata kunci</b> di keterangan transaksi.
          </>
        }
        steps={[
          <>Klik <b>Tambah kategori</b>, isi nama, tipe (masuk/keluar), dan kata kunci.</>,
          <>Isi <b>Kode akun</b> &amp; <b>Grup</b> jika kategori ini ingin muncul di Laporan Fiskal.</>,
          <>Klik <b>Ubah</b> untuk mengganti isi kategori, atau <b>Hapus</b> untuk menghapusnya.</>,
        ]}
        terms={[
          { term: "Kata kunci", desc: "potongan kata di keterangan mutasi, mis. PLN → kategori Listrik. Pisahkan dengan koma; huruf besar/kecil tidak berpengaruh." },
          { term: "Urutan cek", desc: "angka lebih kecil dicek lebih dulu — berguna bila satu transaksi cocok dengan beberapa kategori." },
          { term: "Grup", desc: "kelompok di Laporan Fiskal (Revenue / Expenses). Atur di Kelola Grup." },
          { term: "Bawaan sistem", desc: "kategori yang tidak bisa diubah/dihapus." },
        ]}
        tips={[<>Kategori yang masih dipakai transaksi tidak bisa dihapus. Ubah dulu kategori transaksinya di menu Transaksi.</>]}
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

      {!showForm && (
        <div className="mb-4 flex justify-end gap-2">
          <Link href="/kategori/grup" className="btn btn-outline"><FolderTree className="h-4 w-4" aria-hidden />Kelola Grup</Link>
          <Link href="/kategori?show=form" className="btn btn-gold"><Plus className="h-4 w-4" aria-hidden />Tambah kategori</Link>
        </div>
      )}

      {showForm && (
        <div className="card mb-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-[14px]">
              {isEdit ? "Ubah kategori" : "Tambah kategori baru"}
            </h2>
            <Link href="/kategori" className="btn btn-outline btn-sm">Batal</Link>
          </div>

          <form
            action={isEdit ? updateCategoryAction.bind(null, editing!.id) : createCategoryAction}
            className="grid grid-cols-1 md:grid-cols-2 gap-3"
          >
            <div>
              <label className="form-label">Nama Kategori</label>
              <input
                name="name"
                className="form-input"
                defaultValue={editing?.name ?? ""}
                placeholder="Mis. Persembahan"
                required
              />
            </div>

            <div>
              <label className="form-label">Jenis transaksi</label>
              <select name="type" className="form-select" defaultValue={editing?.type ?? "keduanya"}>
                <option value="masuk">Masuk (pemasukan)</option>
                <option value="keluar">Keluar (pengeluaran)</option>
                <option value="keduanya">Keduanya (bisa masuk atau keluar)</option>
              </select>
            </div>

            <div>
              <label className="form-label">Kode akun (opsional)</label>
              <input
                name="account_code"
                className="form-input"
                defaultValue={editing?.account_code ?? ""}
                placeholder="Mis. 4001 / 5001"
                pattern="[A-Za-z0-9-]*"
              />
              <p className="text-[11px] text-ink-3 mt-1">Nomor akun untuk Laporan Fiskal. Awali 4 untuk pendapatan, 5 untuk biaya.</p>
            </div>

            <div>
              <label className="form-label">Grup di Laporan Fiskal</label>
              <select name="group_id" className="form-select" defaultValue={editing?.group_id ?? ""}>
                <option value="">— Tanpa grup —</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="form-label">Kata kunci (pisahkan dengan koma)</label>
              <input
                name="keywords_raw"
                className="form-input"
                defaultValue={(editing?.keywords ?? []).join(", ")}
                placeholder="Mis. PERSEMBAHAN, TITHE, PERPULUHAN"
              />
              <p className="text-[10px] text-ink-3 mt-1">
                Jika keterangan transaksi mengandung salah satu kata ini, kategori ini dipilih otomatis. Huruf besar/kecil tidak berpengaruh.
              </p>
            </div>

            <div>
              <label className="form-label">Warna (untuk grafik)</label>
              <div className="flex items-center gap-2">
                <input
                  name="color"
                  className="form-input flex-1"
                  defaultValue={editing?.color ?? "#2563eb"}
                  pattern="^#[0-9a-fA-F]{6}$"
                  required
                  id="color-input"
                />
                <input
                  type="color"
                  defaultValue={editing?.color ?? "#2563eb"}
                  onInput={undefined}
                  className="h-9 w-12 rounded border border-line cursor-pointer"
                  id="color-picker"
                />
              </div>
              <div className="flex gap-1 mt-2">
                {COLOR_PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    data-color={c}
                    className="w-5 h-5 rounded-full border border-line color-swatch"
                    style={{ background: c }}
                    aria-label={c}
                  />
                ))}
              </div>
              <script
                dangerouslySetInnerHTML={{
                  __html: `
                    (function () {
                      const inp = document.getElementById('color-input');
                      const pck = document.getElementById('color-picker');
                      pck.addEventListener('input', e => inp.value = e.target.value);
                      inp.addEventListener('input', e => pck.value = e.target.value);
                      document.querySelectorAll('.color-swatch').forEach(b => {
                        b.addEventListener('click', () => {
                          inp.value = b.dataset.color;
                          pck.value = b.dataset.color;
                        });
                      });
                    })();
                  `,
                }}
              />
            </div>

            <div>
              <label className="form-label">Urutan cek (angka kecil dicek lebih dulu)</label>
              <input
                name="priority"
                type="number"
                min={0}
                max={999}
                className="form-input"
                defaultValue={editing?.priority ?? 100}
                required
              />
            </div>

            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <Link href="/kategori" className="btn btn-outline">Batal</Link>
              <button type="submit" className="btn btn-primary">
                {isEdit ? "Simpan perubahan" : "Tambah kategori"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="card">
        <Hint className="mb-3">{categories.length} kategori. Titik berwarna = warna kategori di grafik laporan.</Hint>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th className="text-left">Kode akun</th>
                <th className="text-left">Nama</th>
                <th className="text-left">Grup</th>
                <th className="text-left">Jenis</th>
                <th className="text-left min-w-[200px]">Kata kunci</th>
                <th className="text-left">Urutan cek</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 px-2 text-ink-2 font-mono text-[12px]">{c.account_code ?? "—"}</td>
                  <td className="py-2.5 px-2">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full mr-2 align-middle"
                      style={{ background: c.color }}
                    />
                    <span className="font-medium">{c.name}</span>
                    {c.is_system && <span className="ml-2 chip chip-gray"><Lock className="mr-0.5 h-3 w-3" aria-hidden />bawaan sistem</span>}
                  </td>
                  <td className="py-2.5 px-2 text-ink-2 text-[11px]">{c.group_name ?? "—"}</td>
                  <td className="py-2.5 px-2 text-ink-2">{c.type === "masuk" ? <span className="chip chip-green">Masuk</span> : c.type === "keluar" ? <span className="chip chip-red">Keluar</span> : <span className="chip chip-gray">Keduanya</span>}</td>
                  <td className="py-2.5 px-2 text-ink-2 text-[11px]">
                    {c.keywords.join(", ") || "—"}
                  </td>
                  <td className="py-2.5 px-2 text-ink-2">{c.priority}</td>
                  <td className="py-2.5 px-2 text-right">
                    {!c.is_system && (
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/kategori?edit=${c.id}`}
                          className="btn btn-outline btn-sm"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden />Ubah
                        </Link>
                        <form
                          action={deleteCategoryAction.bind(null, c.id)}
                          className="inline"
                        >
                          <LoadingButton
                            variant="danger"
                            size="sm"
                            loadingText="Menghapus..."
                            confirm={`Hapus kategori "${c.name}"?\n\nTidak bisa dihapus kalau masih dipakai transaksi.`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />Hapus
                          </LoadingButton>
                        </form>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
