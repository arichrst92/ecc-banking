import { ViewToggle } from "./view-toggle";

export function Topbar({
  title, role, subtitle, viewMode,
}: {
  title: string;
  role: "global" | "branch";
  subtitle?: string;
  viewMode?: "native" | "usd";
}) {
  const [first, ...rest] = title.split(" ");
  return (
    // flex-wrap: di layar sempit tombol/badge turun ke baris baru, tidak menindih judul
    <div className="mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 print-hide">
      <div className="min-w-0 flex-1 basis-[220px]">
        <h1 className="font-serif text-2xl text-navy font-light">
          {first} <span className="font-semibold">{rest.join(" ")}</span>
        </h1>
        {subtitle && <p className="text-[12px] text-ink-3 mt-0.5 break-words">{subtitle}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {viewMode !== undefined && <ViewToggle mode={viewMode} />}
        {/* Badge peran disembunyikan di HP — info sesi ada di menu Akun pada dock */}
        <span
          className={
            (role === "global"
              ? "bg-brand-orange text-white"
              : "bg-brand-black text-brand-yellow") +
            " hidden sm:inline-block whitespace-nowrap text-[9px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider"
          }
        >
          {role === "global" ? "Global Admin" : "Cabang"}
        </span>
      </div>
    </div>
  );
}
