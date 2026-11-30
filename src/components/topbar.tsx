import { ViewToggle } from "./view-toggle";

/** Header halaman — gaya ECC Portal (judul tebal netral, subjudul abu). */
export function Topbar({
  title, role, subtitle, viewMode,
}: {
  title: string;
  role: "global" | "branch";
  subtitle?: string;
  viewMode?: "native" | "usd";
}) {
  return (
    // flex-wrap: di layar sempit tombol/badge turun ke baris baru, tidak menindih judul
    <div className="mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 print-hide">
      <div className="min-w-0 flex-1 basis-[220px]">
        <h1 className="text-2xl font-bold text-neutral-900">{title}</h1>
        {subtitle && <p className="text-sm text-neutral-500 mt-1 break-words">{subtitle}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {viewMode !== undefined && <ViewToggle mode={viewMode} />}
        {/* Badge peran disembunyikan di HP — info sesi ada di menu Akun pada dock */}
        <span
          className={
            (role === "global"
              ? "bg-gradient-to-br from-brand-50 to-brand-100 text-brand-700 border-brand-200"
              : "bg-neutral-100 text-neutral-700 border-neutral-200") +
            " hidden sm:inline-block whitespace-nowrap border text-[11px] font-semibold px-2.5 py-1 rounded-full"
          }
        >
          {role === "global" ? "Global Admin" : "Cabang"}
        </span>
      </div>
    </div>
  );
}
