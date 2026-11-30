// Parse angka yang diketik user dengan format Indonesia maupun internasional.
//   "1.000.000"     → 1000000      (titik = pemisah ribuan)
//   "1.234.567,89"  → 1234567.89   (koma = desimal)
//   "1,234,567.89"  → 1234567.89
//   "1500000"       → 1500000
//   "Rp 2.500.000"  → 2500000
//   ""              → 0
// Return null kalau tidak bisa dibaca atau negatif — caller harus MENGABAIKAN
// input itu (jangan dianggap 0, supaya data tidak terhapus diam-diam).

export function parseAmountInput(raw: unknown): number | null {
  let s = String(raw ?? "").trim();
  if (s === "") return 0;
  s = s.replace(/^(rp|idr)\.?\s*/i, "").replace(/\s+/g, "");
  if (s === "" || s === "-") return 0;
  if (!/^[0-9.,]+$/.test(s)) return null;

  const hasDot = s.includes(".");
  const hasComma = s.includes(",");
  if (hasDot && hasComma) {
    const dec = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
    const thou = dec === "," ? "." : ",";
    s = s.split(thou).join("").replace(dec, ".");
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.split(".").join("");
  } else if (hasComma) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.split(",").join("") : s.replace(",", ".");
  }

  if ((s.match(/\./g) ?? []).length > 1) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}
