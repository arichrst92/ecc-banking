import { AlertTriangle, Bot, Eye, FileCog, Power, PowerOff, Trash2 } from "lucide-react";
import { PageHelp, EmptyState } from "@/components/page-help";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { getSession } from "@/lib/session";
import { query } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { FormatProfile } from "@/lib/types";
import { LoadingButton } from "@/components/loading-button";
import { toggleProfileStatusAction, deleteProfileAction } from "./actions";

export const dynamic = "force-dynamic";

type Row = Pick<
  FormatProfile,
  "id" | "name" | "bank_hint" | "status" | "created_by" |
  "upload_count" | "success_count" | "fail_count" |
  "last_used_at" | "llm_model" | "llm_cost_usd" | "created_at"
>;

export default async function FormatProfilesPage({
  searchParams,
}: {
  searchParams: { err?: string; msg?: string };
}) {
  const session = getSession()!;
  if (session.role !== "global") redirect("/dashboard");

  const profiles = await query<Row>(
    `SELECT id, name, bank_hint, status, created_by,
            upload_count, success_count, fail_count,
            last_used_at, llm_model, llm_cost_usd, created_at
       FROM format_profiles
       ORDER BY status, last_used_at DESC NULLS LAST, name`
  );

  // Total cost LLM yang sudah keluar
  const totalCostRow = await query<{ total: string }>(
    `SELECT COALESCE(SUM(llm_cost_usd), 0)::TEXT AS total FROM format_profiles WHERE created_by = 'llm'`
  );
  const totalCost = parseFloat(totalCostRow[0]?.total ?? "0");

  return (
    <>
      <Topbar
        title="Kelola Format Parser"
        role={session.role}
        subtitle={`${profiles.length} format bank · ${profiles.filter(p => p.status === "active").length} aktif · biaya AI total $${totalCost.toFixed(4)}`}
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

      <PageHelp
        intro={
          <>
            Setiap bank punya bentuk file mutasi yang berbeda. Halaman ini berisi daftar <b>format bank</b> yang sudah dikenali sistem.
            Format baru dipelajari <b>otomatis oleh AI</b> saat pertama kali di-upload, lalu dipakai ulang untuk upload berikutnya (cepat &amp; tanpa biaya).
          </>
        }
        terms={[
          { term: "Aktif", desc: "format ini dipakai untuk membaca file yang bentuknya sama." },
          { term: "Nonaktif", desc: "tidak dipakai; file dengan bentuk ini akan dipelajari ulang oleh AI." },
          { term: "Perlu ditinjau", desc: "format baru yang sebaiknya dicek hasil bacanya." },
          { term: "Dibuat oleh", desc: "AI (otomatis), Manual (diatur admin), atau Bawaan (sudah ada sejak awal)." },
          { term: "Biaya AI", desc: "biaya sekali saat AI mempelajari format tersebut." },
        ]}
        tips={[
          <>Jika hasil baca suatu bank sering salah, klik <b>Nonaktifkan</b> — upload berikutnya akan dipelajari ulang.</>,
          <><AlertTriangle className="mr-1 inline-block h-3.5 w-3.5 align-[-2px] text-amber-600" aria-hidden />Halaman ini untuk admin teknis. Pengguna biasa tidak perlu mengubah apa pun di sini.</>,
        ]}
      />

      {profiles.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<FileCog className="h-6 w-6" aria-hidden />}
            title="Belum ada format bank"
            action={<Link href="/upload" className="btn btn-gold btn-sm">Upload Mutasi</Link>}
          >
            Format akan muncul otomatis setelah file mutasi dari bank baru di-upload.
          </EmptyState>
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="text-left">Nama format</th>
                  <th className="text-left">Dibuat oleh</th>
                  <th className="text-center">Status</th>
                  <th className="text-right">Pemakaian</th>
                  <th className="text-right">Biaya AI</th>
                  <th className="text-left">Terakhir dipakai</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p) => {
                  const successRate = p.upload_count > 0
                    ? (p.success_count / p.upload_count * 100).toFixed(0)
                    : "—";
                  return (
                    <tr key={p.id}>
                      <td className="py-2.5 px-2">
                        <div className="font-medium">{p.name}</div>
                        {p.bank_hint && (
                          <div className="text-[10px] text-ink-3">{p.bank_hint}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        {p.created_by === "llm" ? (
                          <span className="chip chip-purple" title={p.llm_model ?? undefined}><Bot className="mr-0.5 inline-block h-3 w-3 align-[-2px]" aria-hidden />AI</span>
                        ) : p.created_by === "manual" ? (
                          <span className="chip chip-blue">Manual</span>
                        ) : (
                          <span className="chip chip-gray">Bawaan</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`chip ${
                            p.status === "active"
                              ? "chip-green"
                              : p.status === "pending_review"
                              ? "chip-amber"
                              : "chip-gray"
                          }`}
                        >
                          {p.status === "active" ? "Aktif" : p.status === "pending_review" ? "Perlu ditinjau" : "Nonaktif"}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <div className="font-medium">{p.upload_count}× upload</div>
                        <div className="text-[10px] text-ink-3">
                          {p.success_count} sukses
                          {p.fail_count > 0 && <span className="text-bad-2">, {p.fail_count} gagal</span>}
                          {" · "}{successRate}%
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right text-ink-2">
                        {p.llm_cost_usd ? `$${parseFloat(p.llm_cost_usd).toFixed(4)}` : "—"}
                      </td>
                      <td className="py-2.5 px-2 text-[10px] text-ink-3">
                        {p.last_used_at ? formatDateTime(p.last_used_at) : "belum dipakai"}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/format-profiles/${p.id}`}
                            className="btn btn-outline btn-sm"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden />Detail
                          </Link>
                          {p.status === "active" ? (
                            <form action={toggleProfileStatusAction.bind(null, p.id, "disabled")} className="inline">
                              <LoadingButton
                                variant="outline"
                                size="sm"
                                loadingText="Memproses..."
                                confirm={`Nonaktifkan format "${p.name}"?\n\nFile berikutnya dengan bentuk ini akan dipelajari ulang oleh AI (lebih lama & ada biaya kecil).`}
                              >
                                <PowerOff className="h-3.5 w-3.5" aria-hidden />Nonaktifkan
                              </LoadingButton>
                            </form>
                          ) : (
                            <form action={toggleProfileStatusAction.bind(null, p.id, "active")} className="inline">
                              <LoadingButton variant="success" size="sm" loadingText="Memproses...">
                                <Power className="h-3.5 w-3.5" aria-hidden />Aktifkan
                              </LoadingButton>
                            </form>
                          )}
                          <form action={deleteProfileAction.bind(null, p.id)} className="inline">
                            <LoadingButton
                              variant="danger"
                              size="sm"
                              loadingText="Menghapus..."
                              confirm={
                                `Hapus format "${p.name}" secara permanen?\n\n` +
                                (p.upload_count > 0
                                  ? `Format ini sudah dipakai ${p.upload_count}× upload. Riwayat upload dan transaksinya TIDAK terhapus.\n\n`
                                  : "") +
                                `Tindakan ini tidak bisa dibatalkan. Lanjutkan?`
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />Hapus
                            </LoadingButton>
                          </form>
                        </div>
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
