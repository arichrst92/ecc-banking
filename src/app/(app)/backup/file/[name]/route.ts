import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { getActiveSession } from "@/lib/session";
import { backupDir, isSafeBackupName } from "@/lib/backup";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Unduh file backup dari halaman Pengaturan → Backup Data (khusus Global Admin). */
export async function GET(request: Request, { params }: { params: { name: string } }) {
  const session = await getActiveSession();
  if (!session) return Response.redirect(new URL("/login", request.url));
  if (session.role !== "global") return new Response("Akses ditolak", { status: 403 });
  if (!isSafeBackupName(params.name)) return new Response("Nama file tidak valid", { status: 400 });
  const full = join(backupDir(), params.name);
  const st = await stat(full).catch(() => null);
  if (!st) return new Response("File tidak ditemukan", { status: 404 });
  return new Response(Readable.toWeb(createReadStream(full)) as ReadableStream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(st.size),
      "Content-Disposition": `attachment; filename="${params.name}"`,
      "Cache-Control": "no-store",
    },
  });
}
