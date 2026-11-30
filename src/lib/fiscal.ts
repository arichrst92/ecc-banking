// Shared logic Laporan Fiskal — dipakai page (/fiskal) & export Excel (/fiskal/export).

import { query } from "./db";
import { getRates, convertCurrency, toNumber, type RateMap } from "./exchange-rate";

export const FISCAL_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type CatRow = {
  id: number;
  name: string;
  type: string;
  account_code: string | null;
  group_id: number | null;
  group_name: string | null;
  kind: string | null;
  group_order: number | null;
};

export type GroupBlock = {
  key: string;
  name: string;
  kind: "revenue" | "expense" | "other";
  cats: CatRow[];
};

export function effKind(c: { kind: string | null; type: string }): "revenue" | "expense" | "other" {
  if (c.kind === "revenue" || c.kind === "expense" || c.kind === "other") return c.kind;
  if (c.type === "masuk") return "revenue";
  if (c.type === "keluar") return "expense";
  return "other";
}

export type Kind = "revenue" | "expense" | "other";

/**
 * Nilai sebuah kategori dari total masuk (credit) & keluar (debit):
 *  - revenue → masuk − keluar (koreksi/reversal pendapatan mengurangi)
 *  - expense → keluar − masuk (refund/donasi masuk ke akun beban mengurangi beban,
 *              tidak lagi hilang dari laporan)
 *  - other   → masuk − keluar (net)
 */
export function categoryValue(kind: Kind, cin: number, cout: number): number {
  if (kind === "revenue") return cin - cout;
  if (kind === "expense") return cout - cin;
  return cin - cout;
}

/** Tanda kontribusi ke Net Surplus: expense mengurangi, lainnya menambah. */
export const netSign = (k: Kind) => (k === "expense" ? -1 : 1);

/**
 * Daftar akun (kategori) + pengelompokan per grup untuk Laporan Fiskal.
 * SATU sumber untuk Laporan Fiskal, Input Anggaran, dan export — supaya
 * daftar & urutan Account Description selalu sama di semua tempat.
 */
export async function loadFiscalAccounts(): Promise<{ cats: CatRow[]; blocks: GroupBlock[] }> {
  const cats = await query<CatRow>(
    `SELECT c.id, c.name, c.type, c.account_code, c.group_id,
            g.name AS group_name, g.kind, g.display_order AS group_order
       FROM categories c
       LEFT JOIN category_groups g ON g.id = c.group_id
      ORDER BY g.display_order NULLS LAST, c.account_code NULLS LAST, c.priority, c.name`
  );
  const blocks: GroupBlock[] = [];
  const blockIdx = new Map<string, GroupBlock>();
  for (const c of cats) {
    const key = c.group_id ? `g${c.group_id}` : "none";
    let blk = blockIdx.get(key);
    if (!blk) {
      // Blok tanpa grup berisi kategori campuran → kind "other" (subtotal = net)
      blk = { key, name: c.group_name ?? "Lainnya (tanpa grup)", kind: c.group_id ? effKind(c) : "other", cats: [] };
      blockIdx.set(key, blk);
      blocks.push(blk);
    }
    blk.cats.push(c);
  }
  return { cats, blocks };
}

export interface FiscalMatrix {
  cats: CatRow[];
  kindByCat: Map<number, Kind>;
  actual: Map<number, number[]>;
  budget: Map<number, number[]>;
  blocks: GroupBlock[];
  rates: RateMap;
  /** Mata uang transaksi/anggaran yang tidak punya kurs → tidak bisa dikonversi & tidak dihitung. */
  missingRates: string[];
}

export interface FiscalSummary {
  net: number[];
  revTotal: number;
  expTotal: number;
  otherTotal: number;
  netTotal: number;
}

/** Ringkasan konsisten: netTotal == SUM(net) == revTotal − expTotal + otherTotal. */
export function summarizeFiscal(
  matrix: Map<number, number[]>,
  blocks: GroupBlock[],
  kindByCat: Map<number, Kind>
): FiscalSummary {
  const net = new Array(12).fill(0);
  let revTotal = 0, expTotal = 0, otherTotal = 0;
  for (const blk of blocks) {
    for (const c of blk.cats) {
      const row = matrix.get(c.id);
      if (!row) continue;
      const k = kindByCat.get(c.id) ?? "other";
      const t = row.reduce((s, x) => s + x, 0);
      for (let i = 0; i < 12; i++) net[i] += netSign(k) * row[i];
      if (k === "revenue") revTotal += t;
      else if (k === "expense") expTotal += t;
      else otherTotal += t;
    }
  }
  return { net, revTotal, expTotal, otherTotal, netTotal: revTotal - expTotal + otherTotal };
}

