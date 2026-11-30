// Format helpers untuk display di UI.

export function formatMoney(amount: string | number | null | undefined, currency = "IDR"): string {
  if (amount === null || amount === undefined || amount === "") return "—";
  const n = typeof amount === "string" ? parseFloat(amount) : amount;
  if (isNaN(n)) return "—";
  try {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency,
      minimumFractionDigits: currency === "IDR" ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${currency} ${n.toLocaleString("id-ID")}`;
  }
}

export function formatDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleString("id-ID", {
    day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export function maskAccountNumber(no: string): string {
  if (no.length <= 6) return no;
  return no.slice(0, 3) + "***" + no.slice(-3);
}

// ── Tanggal berbasis zona waktu aplikasi (default WIB) ──
// Jangan pakai toISOString() untuk tanggal lokal: di zona UTC+7 hasilnya
// mundur 1 hari (mis. 1 Nov 00:00 WIB = 31 Okt 17:00 UTC).
export const APP_TZ = process.env.APP_TIMEZONE || "Asia/Jakarta";

/** "YYYY-MM-DD" untuk tanggal hari ini di zona aplikasi. */
export function todayISO(tz: string = APP_TZ): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Rentang bulan berjalan (tanggal 1 s/d akhir bulan) di zona aplikasi. */
export function currentMonthRange(tz: string = APP_TZ): { from: string; to: string } {
  const [y, m] = todayISO(tz).split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}

/** Validasi string tanggal "YYYY-MM-DD" yang benar-benar ada di kalender. */
export function isValidISODate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Label waktu sekarang untuk header/footer export (zona aplikasi). */
export function nowLabel(tz: string = APP_TZ): string {
  return new Date().toLocaleString("id-ID", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }) + (tz === "Asia/Jakarta" ? " WIB" : "");
}
