import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/session";

// Logout hanya lewat POST (form di menu Akun) — GET tidak diizinkan supaya
// link/gambar dari situs lain tidak bisa me-logout user (CSRF logout).
export async function POST() {
  clearSessionCookie();
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return NextResponse.redirect(new URL("/login", base), { status: 303 });
}
