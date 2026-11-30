import { query } from "@/lib/db";
import type { Branch } from "@/lib/types";
import { LoginSubmitButton } from "./login-button";
import { loginAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: { err?: string };
}) {
  const branches = await query<Pick<Branch, "id" | "name" | "code" | "status">>(
    `SELECT id, name, code, status FROM branches WHERE status = 'aktif' ORDER BY name`
  );

  const fieldCls =
    "w-full px-3 py-2.5 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-900 outline-none transition focus:ring-2 focus:ring-brand-500 focus:border-transparent";

  return (
    <div className="min-h-screen flex items-center justify-center fabric-login px-4 py-10">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/logo-ecc-church.webp" alt="ECC Church" className="mx-auto h-28 w-auto" />
          <h1 className="text-2xl font-bold mt-4 text-neutral-900">ECC Global Finance</h1>
          <p className="text-neutral-500 text-sm mt-1">Sistem Rekap Keuangan</p>
        </div>

        <div className="bg-white rounded-2xl shadow-lg border border-neutral-200 p-6 sm:p-8">
          <h2 className="text-lg font-semibold mb-1 text-neutral-900">Masuk ke Sistem</h2>
          <p className="text-sm text-neutral-500 mb-5">Masukkan kode akses 8 digit untuk melanjutkan.</p>

          <form action={loginAction} className="space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-neutral-700">Masuk sebagai</span>
              <select name="scope" defaultValue="global" className={`mt-1 ${fieldCls}`} id="auth-scope">
                <option value="global">Global Administrator</option>
                <option value="branch">Cabang / Jemaat</option>
              </select>
            </label>

            <label id="branch-wrap" className="hidden">
              <span className="text-sm font-medium text-neutral-700">Pilih cabang</span>
              <select name="branch_id" className={`mt-1 ${fieldCls}`} defaultValue="">
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-neutral-700">Kode akses</span>
              <input
                name="code"
                type="password"
                inputMode="numeric"
                maxLength={8}
                pattern="\d{8}"
                placeholder="••••••••"
                required
                className={`mt-1 ${fieldCls} text-center font-mono text-lg tracking-[0.4em]`}
              />
            </label>

            {searchParams.err && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{searchParams.err}</div>
            )}

            <LoginSubmitButton />
          </form>
        </div>

        <div className="mt-8 flex items-center justify-center gap-2 opacity-70">
          <span className="text-xs text-neutral-500">Powered by</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/logo-idea.webp" alt="IDEA" className="h-4 w-auto" />
        </div>
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
            (function () {
              const s = document.getElementById('auth-scope');
              const w = document.getElementById('branch-wrap');
              function sync(){ w.classList.toggle('hidden', s.value !== 'branch'); }
              s.addEventListener('change', sync); sync();
            })();
          `,
        }}
      />
    </div>
  );
}
