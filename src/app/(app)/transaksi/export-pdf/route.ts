import type { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import PDFDocument from "pdfkit";
import { getActiveSession } from "@/lib/session";
import { query } from "@/lib/db";
import { nowLabel } from "@/lib/format";
import { buildTransaksiFilter, type TxSearchParams } from "@/lib/transaksi-filter";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_ROWS = 5000;

export async function GET(request: NextRequest) {
  const session = await getActiveSession();
  if (!session) return Response.redirect(new URL("/login", request.url));

  const sp = Object.fromEntries(request.nextUrl.searchParams.entries()) as TxSearchParams;
  const f = buildTransaksiFilter(sp, session);

  const totals = await query<{ currency: string; debit: string; credit: string; n: number }>(
    `SELECT t.currency, COALESCE(SUM(t.debit),0)::TEXT AS debit, COALESCE(SUM(t.credit),0)::TEXT AS credit, COUNT(*)::INT AS n
       FROM transactions t WHERE ${f.whereSql} GROUP BY t.currency ORDER BY t.currency`,
    f.params
  );
  const rows = await query<{
    tx_date: string; description: string; debit: string; credit: string; balance: string | null;
    currency: string; category_name: string; branch_code: string; bank: string; account_number: string;
  }>(
    `SELECT t.tx_date::TEXT AS tx_date, t.description, t.debit::TEXT, t.credit::TEXT, t.balance::TEXT,
            t.currency, c.name AS category_name, b.code AS branch_code, a.bank, a.account_number
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       JOIN accounts a ON a.id = t.account_id
       JOIN branches b ON b.id = t.branch_id
      WHERE ${f.whereSql}
      ORDER BY t.tx_date DESC, t.id DESC
      LIMIT ${MAX_ROWS + 1}`,
    f.params
  );
  const truncated = rows.length > MAX_ROWS;
  if (truncated) rows.length = MAX_ROWS;

  const nfFor = (cur: string) =>
    new Intl.NumberFormat("id-ID", { minimumFractionDigits: cur === "IDR" ? 0 : 2, maximumFractionDigits: cur === "IDR" ? 0 : 2 });
  const fmtDate = (d: string) => {
    const [y, m, dd] = d.split("-");
    return `${dd}/${m}/${y}`;
  };

  const M = 28;
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: M, bufferPages: true });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));
  const pageW = doc.page.width, pageH = doc.page.height, usableW = pageW - 2 * M;
  const bottomLimit = pageH - 46;

  // Kolom: Tanggal | Akun | Keterangan | Kategori | Cur | Debit | Kredit | Saldo
  const colW = [52, 110, 0, 120, 30, 82, 82, 88];
  colW[2] = usableW - colW.reduce((s, x) => s + x, 0);
  const align: ("left" | "right")[] = ["left", "left", "left", "left", "left", "right", "right", "right"];
  const rowH = 13;

  function drawRow(vals: string[], o: { bold?: boolean; fill?: string } = {}) {
    const yy = doc.y;
    if (o.fill) doc.rect(M, yy - 1, usableW, rowH).fill(o.fill);
    doc.font(o.bold ? "Helvetica-Bold" : "Helvetica").fontSize(7).fillColor("#1a1a1a");
    let x = M;
    for (let i = 0; i < colW.length; i++) {
      let t = vals[i] ?? "";
      const w = colW[i] - 6;
      if (t && doc.widthOfString(t) > w) { while (t.length > 1 && doc.widthOfString(t + "…") > w) t = t.slice(0, -1); t += "…"; }
      doc.text(t, x + 3, yy + 3, { width: w, align: align[i], lineBreak: false });
      x += colW[i];
    }
    doc.y = yy + rowH;
  }
  const header = () => drawRow(["Tanggal", "Akun", "Keterangan", "Kategori", "Cur", "Debit", "Kredit", "Saldo"], { bold: true, fill: "#f1f0eb" });

  // Header dokumen
  doc.font("Helvetica-Bold").fontSize(14).fillColor("#1a1a1a").text("ECC Global Finance — Daftar Transaksi", M, M);
  const ctx: string[] = [];
  if (f.filterFrom || f.filterTo) ctx.push(`Periode: ${f.filterFrom ? fmtDate(f.filterFrom) : "…"} — ${f.filterTo ? fmtDate(f.filterTo) : "…"}`);
  if (f.filterQ) ctx.push(`Cari: "${f.filterQ}"`);
  if (f.filterDirection) ctx.push(`Arah: ${f.filterDirection === "in" ? "Masuk" : "Keluar"}`);
  doc.font("Helvetica").fontSize(8.5).fillColor("#4a4a4a")
    .text([...ctx, `Diekspor: ${nowLabel()}`].join("   ·   "), M, doc.y + 2);
  doc.moveDown(0.3);
  for (const t of totals) {
    const nf = nfFor(t.currency);
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#1a1a1a")
      .text(`${t.currency}: ${t.n} transaksi · Debit ${nf.format(Number(t.debit))} · Kredit ${nf.format(Number(t.credit))} · Net ${nf.format(Number(t.credit) - Number(t.debit))}`, M, doc.y + 1);
  }
  if (truncated) {
    doc.font("Helvetica-Oblique").fontSize(8).fillColor("#c0392b")
      .text(`Ditampilkan ${MAX_ROWS} transaksi terbaru. Persempit filter untuk melihat sisanya.`, M, doc.y + 2);
  }
  doc.moveDown(0.6);
  header();

  if (rows.length === 0) {
    drawRow(["", "", "Tidak ada transaksi untuk filter ini.", "", "", "", "", ""]);
  }
  for (const r of rows) {
    if (doc.y + rowH > bottomLimit) { doc.addPage(); header(); }
    const nf = nfFor(r.currency);
    const d = Number(r.debit), c = Number(r.credit);
    drawRow([
      fmtDate(r.tx_date),
      `${r.branch_code} · ${r.bank} ${r.account_number.slice(-4)}`,
      r.description,
      r.category_name,
      r.currency,
      d ? nf.format(d) : "",
      c ? nf.format(c) : "",
      r.balance !== null ? nf.format(Number(r.balance)) : "",
    ]);
  }

  // Footer Powered by IDEA
  let logo: Buffer | null = null;
  try { logo = readFileSync(join(process.cwd(), "public", "images", "logo-idea.png")); } catch { logo = null; }
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc.page.margins.bottom = 0; // cegah halaman kosong saat tulis footer
    const fy = pageH - 30;
    doc.font("Helvetica").fontSize(7.5).fillColor("#8a8a8a").text("Powered by", M, fy, { lineBreak: false });
    const tw = doc.widthOfString("Powered by");
    if (logo) { try { doc.image(logo, M + tw + 6, fy - 2, { height: 11 }); } catch { /* abaikan */ } }
    doc.font("Helvetica").fontSize(7.5).fillColor("#8a8a8a")
      .text(`Halaman ${i + 1} dari ${range.count}`, pageW - M - 120, fy, { width: 120, align: "right", lineBreak: false });
  }

  doc.end();
  const buf = await done;
  const stamp = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Transaksi-${stamp}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
