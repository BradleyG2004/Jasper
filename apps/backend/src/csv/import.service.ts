/**
 * CSV imports, reviewed like every import (review.ts): unreadable lines are reported, the
 * others become new, already there, or conflicts the user settles. Imports send no mail.
 */
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { ImportFailedRow, User } from '@eenv/shared';
import { createReservationSchema, mepWarning, PROD_ENV_CODE } from '@eenv/shared/reservations';
import { listRequestOptions } from '../modules/requestOptions/requestOptions.js';
import { insertReservation } from '../reservations/service.js';
import { dayPeriod } from '../reservations/suggest.js';
import { loadRefs, type OccupationCandidate, planOccupations } from './occupationPlan.js';
import type { CsvRow } from './parse.js';
import { ADD, flag, frDay, type ImportPlan, type PlannedItem, skipChoice } from './review.js';
import {
  issuesOf,
  occupationRowSchema,
  RESERVATION_FIELD_COLUMNS,
  reservationRowSchema,
} from './schemas.js';

interface CodeRow extends RowDataPacket {
  id: string;
  code: string;
}

export async function planCsvOccupations(
  pool: Pool,
  actor: User,
  rows: CsvRow[],
): Promise<ImportPlan> {
  const refs = await loadRefs(pool);
  const [apps] = await pool.query<CodeRow[]>(
    'SELECT id, code FROM eenv_applications WHERE is_active = 1',
  );
  const appIds = new Map(apps.map((a) => [a.code, a.id]));
  const failedRows: ImportFailedRow[] = [];
  const candidates: OccupationCandidate[] = [];
  for (const { line, values } of rows) {
    const parsed = occupationRowSchema.safeParse(values);
    if (!parsed.success) {
      failedRows.push({ rowNumber: line, errors: issuesOf(parsed.error) });
      continue;
    }
    const row = parsed.data;
    const env = refs.envs.get(row.environment_code);
    const type = refs.types.get(row.type_code);
    const appId = row.application_code === undefined ? null : appIds.get(row.application_code);
    const errors: string[] = [];
    if (!env?.isActive) {
      errors.push(`environment_code : ${row.environment_code} inconnu ou inactif`);
    }
    if (!type) errors.push(`type_code : ${row.type_code} inconnu`);
    else if (type.requiresRequester && row.requester_email === undefined) {
      errors.push(`requester_email : obligatoire pour le type ${row.type_code}`);
    }
    if (row.environment_code === PROD_ENV_CODE && type?.category === 'utilisation') {
      errors.push('environment_code : la production n’est pas réservable');
    }
    if (appId === undefined) {
      errors.push(`application_code : ${row.application_code ?? ''} inconnue ou inactive`);
    }
    if (!env?.isActive || !type || appId === undefined || errors.length > 0) {
      failedRows.push({ rowNumber: line, errors });
      continue;
    }
    candidates.push({
      rowNumber: line,
      env,
      type,
      title: row.title,
      start: row.start,
      end: row.end,
      description: row.description ?? null,
      requesterUpn: row.requester_email ?? null,
      requesterLabel: null,
      authorUpn: row.author_email,
      appId,
      status: row.status,
    });
  }
  return planOccupations(pool, actor, candidates, [], failedRows);
}

interface UserRow extends RowDataPacket {
  id: string;
  email: string;
}

interface OpenRequestRow extends RowDataPacket {
  demandeur_id: string;
  env_code: string | null;
  start_at: Date;
  end_at: Date;
}

/**
 * Imported requests are pending, owned by an existing account (`demandeur_email`). Conflicts:
 * the same request already open (pending or approved) or twice in the file, a MEP before the
 * test starts.
 */
export async function planCsvReservations(
  pool: Pool,
  actor: User,
  rows: CsvRow[],
): Promise<ImportPlan> {
  const [[users], [open], options, refs] = await Promise.all([
    pool.query<UserRow[]>('SELECT id, LOWER(email) AS email FROM eenv_users'),
    pool.query<OpenRequestRow[]>(
      `SELECT r.demandeur_id, e.code AS env_code, r.start_at, r.end_at
         FROM eenv_reservation_requests r
         LEFT JOIN eenv_environments e ON e.id = r.environment_id
        WHERE r.status IN ('pending', 'approved')`,
    ),
    listRequestOptions(pool),
    loadRefs(pool),
  ]);
  const userIds = new Map(users.map((user) => [user.email, user.id]));
  const keyOf = (demandeurId: string, envCode: string | null, start: Date, end: Date) =>
    `${demandeurId}|${envCode ?? ''}|${start.toISOString()}|${end.toISOString()}`;
  const existing = new Set(
    open.map((r) => keyOf(r.demandeur_id, r.env_code, r.start_at, r.end_at)),
  );
  const activeOption = (kind: string, label: string) =>
    options.some((o) => o.kind === kind && o.label === label && o.isActive);

  const failedRows: ImportFailedRow[] = [];
  const items: PlannedItem[] = [];
  const seen = new Map<string, number>();
  for (const { line, values } of rows) {
    const parsed = reservationRowSchema.safeParse(values);
    if (!parsed.success) {
      failedRows.push({ rowNumber: line, errors: issuesOf(parsed.error) });
      continue;
    }
    const input = createReservationSchema.safeParse(parsed.data.input);
    const errors = input.success ? [] : issuesOf(input.error, RESERVATION_FIELD_COLUMNS);
    const { demandeurEmail } = parsed.data;
    const { envCode, teamName, testType, startDate, endDate, mepDate } = parsed.data.input;
    const demandeurId = userIds.get(demandeurEmail);
    if (demandeurId === undefined) errors.push(`demandeur_email : aucun compte ${demandeurEmail}`);
    if (envCode === PROD_ENV_CODE) {
      errors.push('environment_code : la production n’est pas réservable');
    } else if (!refs.envs.get(envCode)?.isActive) {
      errors.push(`environment_code : ${envCode} inconnu ou inactif`);
    }
    if (!activeOption('team', teamName))
      errors.push(`team_name : ${teamName} inconnue ou inactive`);
    if (!activeOption('test_type', testType)) {
      errors.push(`test_type : ${testType} inconnu ou inactif`);
    }
    if (!input.success || demandeurId === undefined || errors.length > 0) {
      failedRows.push({ rowNumber: line, errors });
      continue;
    }
    const period = dayPeriod(startDate, endDate);
    const key = keyOf(demandeurId, envCode, period.start, period.end);
    const item: PlannedItem = {
      key: String(line),
      rowNumber: line,
      label: `${demandeurEmail} · ${envCode} · du ${frDay(startDate)} au ${frDay(endDate)}`,
      status: 'new',
      issues: [],
      choices: [],
      writes: {
        [ADD]: async (conn) => {
          await insertReservation(conn, {
            demandeurId,
            auditActor: actor.email,
            input: input.data,
            envCode,
          });
          return 'added';
        },
      },
    };
    items.push(item);
    const twin = seen.get(key);
    if (twin !== undefined) {
      item.status = 'conflict';
      item.issues.push(`En double dans le fichier (ligne ${String(twin)})`);
      item.choices = [
        skipChoice('Ignorer le doublon'),
        { value: ADD, label: 'Importer quand même' },
      ];
      continue;
    }
    seen.set(key, line);
    if (existing.has(key)) {
      flag(
        item,
        'Déjà demandée : même demandeur, environnement et dates (en attente ou approuvée)',
      );
    }
    const mep = mepDate === undefined ? undefined : mepWarning(startDate, mepDate);
    if (mep) flag(item, mep);
  }
  return { items, failedRows };
}
