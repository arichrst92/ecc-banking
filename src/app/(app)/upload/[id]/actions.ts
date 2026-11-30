"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, queryOne, query, tx } from "@/lib/db";
import { getActiveSession } from "@/lib/session";
import { logAudit } from "@/lib/audit";
import { recalcAccountBalance } from "@/lib/account-balance";
import { detectAndParse } from "@/parsers/registry";
import { readUploadFile, deleteUploadFile } from "@/lib/upload-storage";
import { categorize } from "@/parsers/categorizer";
import { batchCategorize, type BatchCategorizeResult } from "@/parsers/ai-categorizer";
import { computeDupHash } from "@/lib/dup-hash";
import type { Category } from "@/lib/types";

export async function confirmUploadAction(uploadId: number) {
  const session = await getActiveSession();
  if (!session) redirect("/login");

  const upload = await queryOne<{
    id: number;
    account_id: number;
    branch_id: number;
    status: string;
    storage_path: string | null;
    parser_name: string;
    format_profile_id: number | null;
    currency: string;
    opening_balance: string | null;
    closing_balance: string | null;
    date_from: string;
    date_to: string;
    categorization_cache: BatchCategorizeResult | null;
  }>(`SELECT * FROM uploads WHERE id = $1`, [uploadId]);

  if (!upload) redirect("/upload?err=Upload%20tidak%20ditemukan");
  if (upload.status !== "pending") {
    redirect(`/upload?err=${encodeURIComponent(`Upload sudah pernah diproses (status: ${upload.status})`)}`);
  }
  if (!upload.storage_path) {
    redirect(`/upload?err=${encodeURIComponent("File mutasi hilang dari penyimpanan")}`);
  }

  // RBAC
  if (session.role === "branch" && upload.branch_id !== session.branchId) {
    redirect("/upload?err=Akses%20ditolak");
  }

  // Mark processing — atomik: hanya 1 request yang boleh lolos (cegah double-submit)
  const claimed = await db.query(
    `UPDATE uploads SET status='processing' WHERE id = $1 AND status = 'pending' RETURNING id`,
    [uploadId]
  );
  if (!claimed.rowCount) {
    redirect(`/upload?err=${encodeURIComponent("Upload ini sedang/ sudah diproses oleh permintaan lain")}`);
  }

  let content: string;
  try {
    content = await readUploadFile(upload.storage_path);
  } catch (e: any) {
    await db.query(
      `UPDATE uploads SET status='failed', error_message=$1 WHERE id=$2`,
      [`Read file failed: ${e.message}`, uploadId]
    );
    redirect(`/upload?err=${encodeURIComponent("Gagal baca file: " + e.message)}`);
  }

  // Re-parse — pakai force_profile_id supaya bypass detect_patterns yg mungkin kurang akurat.
  // Saat upload pertama (LLM bootstrap), format_profile_id sudah ter-simpan di upload row.
  let parsed;
  try {
    const detected = await detectAndParse(content, upload.storage_path, {
      actor_role: session.role,
      allow_llm_fallback: false,
      force_profile_id: upload.format_profile_id,
    });
    parsed = detected.result;
  } catch (e: any) {
    await db.query(
      `UPDATE uploads SET status='failed', error_message=$1 WHERE id=$2`,
      [`Reparse failed: ${e.message}`, uploadId]
    );
    redirect(`/upload?err=${encodeURIComponent("Re-parse error: " + e.message)}`);
  }

  // Load categories for auto-cat
  const categories = await query<Category>(
    `SELECT * FROM categories ORDER BY priority ASC, name ASC`
  );

  // Cache categorization dari preview — kalau ada, pakai itu.
  // Kalau tidak ada (skip preview / cache kosong), fallback ke keyword categorize.
  const cache = upload.categorization_cache;
  let aiCatStats = { ai: 0, keyword: 0, cache_hit: 0 };

  // Insert dalam 1 transaction (DB-level)
  let inserted = 0;
  let duplicates = 0;
  let actualDebitSum = 0;
  let actualCreditSum = 0;

  try {
    await tx(async (client) => {
      for (const t of parsed.transactions) {
        const dupHash = computeDupHash(
          upload.account_id,
          t.tx_date,
          t.debit,
          t.credit,
          t.description_normalized
        );

        // Lookup category dari cache atau fallback keyword
        let catId: number;
        const cls = cache?.classifications?.[dupHash];
        if (cls) {
          catId = cls.category_id;
          aiCatStats.cache_hit++;
          if (cls.method === "ai") aiCatStats.ai++;
          else aiCatStats.keyword++;
        } else {
          catId = categorize(t.description_normalized, t.direction, categories);
          aiCatStats.keyword++;
        }

        const r = await client.query(
          `INSERT INTO transactions (
             account_id, branch_id, upload_id, category_id, currency,
             tx_date, tx_time, description, description_normalized, bank_branch_code,
             debit, credit, balance, direction, dup_hash
           ) VALUES (
             $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15
           )
           ON CONFLICT (dup_hash) DO UPDATE
             SET archived_at = NULL,
                 upload_id   = EXCLUDED.upload_id,
                 branch_id   = EXCLUDED.branch_id,
                 category_id = EXCLUDED.category_id
           WHERE transactions.archived_at IS NOT NULL   -- hidupkan lagi transaksi yang diarsipkan
           RETURNING id`,
          [
            upload.account_id, upload.branch_id, upload.id, catId, parsed.currency,
            t.tx_date, t.tx_time, t.description, t.description_normalized, t.bank_branch_code,
            t.debit, t.credit, t.balance, t.direction, dupHash,
          ]
        );

        if (r.rowCount && r.rowCount > 0) inserted++;
        else duplicates++;

        actualDebitSum += t.debit;
        actualCreditSum += t.credit;
      }

      // Balance check
      const open = parseFloat(upload.opening_balance ?? "0");
      const close = parseFloat(upload.closing_balance ?? "0");
      const computed = open + actualCreditSum - actualDebitSum;
      const balanceOk = upload.closing_balance !== null
        ? Math.abs(close - computed) <= 1
        : null;

      // Update uploads: status=success
      await client.query(
        `UPDATE uploads
            SET status='success',
                tx_inserted = $1,
                tx_duplicates = $2,
                balance_check_passed = $3,
                processed_at = NOW(),
                error_message = NULL
          WHERE id = $4`,
        [inserted, duplicates, balanceOk, upload.id]
      );

      // Saldo akun dihitung dari transaksi terbaru per tanggal (bukan urutan upload)
      await recalcAccountBalance(client, upload.account_id);
    });
  } catch (e: any) {
    await db.query(
      `UPDATE uploads SET status='failed', error_message=$1 WHERE id=$2`,
      [`Insert failed: ${e.message}`, uploadId]
    );
    redirect(`/upload?err=${encodeURIComponent("Gagal simpan: " + e.message)}`);
  }

  await logAudit(session, "upload_confirmed", {
    target_table: "uploads",
    target_id: uploadId,
    details: {
      inserted,
      duplicates,
      tx_count_file: parsed.transactions.length,
      categorization: aiCatStats,
      categorization_method: cache?.method ?? "keyword",
    },
  });

  revalidatePath("/upload");
  revalidatePath("/transaksi");
  revalidatePath("/dashboard");
  revalidatePath("/laporan");
  redirect(
    `/upload?msg=${encodeURIComponent(
      `${inserted} transaksi disimpan${duplicates > 0 ? `, ${duplicates} duplikat di-skip` : ""}` +
      (aiCatStats.ai > 0 ? ` · ${aiCatStats.ai} di-AI categorize` : "")
    )}`
  );
}

export async function cancelUploadAction(uploadId: number) {
  const session = await getActiveSession();
  if (!session) redirect("/login");

  const upload = await queryOne<{
    branch_id: number;
    status: string;
    storage_path: string | null;
    filename: string;
  }>(`SELECT branch_id, status, storage_path, filename FROM uploads WHERE id = $1`, [uploadId]);

  if (!upload) redirect("/upload");

  if (session.role === "branch" && upload.branch_id !== session.branchId) {
    redirect("/upload?err=Akses%20ditolak");
  }

  if (upload.status !== "pending") {
    redirect(`/upload?err=${encodeURIComponent("Upload sudah diproses, tidak bisa dibatalkan")}`);
  }

  // Delete file + row
  await deleteUploadFile(upload.storage_path);
  await db.query(`DELETE FROM uploads WHERE id = $1`, [uploadId]);

  await logAudit(session, "upload_cancelled", {
    target_table: "uploads",
    target_id: uploadId,
    details: { filename: upload.filename },
  });

  revalidatePath("/upload");
  redirect("/upload?msg=Upload%20dibatalkan");
}
