import type { ReactNode } from "react";
import { ChevronDown, HelpCircle, Info, Lightbulb } from "lucide-react";

/**
 * Panduan singkat di atas halaman untuk pengguna awam.
 * - `intro`  : 1–2 kalimat "halaman ini untuk apa" (selalu terlihat)
 * - `steps`  : langkah demi langkah (di dalam lipatan "Cara pakai")
 * - `terms`  : penjelasan istilah yang muncul di halaman
 * - `tips`   : catatan / hal yang perlu diperhatikan
 */
export function PageHelp({
  intro,
  steps,
  terms,
  tips,
  open = false,
}: {
  intro: ReactNode;
  steps?: ReactNode[];
  terms?: { term: string; desc: ReactNode }[];
  tips?: ReactNode[];
  open?: boolean;
}) {
  const hasMore = (steps?.length ?? 0) + (terms?.length ?? 0) + (tips?.length ?? 0) > 0;
  return (
    <div className="page-help mb-4 rounded-xl border grad-soft print-hide">
      <div className="flex items-start gap-3 px-4 py-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg grad-orange shadow-sm">
          <HelpCircle className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 text-[13px] leading-relaxed text-neutral-700">{intro}</div>
      </div>
      {hasMore && (
        <details className="group border-t border-brand-100" open={open}>
          <summary className="flex cursor-pointer list-none items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-brand-700 hover:bg-brand-50/60 [&::-webkit-details-marker]:hidden">
            <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden />
            <span className="group-open:hidden">Lihat cara pakai halaman ini</span>
            <span className="hidden group-open:inline">Tutup panduan</span>
          </summary>
          <div className="grid gap-5 px-4 pb-4 pt-1 md:grid-cols-2">
            {steps && steps.length > 0 && (
              <div className={terms || tips ? "" : "md:col-span-2"}>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Langkah-langkah</div>
                <ol className="space-y-2">
                  {steps.map((s, i) => (
                    <li key={i} className="flex gap-2.5 text-[13px] leading-relaxed text-neutral-700">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full grad-orange text-[11px] font-bold">
                        {i + 1}
                      </span>
                      <span className="min-w-0">{s}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {(terms?.length || tips?.length) ? (
              <div className="space-y-4">
                {terms && terms.length > 0 && (
                  <div>
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Arti istilah</div>
                    <dl className="space-y-1.5">
                      {terms.map((t) => (
                        <div key={t.term} className="text-[13px] leading-relaxed">
                          <dt className="inline font-semibold text-neutral-900">{t.term}</dt>
                          <dd className="inline text-neutral-600"> — {t.desc}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
                {tips && tips.length > 0 && (
                  <div>
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Perlu diperhatikan</div>
                    <ul className="space-y-1.5">
                      {tips.map((t, i) => (
                        <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-neutral-600">
                          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden />
                          <span className="min-w-0">{t}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </details>
      )}
    </div>
  );
}

/** Catatan kecil di bawah judul tabel / kolom: menjelaskan isi atau aksi. */
export function Hint({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p className={"flex items-start gap-1.5 text-[12px] leading-relaxed text-neutral-500 " + className}>
      <Info className="mt-[2px] h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Keadaan kosong yang ramah: ikon + penjelasan + (opsional) tombol aksi. */
export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      {icon && (
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-50 to-brand-100 text-brand-600">
          {icon}
        </span>
      )}
      <div className="text-[14px] font-semibold text-neutral-800">{title}</div>
      {children && <div className="mt-1 max-w-md text-[13px] leading-relaxed text-neutral-500">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
