import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { withTransaction } from '../db/transaction.js';

export interface TestAccount {
  id: string;
  email: string;
  displayName: string;
  note: string | null;
  reservations: number;
}

export interface PurgeResult {
  accounts: TestAccount[];
  /** Rows deleted per table; empty on a dry run. */
  deleted: Record<string, number>;
}

/** Every is_test_account user, with the number of reservation requests they made. */
export async function listTestAccounts(db: Pool | PoolConnection): Promise<TestAccount[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT u.id, u.email, u.display_name, u.test_account_note,
            (SELECT COUNT(*) FROM eenv_reservation_requests r WHERE r.demandeur_id = u.id) AS n
     FROM eenv_users u WHERE u.is_test_account = 1 ORDER BY u.email`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    email: String(row.email),
    displayName: String(row.display_name),
    note: row.test_account_note === null ? null : String(row.test_account_note),
    reservations: Number(row.n),
  }));
}

/**
 * Deletes the test accounts and what they own, in one transaction: occupations born from
 * their reservation requests, the requests (their apps cascade), promotion requests, then
 * the users (sessions and tokens cascade). Decisions they took are kept, without decider.
 * The audit log keeps its history. `execute: false` only lists.
 */
export async function purgeTestAccounts(pool: Pool, execute: boolean): Promise<PurgeResult> {
  return withTransaction(pool, async (conn) => {
    const accounts = await listTestAccounts(conn);
    const ids = accounts.map((account) => account.id);
    const deleted: Record<string, number> = {};
    if (!execute || ids.length === 0) return { accounts, deleted };
    const run = async (label: string, sql: string) => {
      const [result] = await conn.query<ResultSetHeader>(sql, [ids]);
      deleted[label] = result.affectedRows;
    };
    await run(
      'eenv_occupations',
      `DELETE FROM eenv_occupations WHERE reservation_request_id IN
         (SELECT id FROM eenv_reservation_requests WHERE demandeur_id IN (?))`,
    );
    await conn.query(
      'UPDATE eenv_reservation_requests SET decided_by = NULL WHERE decided_by IN (?)',
      [ids],
    );
    await conn.query(
      'UPDATE eenv_role_promotion_requests SET decided_by = NULL WHERE decided_by IN (?)',
      [ids],
    );
    await run(
      'eenv_reservation_requests',
      'DELETE FROM eenv_reservation_requests WHERE demandeur_id IN (?)',
    );
    await run(
      'eenv_role_promotion_requests',
      'DELETE FROM eenv_role_promotion_requests WHERE user_id IN (?)',
    );
    await run('eenv_users', 'DELETE FROM eenv_users WHERE id IN (?)');
    return { accounts, deleted };
  });
}
