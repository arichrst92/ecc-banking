"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, queryOne, tx } from "@/lib/db";
import { getActiveSession } from "@/lib/session";
import { logAudit } from "@/lib/audit";
import { recalcAccountBalance } from "@/lib/account-balance";
import { detectAndParse } from "@/parsers/registry";
import { saveUploadFile, deleteUploadFile, toParsableText } from "@/lib/upload-storage";

export async function uploadFileAction(formData: FormData) {
  const session = await getActiveSession();
  if (!session) redirect("/login");

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) {
    redirect("/upload?err=Pilih%20file%20mutasi%20dulu");
  }

  if (file.size > 10 * 1024 * 1024) {
    redirect(`/upload?err=${encodeURIComponent("File terlalu besar (max 10MB)")}`);
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // CSV dipakai apa adanya; PDF diekstrak text layer-nya jadi CSV dulu.
  let content: string;
  try {
    content = await toParsableText(buffer, file.name);
  } catch (e: any) {
    redirect(`/upload?err=${encodeURIComponent(e?.message ?? "Gagal membaca isi file")}`);
  }

  // 1) Parse — flow: hardcoded → format_profiles → LLM bootstrap (kalau ada API key)
  let detected;
  try {
    detected = await detectAndParse(content, file.name, {
      actor_role: session.role,
      allow_llm_fallback: !!process.env.ANTHROPIC_API_KEY,
    });
  } catch (e: any) {
    redirect(`/upload?err=${encodeURIComponent(e.message ?? "Parser error")}`);
  }
  const parsed = detected.result;

  // 2) Match account by account_number — normalize both sides (strip non-digits)
  // supaya kalau CSV ada dash/spasi tapi DB simpan digit-only masih ke-match.
  const normalizedParsedAccount = (parsed.account_number ?? "").replace(/\D+/g, "");

  const account = await queryOne<{
    id: number;
    branch_id: number;
    bank: string;
    account_number: string;
    account_holder: string;
    purpose: string;
    currency: string | null;
    branch_name: string;
  }>(
    `SELECT a.id, a.branch_id, a.bank, a.account_number, a.account_holder, a.purpose, a.currency,
            b.name AS branch_name
       FROM accounts a
       JOIN branches b ON b.id = a.branch_id
      WHERE a.account_number = $1
         OR REGEXP_REPLACE(a.account_number, '\\D', '', 'g') = $1
      LIMIT 1`,
    [normalizedParsedAccount]
  );

  if (!account) {
    // Kumpulkan sample account numbers untuk hint debug — batasi 5 supaya URL nggak overflow
    const sampleAccounts = await db.query<{ bank: string; account_number: string; branch_name: string }>(
      `SELECT a.bank, a.account_number, b.name AS branch_name
         FROM accounts a
         JOIN branches b ON b.id = a.branch_id
        ORDER BY a.id
        LIMIT 5`
    );
    const hint = sampleAccounts.rows.length > 0
      ? ` Contoh terdaftar: ${sampleAccounts.rows.map((r) => `${r.bank} ${r.account_number}`).join(", ")}`
      : " (Belum ada rekening di DB — tambahkan dulu via Kelola Cabang.)";
    redirect(
      `/upload?err=${encodeURIComponent(
        `Rekening "${parsed.account_number}" tidak terdaftar. ${hint}`
      )}`
    );
  }

  // 3) RBAC: branch role hanya boleh upload akun cabangnya
  if (session.role === "branch" && account.branch_id !== session.branchId) {
    redirect(
      `/upload?err=${encodeURIComponent(
        `Rekening ${parsed.account_number} milik cabang lain (${account.branch_name}). Akses ditolak.`
      )}`
    );
  }

  // 4) Currency check — sekarang strict (account.currency selalu set, manual input)
  if (account.currency !== parsed.currency) {
    redirect(
      `/upload?err=${encodeURIComponent(
        `Currency mismatch: file ${parsed.currency}, akun ${account.currency}. Cek akun di Kelola Rekening atau pilih file yang benar.`
      )}`
    );
  }

  // 5) Insert uploads row (status=pending) — preview belum confirmed
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO uploads (
       account_id, branch_id, filename, mime_type, file_size_bytes,
       parser_name, format_profile_id, date_from, date_to, currency,
       opening_balance, closing_balance,
       total_debit_period, total_credit_period,
       total_debit_count, total_credit_count,
       tx_count, status, uploaded_by_role, uploaded_by_branch_id
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'pending',$18,$19
     ) RETURNING id`,
    [
      account.id, account.branch_id, file.name, file.type || "text/csv", file.size,
      parsed.parser_name, detected.profile_id ?? null,
      parsed.date_from, parsed.date_to, parsed.currency,
      parsed.opening_balance, parsed.closing_balance,
      parsed.total_debit_period, parsed.total_credit_period,
      parsed.total_debit_count, parsed.total_credit_count,
      parsed.transactions.length,
      session.role,
      session.role === "branch" ? session.branchId : null,
    ]
  );
  const uploadId = rows[0].id;

  // 6) Save file ke disk
  let storagePath: string;
  try {
    storagePath = await saveUploadFile(uploadId, file.name, buffer);
    await db.query(`UPDATE uploads SET storage_path = $1 WHERE id = $2`, [storagePath, uploadId]);
  } catch (e: any) {
    await db.query(
      `UPDATE uploads SET status='failed', error_message=$1 WHERE id=$2`,
      [`File save failed: ${e.message}`, uploadId]
    );
    redirect(`/upload?err=${encodeURIComponent("Gagal simpan file: " + e.message)}`);
  }

  await logAudit(session, "upload_detected", {
    target_table: "uploads",
    target_id: uploadId,
    details: {
      filename: file.name,
      parser: parsed.parser_name,
      parser_source: detected.source,
      profile_id: detected.profile_id ?? null,
      profile_name: detected.profile_name ?? null,
      llm_cost_usd: detected.llm_cost_usd ?? null,
      tx_count: parsed.transactions.length,
      account_id: account.id,
    },
  });

  // Kalau LLM yang baru bootstrap profile, attach info di query string supaya preview tampilkan banner
  const llmFlag = detected.source === "llm" ? `&llm=1&profile=${encodeURIComponent(detected.profile_name ?? "")}` : "";
  redirect(`/upload/${uploadId}?${llmFlag.slice(1)}`);
}

/**
 * "Hapus" upload.
 *  - Upload sukses → DIARSIPKAN (soft-delete): transaksinya ditandai archived_at,
 *    file mentah tetap disimpan, dan bisa dipulihkan lewat restoreUploadAction.
 *  - Upload pending/failed (belum ada transaksi) → dihapus permanen.
 *  - Upload 'processing' hanya boleh dihapus kalau macet > 10 menit
 *    (proses confirm berjalan dalam 1 transaksi DB, jadi kalau macet tidak ada
 *    transaksi yang setengah tersimpan).
 */
export async function deleteUploadAction(uploadId: number) {
  const session = await getActiveSession();
  if (!session) redirect("/login");

  const upload = await queryOne<{
    id: number;
    account_id: number;
    branch_id: number;
    filename: string;
    status: "pending" | "processing" | "success" | "failed";
    storage_path: string | null;
    archived_at: string | null;
    stuck: boolean;
  }>(
    `SELECT id, account_id, branch_id, filename, status, storage_path, archived_at,
            (uploaded_at < NOW() - INTERVAL '10 minutes') AS stuck
       FROM uploads WHERE id = $1`,
    [uploadId]
  );

  if (!upload) redirect("/upload?err=Upload%20tidak%20ditemukan");
  if (session.role === "branch" && upload.branch_id !== session.branchId) {
    redirect("/upload?err=Akses%20ditolak");
  }
  if (upload.archived_at) redirect("/upload?err=Upload%20sudah%20diarsipkan");
  if (upload.status === "processing" && !upload.stuck) {
    redirect(`/upload?err=${encodeURIComponent("Upload sedang diproses. Tunggu sampai selesai sebelum dihapus.")}`);
  }

  let txCount = 0;
  try {
    await tx(async (client) => {
      if (upload.status === "success") {
        const r = await client.query(
          `UPDATE transactions SET archived_at = NOW()
            WHERE upload_id = $1 AND archived_at IS NULL`,
          [uploadId]
        );
        txCount = r.rowCount ?? 0;
        await client.query(`UPDATE uploads SET archived_at = NOW() WHERE id = $1`, [uploadId]);
      } else {
        // pending / failed / processing-macet: belum ada transaksi tersimpan
        await client.query(`DELETE FROM transactions WHERE upload_id = $1`, [uploadId]);
        await client.query(`DELETE FROM uploads WHERE id = $1`, [uploadId]);
      }
      await recalcAccountBalance(client, upload.account_id);
    });
  } catch (e: any) {
    redirect(`/upload?err=${encodeURIComponent("Gagal hapus: " + e.message)}`);
  }

  if (upload.status !== "success") await deleteUploadFile(upload.storage_path);

  await logAudit(session, upload.status === "success" ? "archive_upload" : "delete_upload", {
    target_table: "uploads",
    target_id: uploadId,
    details: {
      filename: upload.filename,
      status_at_delete: upload.status,
      tx_archived: txCount,
      account_id: upload.account_id,
    },
  });

  revalidatePath("/upload");
  revalidatePath("/transaksi");
  revalidatePath("/dashboard");
  revalidatePath("/laporan");
  revalidatePath("/fiskal");

  redirect(
    `/upload?msg=${encodeURIComponent(
      upload.status === "success"
        ? `Upload "${upload.filename}" diarsipkan (${txCount} transaksi disembunyikan). Bisa dipulihkan dari daftar Arsip.`
        : `Upload "${upload.filename}" dihapus`
    )}`
  );
}

/** Pulihkan upload yang diarsipkan beserta transaksinya. */
export async function restoreUploadAction(uploadId: number) {
  const session = await getActiveSession();
  if (!session) redirect("/login");

  const upload = await queryOne<{ id: number; account_id: number; branch_id: number; filename: string; archived_at: string | null }>(
    `SELECT id, account_id, branch_id, filename, archived_at FROM uploads WHERE id = $1`,
    [uploadId]
  );
  if (!upload) redirect("/upload?err=Upload%20tidak%20ditemukan");
  if (session.role === "branch" && upload.branch_id !== session.branchId) {
    redirect("/upload?err=Akses%20ditolak");
  }
  if (!upload.archived_at) redirect("/upload?err=Upload%20tidak%20dalam%20arsip");

  let txCount = 0;
  await tx(async (client) => {
    const r = await client.query(
      `UPDATE transactions SET archived_at = NULL WHERE upload_id = $1 AND archived_at IS NOT NULL`,
      [uploadId]
    );
    txCount = r.rowCount ?? 0;
    await client.query(`UPDATE uploads SET archived_at = NULL WHERE id = $1`, [uploadId]);
    await recalcAccountBalance(client, upload.account_id);
  });

  await logAudit(session, "restore_upload", {
    target_table: "uploads",
    target_id: uploadId,
    details: { filename: upload.filename, tx_restored: txCount, account_id: upload.account_id },
  });

  revalidatePath("/upload");
  revalidatePath("/transaksi");
  revalidatePath("/dashboard");
  revalidatePath("/laporan");
  revalidatePath("/fiskal");
  redirect(`/upload?msg=${encodeURIComponent(`Upload "${upload.filename}" dipulihkan (${txCount} transaksi)`)}`);
}
