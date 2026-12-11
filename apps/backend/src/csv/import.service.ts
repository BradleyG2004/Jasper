/**
 * CSV imports. Strict: one transaction, nothing is written if a row fails. Tolerant: each row
 * in its own transaction, valid rows are kept. Imports send no mail.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { ImportResult, User } from '@eenv/shared';
import { createReservationSchema, PROD_ENV_CODE } from '@eenv/shared/reservations';
import { writeAudit } from '../audit.js';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../http/errors.js';
import { insertReservation } from '../reservations/service.js';
import type { CsvRow } from './parse.js';
import {
  issuesOf,
  occupationRowSchema,
  RESERVATION_FIELD_COLUMNS,
  reservationRowSchema,
} from './schemas.js';

/** A problem of one row, reported to the user; any other error aborts the import. */
class RowError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' ; '));
  }
}

class StrictRollback extends Error {}

/** `prepare` checks a row without the DB (throws RowError); `write` stores it. */
async function runImport<T>(
  pool: Pool,
  rows: CsvRow[],
  strict: boolean,
  prepare: (row: CsvRow) => T,
  write: (conn: PoolConnection, value: T) => Promise<void>,
): Promise<ImportResult> {
  const failedRows: ImportResult['failedRows'] = [];
  const record = (line: number, err: unknown): void => {
    if (err instanceof RowError) failedRows.push({ rowNumber: line, errors: err.errors });
    // Lookups inside write (unknown environment, application…) answer 400.
    else if (err instanceof HttpError && err.status === 400) {
      failedRows.push({ rowNumber: line, errors: [err.message] });
    } else throw err;
  };

  if (!strict) {
    let successCount = 0;
    for (const row of rows) {
      try {
        const value = prepare(row);
        await withTransaction(pool, (conn) => write(conn, value));
        successCount++;
      } catch (err) {
        record(row.line, err);
      }
    }
    return { successCount, failedRows };
  }

  try {
    await withTransaction(pool, async (conn) => {
      // Every row is still checked, so the report lists all the problems at once.
      for (const row of rows) {
        try {
          await write(conn, prepare(row));
        } catch (err) {
          record(row.line, err);
        }
      }
      if (failedRows.length > 0) throw new StrictRollback();
    });
  } catch (err) {
    if (!(err instanceof StrictRollback)) throw err;
  }
  return { successCount: failedRows.length > 0 ? 0 : rows.length, failedRows };
}

interface CodeRow extends RowDataPacket {
  id: string;
  code: string;
  requires_requester?: number;
  category?: 'utilisation' | 'intervention';
}

async function codeMap(pool: Pool, sql: string): Promise<Map<string, CodeRow>> {
  const [rows] = await pool.query<CodeRow[]>(sql);
  return new Map(rows.map((row) => [row.code, row]));
}

const isMidnight = (date: Date): boolean => date.getTime() % 86_400_000 === 0;

export async function importOccupations(
  pool: Pool,
  actor: User,
  rows: CsvRow[],
  strict: boolean,
): Promise<ImportResult> {
  // Reference tables are small: loaded once rather than looked up per row.
  const [envs, types, apps] = await Promise.all([
    codeMap(pool, 'SELECT id, code FROM eenv_environments WHERE is_active = 1'),
    codeMap(pool, 'SELECT id, code, requires_requester, category FROM eenv_occupation_types'),
    codeMap(pool, 'SELECT id, code FROM eenv_applications WHERE is_active = 1'),
  ]);

  const prepare = ({ values }: CsvRow) => {
    const parsed = occupationRowSchema.safeParse(values);
    if (!parsed.success) throw new RowError(issuesOf(parsed.error));
    const row = parsed.data;
    const env = envs.get(row.environment_code);
    const type = types.get(row.type_code);
    const app = row.application_code === undefined ? null : apps.get(row.application_code);
    const errors: string[] = [];
    if (!env) errors.push(`environment_code : ${row.environment_code} inconnu ou inactif`);
    if (!type) errors.push(`type_code : ${row.type_code} inconnu`);
    else if (type.requires_requester === 1 && row.requester_email === undefined) {
      errors.push(`requester_email : obligatoire pour le type ${row.type_code}`);
    }
    if (row.environment_code === PROD_ENV_CODE && type?.category === 'utilisation') {
      errors.push('environment_code : la production n’est pas réservable');
    }
    if (app === undefined) {
      errors.push(`application_code : ${row.application_code ?? ''} inconnue ou inactive`);
    }
    if (!env || !type || app === undefined || errors.length > 0) throw new RowError(errors);
    return { row, envId: env.id, typeId: type.id, appId: app?.id ?? null };
  };

  // shortcut: no overlap check (the legacy Excel holds overlaps); add one if imports go live.
  const write = async (conn: PoolConnection, p: ReturnType<typeof prepare>): Promise<void> => {
    const id = randomUUID();
    const { row } = p;
    await conn.execute(
      `INSERT INTO eenv_occupations
         (id, environment_id, application_id, type_id, start_at, end_at, all_day, title,
          description, author_upn, requester_upn, status, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'csv')`,
      [
        id,
        p.envId,
        p.appId,
        p.typeId,
        row.start,
        row.end,
        isMidnight(row.start) && isMidnight(row.end) ? 1 : 0,
        row.title,
        row.description ?? null,
        row.author_email,
        row.requester_email ?? null,
        row.status,
      ],
    );
    await writeAudit(conn, {
      entityType: 'occupation',
      entityId: id,
      action: 'create',
      actor: actor.email,
      after: { source: 'csv', envCode: row.environment_code, typeCode: row.type_code },
    });
  };

  return runImport(pool, rows, strict, prepare, write);
}

interface UserRow extends RowDataPacket {
  id: string;
  email: string;
}

/** Imported requests are pending, owned by an existing account (`demandeur_email`). */
export async function importReservations(
  pool: Pool,
  actor: User,
  rows: CsvRow[],
  strict: boolean,
): Promise<ImportResult> {
  const [users] = await pool.query<UserRow[]>('SELECT id, LOWER(email) AS email FROM eenv_users');
  const userIds = new Map(users.map((user) => [user.email, user.id]));

  const prepare = ({ values }: CsvRow) => {
    const parsed = reservationRowSchema.safeParse(values);
    if (!parsed.success) throw new RowError(issuesOf(parsed.error));
    const input = createReservationSchema.safeParse(parsed.data.input);
    const errors = input.success ? [] : issuesOf(input.error, RESERVATION_FIELD_COLUMNS);
    const demandeurId = userIds.get(parsed.data.demandeurEmail);
    if (demandeurId === undefined) {
      errors.push(`demandeur_email : aucun compte ${parsed.data.demandeurEmail}`);
    }
    if (!input.success || demandeurId === undefined) throw new RowError(errors);
    return { demandeurId, input: input.data, envCode: parsed.data.input.envCode };
  };

  return runImport(pool, rows, strict, prepare, async (conn, p) => {
    await insertReservation(conn, { ...p, auditActor: actor.email });
  });
}
