/** Vacations per environment: everyone reads, valideurs record and remove them. */
import { randomUUID } from 'node:crypto';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { z } from 'zod';
import type { EnvVacation, User } from '@eenv/shared';
import type { vacationInputSchema } from '@eenv/shared/reservations';
import { writeAudit } from '../../audit.js';
import { withTransaction } from '../../db/transaction.js';
import { requireEnvironment } from '../../environments/service.js';
import { HttpError } from '../../http/errors.js';

export type NewVacation = z.output<typeof vacationInputSchema>;

interface VacationRow extends RowDataPacket {
  id: string;
  env_code: string;
  start_date: string;
  end_date: string;
  reason: string;
  created_by: string | null;
}

const SELECT_VACATIONS = `
  SELECT v.id, e.code AS env_code, DATE_FORMAT(v.start_on, '%Y-%m-%d') AS start_date,
         DATE_FORMAT(v.end_on, '%Y-%m-%d') AS end_date, v.reason, u.display_name AS created_by
    FROM eenv_env_vacations v
    JOIN eenv_environments e ON e.id = v.environment_id
    LEFT JOIN eenv_users u ON u.id = v.created_by`;

function toVacation(row: VacationRow): EnvVacation {
  return {
    id: row.id,
    envCode: row.env_code,
    startDate: row.start_date,
    endDate: row.end_date,
    reason: row.reason,
    createdBy: row.created_by,
  };
}

/** Vacations of every environment (or one) touching [from, to], both `YYYY-MM-DD` inclusive. */
export async function listVacations(
  pool: Pool,
  { from, to, envCode }: { from?: string; to?: string; envCode?: string },
): Promise<EnvVacation[]> {
  const conditions: string[] = [];
  const params: string[] = [];
  if (envCode !== undefined) {
    conditions.push('e.code = ?');
    params.push(envCode);
  }
  if (to !== undefined) {
    conditions.push('v.start_on <= ?');
    params.push(to);
  }
  if (from !== undefined) {
    conditions.push('v.end_on >= ?');
    params.push(from);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const [rows] = await pool.query<VacationRow[]>(
    `${SELECT_VACATIONS} ${where} ORDER BY v.start_on, e.sort_order`,
    params,
  );
  return rows.map(toVacation);
}

export async function addVacation(
  pool: Pool,
  actor: User,
  envCode: string,
  input: NewVacation,
): Promise<EnvVacation> {
  const id = randomUUID();
  await withTransaction(pool, async (conn) => {
    const environment = await requireEnvironment(conn, envCode);
    await conn.execute(
      `INSERT INTO eenv_env_vacations (id, environment_id, start_on, end_on, reason, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, environment.id, input.startDate, input.endDate, input.reason, actor.id],
    );
    await writeAudit(conn, {
      entityType: 'env_vacation',
      entityId: id,
      action: 'create',
      actor: actor.email,
      after: { envCode: environment.code, ...input },
    });
  });
  const [rows] = await pool.query<VacationRow[]>(`${SELECT_VACATIONS} WHERE v.id = ?`, [id]);
  const created = rows[0];
  if (!created) throw new Error(`vacation ${id} vanished after insert`);
  return toVacation(created);
}

export async function deleteVacation(pool: Pool, actor: User, id: string): Promise<void> {
  await withTransaction(pool, async (conn) => {
    const [rows] = await conn.query<VacationRow[]>(
      `${SELECT_VACATIONS} WHERE v.id = ? FOR UPDATE`,
      [id],
    );
    const before = rows[0];
    if (!before) throw new HttpError(404, 'NOT_FOUND', 'Vacation introuvable.');
    await conn.execute('DELETE FROM eenv_env_vacations WHERE id = ?', [id]);
    await writeAudit(conn, {
      entityType: 'env_vacation',
      entityId: id,
      action: 'delete',
      actor: actor.email,
      before: toVacation(before),
    });
  });
}
