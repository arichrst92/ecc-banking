-- Migration 0013: perbaikan hasil audit
--  1. auth_codes.rotated_at → sesi yang dibuat sebelum kode di-reset otomatis dicabut.
--     Default 'epoch' supaya sesi yang sedang aktif saat migrasi TIDAK ikut ter-logout.
--  2. uploads.archived_at → "Hapus upload" menjadi arsip (soft-delete) yang bisa dipulihkan.
--     Transaksinya ditandai transactions.archived_at (kolom sudah ada sejak 0002).

ALTER TABLE auth_codes ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ NOT NULL DEFAULT 'epoch';

ALTER TABLE uploads ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_uploads_archived ON uploads(archived_at);