/**
 * Subtotal per blok. Blok bergrup → jumlah biasa. Blok "Lainnya (tanpa grup)"
 * berisi kategori campuran → dijumlah sebagai net (pendapatan − beban).
 */
export function blockSubtotal(
  blk: GroupBlock,
  matrix: Map<number, number[]>,
  kindByCat: Map<number, Kind>
): number[] {
  const sub = new Array(12).fill(0);
  for (const c of blk.cats) {
    const row = matrix.get(c.id);
    if (!row) continue;
    const sgn = blk.kind === "other" ? netSign(kindByCat.get(c.id) ?? "other") : 1;
    for (let i = 0; i < 12; i++) sub[i] += sgn * row[i];
  }
  return sub;
}

/**
 * Hitung matrix realisasi + anggaran per kategori × 12 bulan,
 * dikonversi ke displayCurrency. filterBranchId null = konsolidasi semua cabang.
 */
export async function computeFiscalMatrix(opts: {
  year: number;
  filterBranchId: number | null;
  displayCurrency: string;
  rates?: RateMap;
}): Promise<FiscalMatrix> {
  const { year, filterBranchId, displayCurrency } = opts;
  const rates = opts.rates ?? (await getRates());

  const { cats, blocks } = await loadFiscalAccounts();

  const actParams: unknown[] = [year];
  let actBranch = "";
  if (filterBranchId) {
    actParams.push(filterBranchId);
    actBranch = `AND t.branch_id = $2`;
  }
  const actRows = await query<{ category_id: number; mon: number; currency: string; cin: string; cout: string }>(
    `SELECT t.category_id, EXTRACT(MONTH FROM t.tx_date)::INT AS mon, t.currency,
            COALESCE(SUM(t.credit), 0)::TEXT AS cin,
            COALESCE(SUM(t.debit), 0)::TEXT AS cout
       FROM transactions t
      WHERE t.archived_at IS NULL AND EXTRACT(YEAR FROM t.tx_date) = $1 ${actBranch}
      GROUP BY t.category_id, mon, t.currency`,
    actParams
  );

  const budParams: unknown[] = [year];
  let budBranch = "";
  if (filterBranchId) {
    budParams.push(filterBranchId);
    budBranch = `AND branch_id = $2`;
  }
  const budRows = await query<{ category_id: number; month: number; currency: string; amt: string }>(
    `SELECT category_id, month, currency, SUM(amount)::TEXT AS amt
       FROM fiscal_budgets
      WHERE fiscal_year = $1 ${budBranch}
      GROUP BY category_id, month, currency`,
    budParams
  );

  const kindByCat = new Map<number, Kind>();
  for (const c of cats) kindByCat.set(c.id, effKind(c));

  const actual = new Map<number, number[]>();
  const budget = new Map<number, number[]>();
  const ensure = (m: Map<number, number[]>, id: number) => {
    let a = m.get(id);
    if (!a) {
      a = new Array(12).fill(0);
      m.set(id, a);
    }
    return a;
  };

  const missing = new Set<string>();
  for (const r of actRows) {
    const kind = kindByCat.get(r.category_id) ?? "other";
    const raw = categoryValue(kind, toNumber(r.cin), toNumber(r.cout));
    const conv = convertCurrency(raw, r.currency, displayCurrency, rates);
    if (conv === null) { missing.add(r.currency); continue; }
    ensure(actual, r.category_id)[r.mon - 1] += conv;
  }
  for (const r of budRows) {
    const conv = convertCurrency(toNumber(r.amt), r.currency, displayCurrency, rates);
    if (conv === null) { missing.add(r.currency); continue; }
    ensure(budget, r.category_id)[r.month - 1] += conv;
  }

  return { cats, kindByCat, actual, budget, blocks, rates, missingRates: [...missing].sort() };
}
