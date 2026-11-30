"use client";

/**
 * BottomNav — dock navigasi ala macOS, mengikuti persona ECC Portal
 * (ecc-core-platform/apps/portal/src/components/bottom-dock.tsx):
 *   - dock putih, sudut membulat, bayangan lembut, logo ECC di kiri
 *   - ikon aktif = kotak gradien oranye brand + ikon putih
 *   - grup (Pengaturan, Akun) membuka popover putih di atas ikon
 *   - dock bisa disembunyikan → tinggal gelembung logo ECC (diingat per browser)
 * Popover dirender lewat portal ke <body> dengan posisi fixed supaya tidak
 * terpotong overflow dock (scroll horizontal di HP).
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Upload,
  BarChart3,
  Table2,
  ReceiptText,
  Settings,
  UserCog,
  Church,
  Tags,
  Coins,
  FileCog,
  KeyRound,
  LogOut,
  ChevronDown,
  DatabaseBackup,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";

type Item = { href: string; label: string; Icon: LucideIcon };

const MAIN: Item[] = [
  { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/upload", label: "Upload", Icon: Upload },
  { href: "/laporan", label: "Keuangan", Icon: BarChart3 },
  { href: "/fiskal", label: "Fiskal", Icon: Table2 },
  { href: "/transaksi", label: "Transaksi", Icon: ReceiptText },
];

const SETTINGS: Item[] = [
  { href: "/cabang", label: "Kelola Cabang", Icon: Church },
  { href: "/kategori", label: "Kategori", Icon: Tags },
  { href: "/kurs", label: "Mata Uang & Kurs", Icon: Coins },
  { href: "/format-profiles", label: "Format Parser", Icon: FileCog },
  { href: "/kode-akses", label: "Kode Akses", Icon: KeyRound },
  { href: "/backup", label: "Backup Data", Icon: DatabaseBackup },
];

const DOCK_HIDDEN_KEY = "ecc_finance_dock_hidden";

function useIsActive() {
  const pathname = usePathname() ?? "";
  return (href: string) => pathname === href || pathname.startsWith(href + "/");
}

/** Kotak ikon + label (label hanya tampil mulai layar sm supaya dock muat di HP). */
function DockTile({ Icon, label, active }: { Icon: LucideIcon; label: string; active: boolean }) {
  return (
    <>
      <span
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-200 ease-out sm:h-12 sm:w-12",
          "group-hover:-translate-y-0.5 group-hover:scale-110 group-active:scale-90",
          active
            ? "bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg"
            : "text-neutral-700 group-hover:bg-neutral-100"
        )}
      >
        <Icon className="h-5 w-5 sm:h-[22px] sm:w-[22px]" />
      </span>
      <span
        className={cn(
          "hidden max-w-[72px] truncate text-center text-[10px] font-medium leading-tight transition-colors sm:block",
          active ? "text-brand-700" : "text-neutral-600 group-hover:text-brand-600"
        )}
      >
        {label}
      </span>
    </>
  );
}

const Divider = () => <div className="mx-0.5 h-10 w-px shrink-0 self-center bg-neutral-200 sm:mx-1 sm:h-14" />;

