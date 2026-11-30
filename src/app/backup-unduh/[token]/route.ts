import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { backupDir, verifyDownloadToken } from "@/lib/backup";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /backup-unduh/:token — unduh file backup terenkripsi dari link email
 * (link bertanda tangan, masa berlaku diatur di Pengaturan → Backup Data).
 * Tidak butuh login: penerima email belum tentu punya kode akses. File-nya
 * tetap terenkripsi AES-256 — tanpa DATA_ENCRYPTION_KEY tidak bisa dibuka.
 */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const file = verifyDownloadToken(params.token);
  if (!file) return new Response("Link unduh backup sudah kedaluwarsa atau tidak valid.", { status: 403 });
  const full = join(backupDir(), file);
  const st = await stat(full).catch(() => null);
  if (!st) return new Response("File backup sudah tidak ada di server.", { status: 404 });
  return new Response(Readable.toWeb(createReadStream(full)) as ReadableStream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(st.size),
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
