// Hitung ulang saldo akun dari transaksi TERBARU (berdasarkan tanggal), bukan dari
// file yang terakhir di-upload — supaya upload mutasi yang tidak berurutan
// (mis. Januari di-upload setelah Februari) tidak memundurkan saldo akun.

import type { PoolClient } from "pg";

export async function recalcAccountBalance(client: PoolClient, accountId: number) {
  await client.query(
    `UPDATE accounts a
        SET current_balance = COALESCE(
              (SELECT t.balance FROM transactions t
                WHERE t.account_id = a.id
                  AND t.archived_at IS NULL
                  AND t.balance IS NOT NULL
                ORDER BY t.tx_date DESC, t.tx_time DESC NULLS LAST, t.id DESC
                LIMIT 1),
              CASE WHEN EXISTS (SELECT 1 FROM transactions t
                                 WHERE t.account_id = a.id AND t.archived_at IS NULL)
                   THEN a.current_balance ELSE 0 END
            ),
            last_synced_at = (
              SELECT MAX(u.processed_at) FROM uploads u
               WHERE u.account_id = a.id AND u.status = 'success' AND u.archived_at IS NULL
            )
      WHERE a.id = $1`,
    [accountId]
  );
}