export function BottomNav({ role, branchName }: { role: "global" | "branch"; branchName: string }) {
  const isActive = useIsActive();
  const pathname = usePathname();
  const [open, setOpen] = useState<"settings" | "account" | null>(null);
  const [hidden, setHidden] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<{ left: number; bottom: number } | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const settingsBtn = useRef<HTMLButtonElement | null>(null);
  const accountBtn = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setMounted(true);
    try {
      setHidden(localStorage.getItem(DOCK_HIDDEN_KEY) === "1");
    } catch {
      /* abaikan */
    }
  }, []);

  // Tutup popover saat pindah halaman
  useEffect(() => setOpen(null), [pathname]);

  // Ruang bawah konten = tinggi dock nyata → CSS var --dock-space (dipakai <main>)
  useEffect(() => {
    const el = dockRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const update = () => {
      const h = hidden ? 56 : el.getBoundingClientRect().height;
      root.style.setProperty("--dock-space", `${Math.ceil(h + 16 + 24)}px`);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [hidden]);

  // Posisi popover mengikuti tombol pemicunya
  useEffect(() => {
    const btn = open === "settings" ? settingsBtn.current : open === "account" ? accountBtn.current : null;
    if (!btn) {
      setPos(null);
      return;
    }
    const compute = () => {
      const r = btn.getBoundingClientRect();
      const half = Math.min(240, window.innerWidth - 16) / 2;
      const left = Math.min(Math.max(r.left + r.width / 2, half + 8), window.innerWidth - half - 8);
      setPos({ left, bottom: window.innerHeight - r.top + 8 });
    };
    compute();
    window.addEventListener("resize", compute);
    window.addEventListener("scroll", compute, true);
    return () => {
      window.removeEventListener("resize", compute);
      window.removeEventListener("scroll", compute, true);
    };
  }, [open]);

  const setDockHidden = (v: boolean) => {
    setHidden(v);
    setOpen(null);
    try {
      localStorage.setItem(DOCK_HIDDEN_KEY, v ? "1" : "0");
    } catch {
      /* abaikan */
    }
  };

  const settingsActive = SETTINGS.some((s) => isActive(s.href));

  const popover =
    mounted && open && pos
      ? createPortal(
          <div
            className="ecc-dock-popover fixed z-[45] w-[min(240px,calc(100vw-1rem))] origin-bottom rounded-xl border border-neutral-200 bg-white py-1.5 shadow-2xl print-hide"
            style={{ left: pos.left, bottom: pos.bottom, transform: "translateX(-50%)" }}
          >
            {open === "settings" ? (
              <>
                <div className="mb-1 border-b border-neutral-100 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                  Pengaturan
                </div>
                {SETTINGS.map(({ href, label, Icon }) => {
                  const on = isActive(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setOpen(null)}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2 text-sm transition-colors",
                        on ? "bg-gradient-to-r from-brand-50 to-brand-100/60 font-medium text-brand-700" : "text-neutral-700 hover:bg-neutral-50"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 truncate">{label}</span>
                      {on && <span className="h-1.5 w-1.5 rounded-full bg-gradient-to-br from-brand-500 to-brand-700" />}
                    </Link>
                  );
                })}
              </>
            ) : (
              <>
                <div className="flex items-center gap-3 border-b border-neutral-100 px-3 py-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full grad-orange">
                    <UserCog className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-neutral-900">
                      {role === "global" ? "Global Admin" : branchName}
                    </div>
                    <div className="text-xs text-neutral-500">{role === "global" ? "Akses semua cabang" : "Akses cabang"}</div>
                  </div>
                </div>
                <form action="/logout" method="post" className="px-1.5 pt-1">
                  <button
                    type="submit"
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm text-red-600 transition-colors hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4" />
                    Keluar
                  </button>
                </form>
              </>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {/* Backdrop untuk menutup popover saat klik di luar */}
      {open && <div className="fixed inset-0 z-[35]" aria-hidden onClick={() => setOpen(null)} />}

      {/* Gelembung logo ECC (dock tersembunyi) */}
      <button
        type="button"
        onClick={() => setDockHidden(false)}
        aria-label="Tampilkan menu"
        title="Tampilkan menu"
        tabIndex={hidden ? 0 : -1}
        className={cn(
          "fixed left-1/2 z-40 flex h-14 w-14 items-center justify-center rounded-full border border-neutral-200 bg-white transition-all duration-300 ease-out hover:scale-110 hover:ring-4 hover:ring-brand-100 print-hide",
          hidden ? "-translate-x-1/2 translate-y-0 opacity-100" : "pointer-events-none -translate-x-1/2 translate-y-8 opacity-0"
        )}
        style={{
          bottom: "calc(1rem + env(safe-area-inset-bottom, 0px))",
          boxShadow: "0 12px 28px -8px rgba(234,88,12,0.35), 0 4px 12px -4px rgba(0,0,0,0.12)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/logo-ecc-church.webp" alt="ECC" className="h-8 w-auto" />
      </button>

      <div
        ref={dockRef}
        aria-hidden={hidden}
        className={cn(
          "fixed left-1/2 z-40 max-w-[calc(100vw-0.75rem)] -translate-x-1/2 transition-all duration-300 ease-out print-hide",
          hidden ? "pointer-events-none translate-y-[120%] opacity-0" : "translate-y-0 opacity-100"
        )}
        style={{ bottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }}
      >
        <nav
          aria-label="Menu utama"
          className="no-scrollbar flex items-end gap-0 overflow-x-auto rounded-2xl border border-neutral-200 bg-white px-1.5 py-1.5 sm:gap-1 sm:px-3 sm:py-2.5"
          style={{ boxShadow: "0 20px 40px -12px rgba(0,0,0,0.15), 0 4px 12px -4px rgba(0,0,0,0.08)" }}
        >
          {/* Logo ECC */}
          <Link href="/dashboard" aria-label="ECC Global Finance" className="group flex shrink-0 flex-col items-center gap-1">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl transition duration-200 ease-out group-hover:-translate-y-0.5 group-hover:scale-110 group-hover:bg-neutral-100 sm:h-12 sm:w-12">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/logo-ecc-church.webp" alt="ECC" className="h-7 w-auto sm:h-8" />
            </span>
            <span className="hidden text-[10px] font-medium leading-tight text-neutral-600 group-hover:text-brand-600 sm:block">
              Finance
            </span>
          </Link>

          <Divider />

          {MAIN.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              title={label}
              aria-label={label}
              className="group flex shrink-0 flex-col items-center gap-1"
            >
              <DockTile Icon={Icon} label={label} active={isActive(href)} />
            </Link>
          ))}

          <Divider />

          {role === "global" && (
            <button
              ref={settingsBtn}
              type="button"
              title="Pengaturan"
              aria-label="Pengaturan"
              aria-expanded={open === "settings"}
              onClick={() => setOpen(open === "settings" ? null : "settings")}
              className="group flex shrink-0 flex-col items-center gap-1"
            >
              <DockTile Icon={Settings} label="Pengaturan" active={settingsActive || open === "settings"} />
            </button>
          )}

          <button
            ref={accountBtn}
            type="button"
            title="Akun"
            aria-label="Akun"
            aria-expanded={open === "account"}
            onClick={() => setOpen(open === "account" ? null : "account")}
            className="group flex shrink-0 flex-col items-center gap-1"
          >
            <DockTile Icon={UserCog} label="Akun" active={open === "account"} />
          </button>

          {/* Sembunyikan dock → gelembung logo */}
          <button
            type="button"
            onClick={() => setDockHidden(true)}
            title="Sembunyikan menu"
            aria-label="Sembunyikan menu"
            className="group hidden shrink-0 flex-col items-center gap-1 self-center px-0.5 sm:flex"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-100 text-neutral-500 transition group-hover:bg-brand-50 group-hover:text-brand-600 sm:h-8 sm:w-8">
              <ChevronDown className="h-4 w-4" />
            </span>
            <span className="hidden text-[10px] font-medium leading-tight text-neutral-500 group-hover:text-brand-600 sm:block">
              Sembunyikan
            </span>
          </button>
        </nav>
      </div>

      {popover}
    </>
  );
}
