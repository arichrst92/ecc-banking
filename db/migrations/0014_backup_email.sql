-- Migration 0014: Kirim backup database lewat email (pola sama dengan
-- ecc-core-platform → Compliance → Kirim Backup Bulanan).
-- Satu baris konfigurasi (id = 'global').

CREATE TABLE IF NOT EXISTS backup_email_config (
  id               TEXT        PRIMARY KEY DEFAULT 'global',
  is_enabled       BOOLEAN     NOT NULL DEFAULT false,
  recipients       TEXT[]      NOT NULL DEFAULT '{}',
  -- daily | weekly | monthly
  frequency        TEXT        NOT NULL DEFAULT 'weekly'
                     CHECK (frequency IN ('daily','weekly','monthly')),
  day_of_week      SMALLINT    NOT NULL DEFAULT 1 CHECK (day_of_week BETWEEN 0 AND 6),   -- 0=Minggu
  day_of_month     SMALLINT    NOT NULL DEFAULT 1 CHECK (day_of_month BETWEEN 1 AND 28),
  hour             SMALLINT    NOT NULL DEFAULT 2 CHECK (hour BETWEEN 0 AND 23),          -- jam WIB
  link_valid_days  SMALLINT    NOT NULL DEFAULT 7 CHECK (link_valid_days BETWEEN 1 AND 30),
  last_sent_at     TIMESTAMPTZ,
  last_status      TEXT,                 -- SUCCESS | FAILED | RUNNING
  last_error       TEXT,
  last_file        TEXT,
  last_period      TEXT,                 -- periode jadwal terakhir yang sukses (mis. 2026-11-30 / 2026-W48 / 2026-11)
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO backup_email_config (id) VALUES ('global') ON CONFLICT (id) DO NOTHING;
