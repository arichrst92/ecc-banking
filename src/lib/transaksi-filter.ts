// Filter transaksi bersama — dipakai halaman /transaksi dan export PDF-nya,
// supaya hasil export selalu sama persis dengan yang tampil di layar.

import { buildTxWhere } from "./hierarchy";
import { isValidISODate } from "./format";
import type { Session } from "./session";

export type TxSearchParams = {
  branch_id?: string;
  segment_id?: string;
  sub_id?: string;
  account_id?: string;
  upload_id?: string;
  category_id?: string;
  direction?: string;
  from?: string;
  to?: string;
  q?: string;
};

/** ID positif saja; "abc", "-1", "" → null (cegah NaN masuk ke SQL). */
const posInt = (v: string | null | undefined): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function buildTransaksiFilter(sp: TxSearchParams, session: Session) {
  const filterBranchId = session.role === "branch" ? session.branchId! : posInt(sp.branch_id);
  const filterSegmentId = posInt(sp.segment_id);
  const filterSubId = posInt(sp.sub_id);
  const filterAccountId = posInt(sp.account_id);
  const filterUploadId = posInt(sp.upload_id);
  const filterCategoryId = posInt(sp.category_id);
  const filterDirection = sp.direction === "in" || sp.direction === "out" ? sp.direction : null;
  // Tanggal tidak valid diabaikan (sebelumnya bikin error SQL)
  const filterFrom = isValidISODate(sp.from) ? sp.from : null;
  const filterTo = isValidISODate(sp.to) ? sp.to : null;
  const filterQ = (sp.q ?? "").trim();

  const whereParts: string[] = [`t.archived_at IS NULL`];
  const params: unknown[] = [];

  const hier = buildTxWhere(
    {
      branchId: filterBranchId ?? undefined,
      segmentId: filterSegmentId ?? undefined,
      subId: filterSubId ?? undefined,
      accountId: filterAccountId ?? undefined,
    },
    params.length + 1
  );
  whereParts.push(...hier.whereParts);
  params.push(...hier.params);

  if (filterUploadId) {
    params.push(filterUploadId);
    whereParts.push(`t.upload_id = $${params.length}`);
  }
  if (filterCategoryId) {
    params.push(filterCategoryId);
    whereParts.push(`t.category_id = $${params.length}`);
  }
  if (filterDirection) {
    params.push(filterDirection);
    whereParts.push(`t.direction = $${params.length}`);
  }
  if (filterFrom) {
    params.push(filterFrom);
    whereParts.push(`t.tx_date >= $${params.length}`);
  }
  if (filterTo) {
    params.push(filterTo);
    whereParts.push(`t.tx_date <= $${params.length}`);
  }
  if (filterQ) {
    // ILIKE partial match; escape wildcard dari input user
    const escaped = filterQ.replace(/[\\%_]/g, (m) => "\\" + m);
    params.push(`%${escaped}%`);
    whereParts.push(`t.description ILIKE $${params.length}`);
  }

  return {
    filterBranchId,
    filterSegmentId,
    filterSubId,
    filterAccountId,
    filterUploadId,
    filterCategoryId,
    filterDirection,
    filterFrom,
    filterTo,
    filterQ,
    whereSql: whereParts.join(" AND "),
    params,
  };
}

/** Query string dari filter aktif (untuk link pagination / export). */
export function transaksiFilterQS(f: ReturnType<typeof buildTransaksiFilter>, isGlobal: boolean): URLSearchParams {
  const qs = new URLSearchParams();
  if (isGlobal && f.filterBranchId) qs.set("branch_id", String(f.filterBranchId));
  if (f.filterSegmentId) qs.set("segment_id", String(f.filterSegmentId));
  if (f.filterSubId) qs.set("sub_id", String(f.filterSubId));
  if (f.filterAccountId) qs.set("account_id", String(f.filterAccountId));
  if (f.filterUploadId) qs.set("upload_id", String(f.filterUploadId));
  if (f.filterCategoryId) qs.set("category_id", String(f.filterCategoryId));
  if (f.filterDirection) qs.set("direction", f.filterDirection);
  if (f.filterFrom) qs.set("from", f.filterFrom);
  if (f.filterTo) qs.set("to", f.filterTo);
  if (f.filterQ) qs.set("q", f.filterQ);
  return qs;
}
