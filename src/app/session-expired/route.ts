import { NextResponse } from "next/server";
import { getSession, isSessionStillValid, clearSessionCookie } from "@/lib/session";

export const dynamic = "force-dynamic";

// Dipanggil layout saat cookie sesi ada tapi sudah dicabut (kode akses di-reset
// atau dinonaktifkan). Cookie hanya dihapus kalau sesinya MEMANG tidak berlaku,
// jadi route ini tidak bisa dipakai untuk me-logout user yang sah.
export async function GET() {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const s = getSession();
  if (s && (await isSessionStillValid(s))) {
    return NextResponse.redirect(new URL("/dashboard", base));
  }
  clearSessionCookie();
  const msg = encodeURIComponent("Sesi berakhir karena kode akses telah diubah. Silakan login ulang.");
  return NextResponse.redirect(new URL(`/login?err=${msg}`, base));
}
