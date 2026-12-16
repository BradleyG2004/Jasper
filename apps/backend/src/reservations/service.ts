/**
 * Reservation request lifecycle: pending → approved | rejected | cancelled, decisions final.
 * Each transition locks the request and asserts it is still pending.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { z } from 'zod';
import type {
  CreateReservationResponse,
  ReservationRequest,
  ReservationStatus,
  User,
} from '@eenv/shared';
import {
  PROD_ENV_CODE,
  type approveReservationSchema,
  type createReservationSchema,
} from '@eenv/shared/reservations';
import { writeAudit } from '../audit.js';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../http/errors.js';
import { listOccupations } from '../modules/occupations/occupations.repository.js';
import { conflictDetails } from '../modules/occupations/occupations.service.js';
import { requireActiveOption } from '../modules/requestOptions/requestOptions.js';
import { dayPeriod, suggestEnvironments } from './suggest.js';

export type NewReservation = z.output<typeof createReservationSchema>;
export type Approval = z.output<typeof approveReservationSchema>;

/** Occupation type of the occupation created at approval: a request is always an utilisation. */
export const APPROVED_OCCUPATION_TYPE = 'utilisation';

interface RequestRow extends RowDataPacket {
  id: string;
  demandeur_id: string;
  demandeur_email: string;
  demandeur_name: string;
  project_name: string;
  team_name: string;
  test_type: string | null;
  needs_performance: number;
  env_id: string;
  env_code: string;
  env_label: string;
  start_at: Date;
  end_at: Date;
  mep_date: string | null;
  apps_versions_free_text: string | null;
  note: string | null;
  status: ReservationStatus;
  decider_id: string | null;
  decider_email: string | null;
  decider_name: string | null;
  decided_at: Date | null;
  decision_reason: string | null;
  occupation_id: string | null;
  created_at: Date;
}

interface AppRow extends RowDataPacket {
  reservation_id: string;
  app_id: string;
  app_code: string;
  app_label: string;
  version_id: string | null;
  version_label: string | null;
}

const SELECT_REQUESTS = `
  SELECT r.id, r.demandeur_id, d.email AS demandeur_email, d.display_name AS demandeur_name,
         r.project_name, r.team_name, r.test_type, r.needs_performance, e.id AS env_id, e.code AS env_code, e.label AS env_label,
         r.start_at, r.end_at, DATE_FORMAT(r.mep_date, '%Y-%m-%d') AS mep_date,
         r.apps_versions_free_text, r.note, r.status, r.decided_by AS decider_id,
         k.email AS decider_email, k.display_name AS decider_name, r.decided_at,
         r.decision_reason, o.id AS occupation_id, r.created_at
    FROM eenv_reservation_requests r
    JOIN eenv_users d ON d.id = r.demandeur_id
    JOIN eenv_environments e ON e.id = r.environment_id
    LEFT JOIN eenv_users k ON k.id = r.decided_by
    LEFT JOIN eenv_occupations o ON o.reservation_request_id = r.id`;

function toDto(row: RequestRow, apps: AppRow[]): ReservationRequest {
  return {
    id: row.id,
    demandeur: {
      id: row.demandeur_id,
      email: row.demandeur_email,
      displayName: row.demandeur_name,
    },
    projectName: row.project_name,
    teamName: row.team_name,
    testType: row.test_type,
    needsPerformance: row.needs_performance === 1,
    environment: { id: row.env_id, code: row.env_code, label: row.env_label },
    startAt: row.start_at.toISOString(),
    endAt: row.end_at.toISOString(),
    mepDate: row.mep_date,
    appsVersionsFreeText: row.apps_versions_free_text,
    apps: apps.map((app) => ({
      application: { id: app.app_id, code: app.app_code, label: app.app_label },
      version:
        app.version_id === null || app.version_label === null
          ? null
          : { id: app.version_id, versionLabel: app.version_label },
    })),
    note: row.note,
    status: row.status,
    decidedBy:
      row.decider_id === null || row.decider_email === null || row.decider_name === null
        ? null
        : { id: row.decider_id, email: row.decider_email, displayName: row.decider_name },
    decidedAt: row.decided_at?.toISOString() ?? null,
    decisionReason: row.decision_reason,
    occupationId: row.occupation_id,
    createdAt: row.created_at.toISOString(),
  };
}

async function loadReservations(
  db: Pool | PoolConnection,
  where: string,
  params: unknown[],
): Promise<ReservationRequest[]> {
  const [rows] = await db.query<RequestRow[]>(
    `${SELECT_REQUESTS} WHERE ${where} ORDER BY r.created_at DESC`,
    params,
  );
  if (rows.length === 0) return [];
  const [apps] = await db.query<AppRow[]>(
    `SELECT ra.reservation_id, a.id AS app_id, a.code AS app_code, a.label AS app_label,
            v.id AS version_id, v.version_label
       FROM eenv_reservation_apps ra
       JOIN eenv_applications a ON a.id = ra.application_id
       LEFT JOIN eenv_application_versions v ON v.id = ra.version_id
      WHERE ra.reservation_id IN (?)
      ORDER BY ra.position`,
    [rows.map((row) => row.id)],
  );
  return rows.map((row) =>
    toDto(
      row,
      apps.filter((app) => app.reservation_id === row.id),
    ),
  );
}

const notFound = () => new HttpError(404, 'NOT_FOUND', 'Demande introuvable.');

/** One request; a demandeur only sees their own (others do not exist, as far as they know). */
export async function getReservation(
  db: Pool | PoolConnection,
  actor: User,
  id: string,
): Promise<ReservationRequest> {
  const [reservation] = await loadReservations(db, 'r.id = ?', [id]);
  if (!reservation) throw notFound();
  if (actor.role !== 'valideur' && reservation.demandeur.id !== actor.id) throw notFound();
  return reservation;
}

export interface ReservationFilter {
  status?: ReservationStatus | undefined;
  mine?: boolean | undefined;
  /** Requests overlapping [from, to). */
  from?: Date | undefined;
  to?: Date | undefined;
  envCodes?: string[] | undefined;
  demandeurEmail?: string | undefined;
}

/** A demandeur only ever lists their own requests, whatever `mine` says. */
export function listReservations(
  pool: Pool,
  actor: User,
  filters: ReservationFilter,
): Promise<ReservationRequest[]> {
  const conditions = ['1 = 1'];
  const params: unknown[] = [];
  if (filters.mine === true || actor.role !== 'valideur') {
    conditions.push('r.demandeur_id = ?');
    params.push(actor.id);
  }
  if (filters.status !== undefined) {
    conditions.push('r.status = ?');
    params.push(filters.status);
  }
  if (filters.from) {
    conditions.push('r.end_at > ?');
    params.push(filters.from);
  }
  if (filters.to) {
    conditions.push('r.start_at < ?');
    params.push(filters.to);
  }
  if (filters.envCodes && filters.envCodes.length > 0) {
    conditions.push('e.code IN (?)');
    params.push(filters.envCodes);
  }
  if (filters.demandeurEmail !== undefined) {
    conditions.push('d.email = ?');
    params.push(filters.demandeurEmail);
  }
  return loadReservations(pool, conditions.join(' AND '), params);
}

async function requireId(
  conn: PoolConnection,
  sql: string,
  params: unknown[],
  error: () => HttpError,
): Promise<string> {
  const [rows] = await conn.query<(RowDataPacket & { id: string })[]>(sql, params);
  const id = rows[0]?.id;
  if (id === undefined) throw error();
  return id;
}

const invalid = (code: string, message: string) => () => new HttpError(400, code, message);

export async function createReservation(
  pool: Pool,
  actor: User,
  input: NewReservation,
): Promise<CreateReservationResponse> {
  const period = dayPeriod(input.startDate, input.endDate);
  const envSuggestion = await suggestEnvironments(pool, period);
  const envCode = input.envCode ?? envSuggestion.suggested;
  if (envCode === null) {
    throw new HttpError(409, 'NO_ENVIRONMENT', 'Aucun environnement actif à proposer.');
  }
  const id = await withTransaction(pool, (conn) =>
    insertReservation(conn, { demandeurId: actor.id, auditActor: actor.email, input, envCode }),
  );
  return { reservation: await getReservation(pool, actor, id), envSuggestion };
}

export interface ReservationInsert {
  demandeurId: string;
  auditActor: string;
  input: NewReservation;
  envCode: string;
}

/** Inserts a pending request on the caller's connection, so a CSV import can batch it. */
export async function insertReservation(
  conn: PoolConnection,
  { demandeurId, auditActor, input, envCode }: ReservationInsert,
): Promise<string> {
  const period = dayPeriod(input.startDate, input.endDate);
  const id = randomUUID();
  if (envCode === PROD_ENV_CODE) {
    throw invalid('PROD_NOT_BOOKABLE', 'La production n’est pas réservable.')();
  }
  const envId = await requireId(
    conn,
    'SELECT id FROM eenv_environments WHERE code = ? AND is_active = 1',
    [envCode],
    invalid('UNKNOWN_ENVIRONMENT', `Environnement ${envCode} inconnu ou inactif.`),
  );
  await requireActiveOption(conn, 'team', input.teamName);
  await requireActiveOption(conn, 'test_type', input.testType);
  await conn.execute(
    `INSERT INTO eenv_reservation_requests
       (id, demandeur_id, project_name, team_name, test_type, needs_performance, environment_id,
        start_at, end_at, mep_date, apps_versions_free_text, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      demandeurId,
      // The form no longer asks a campaign name: the test type names the request.
      input.projectName ?? input.testType,
      input.teamName,
      input.testType,
      input.needsPerformance,
      envId,
      period.start,
      period.end,
      input.mepDate ?? null,
      input.appsVersionsFreeText ?? null,
      input.note ?? null,
    ],
  );
  for (const [position, { appCode, versionId }] of input.apps.entries()) {
    const appId = await requireId(
      conn,
      'SELECT id FROM eenv_applications WHERE code = ? AND is_active = 1',
      [appCode],
      invalid('UNKNOWN_APPLICATION', `Application ${appCode} inconnue ou inactive.`),
    );
    if (versionId !== undefined) {
      await requireId(
        conn,
        `SELECT id FROM eenv_application_versions
          WHERE id = ? AND application_id = ? AND is_deprecated = 0`,
        [versionId, appId],
        invalid('UNKNOWN_VERSION', `Version inconnue ou dépréciée pour ${appCode}.`),
      );
    }
    await conn.execute(
      `INSERT INTO eenv_reservation_apps (reservation_id, position, application_id, version_id)
       VALUES (?, ?, ?, ?)`,
      [id, position, appId, versionId ?? null],
    );
  }
  await writeAudit(conn, {
    entityType: 'reservation_request',
    entityId: id,
    action: 'reservation_created',
    actor: auditActor,
    after: { ...input, envCode, demandeurId },
  });
  return id;
}

interface LockedRow extends RowDataPacket {
  demandeur_id: string;
  demandeur_email: string;
  demandeur_name: string;
  environment_id: string;
  env_code: string;
  env_active: number;
  start_at: Date;
  end_at: Date;
  project_name: string;
  team_name: string;
  note: string | null;
  status: ReservationStatus;
}

/**
 * Locks a pending request. FOR UPDATE also locks its environment row, so two approvals on
 * the same environment run one after the other and each sees the other's occupation.
 */
async function lockPending(conn: PoolConnection, id: string): Promise<LockedRow> {
  const [rows] = await conn.query<LockedRow[]>(
    `SELECT r.demandeur_id, d.email AS demandeur_email, d.display_name AS demandeur_name,
            r.environment_id, e.code AS env_code, e.is_active AS env_active,
            r.start_at, r.end_at, r.project_name, r.team_name, r.note, r.status
       FROM eenv_reservation_requests r
       JOIN eenv_environments e ON e.id = r.environment_id
       JOIN eenv_users d ON d.id = r.demandeur_id
      WHERE r.id = ? FOR UPDATE`,
    [id],
  );
  const row = rows[0];
  if (!row) throw notFound();
  if (row.status !== 'pending') {
    throw new HttpError(409, 'RESERVATION_DECIDED', 'Cette demande a déjà été traitée.');
  }
  return row;
}

async function decide(
  conn: PoolConnection,
  id: string,
  status: 'approved' | 'rejected',
  decider: User,
  reason: string | undefined,
): Promise<void> {
  await conn.execute(
    `UPDATE eenv_reservation_requests
        SET status = ?, decided_by = ?, decided_at = ?, decision_reason = ?
      WHERE id = ?`,
    [status, decider.id, new Date(), reason ?? null, id],
  );
}

/**
 * Approves a pending request and creates its occupation, on `envCode` when the valideur moves
 * it. Overlapping occupations that make the environment unavailable are refused (409 with the
 * list) unless `force`. A valideur may approve their own request: they can book directly.
 */
export async function approveReservation(
  pool: Pool,
  decider: User,
  id: string,
  { reason, force, envCode }: Approval,
): Promise<ReservationRequest> {
  await withTransaction(pool, async (conn) => {
    const row = await lockPending(conn, id);
    if (envCode !== undefined && envCode !== row.env_code) {
      if (envCode === PROD_ENV_CODE) {
        throw invalid('PROD_NOT_BOOKABLE', 'La production n’est pas réservable.')();
      }
      row.environment_id = await requireId(
        conn,
        'SELECT id FROM eenv_environments WHERE code = ? AND is_active = 1 FOR UPDATE',
        [envCode],
        invalid('UNKNOWN_ENVIRONMENT', `Environnement ${envCode} inconnu ou inactif.`),
      );
      row.env_code = envCode;
      row.env_active = 1;
      await conn.execute('UPDATE eenv_reservation_requests SET environment_id = ? WHERE id = ?', [
        row.environment_id,
        id,
      ]);
    }
    if (row.env_active !== 1) {
      throw new HttpError(
        409,
        'ENVIRONMENT_INACTIVE',
        `L’environnement ${row.env_code} est désactivé : refusez la demande ou réactivez-le.`,
      );
    }
    const conflicts = await listOccupations(conn, {
      from: row.start_at,
      to: row.end_at,
      envCodes: [row.env_code],
      blockingOnly: true,
    });
    if (conflicts.length > 0 && !force) {
      throw new HttpError(
        409,
        'RESERVATION_CONFLICTS',
        'La période chevauche des campagnes existantes.',
        conflictDetails(conflicts),
      );
    }
    const typeId = await requireId(
      conn,
      'SELECT id FROM eenv_occupation_types WHERE code = ?',
      [APPROVED_OCCUPATION_TYPE],
      () =>
        new HttpError(500, 'MISSING_TYPE', `Type d’occupation ${APPROVED_OCCUPATION_TYPE} absent.`),
    );
    const occupationId = randomUUID();
    await conn.execute(
      `INSERT INTO eenv_occupations
         (id, environment_id, type_id, start_at, end_at, all_day, title, description, author_upn,
          requester_upn, requester_label, source, reservation_request_id)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 'reservation_request', ?)`,
      [
        occupationId,
        row.environment_id,
        typeId,
        row.start_at,
        row.end_at,
        `${row.project_name} — ${row.team_name}`,
        row.note,
        decider.email,
        row.demandeur_email,
        row.demandeur_name,
        id,
      ],
    );
    await decide(conn, id, 'approved', decider, reason);
    await writeAudit(conn, {
      entityType: 'reservation_request',
      entityId: id,
      action: 'reservation_approved',
      actor: decider.email,
      after: {
        occupationId,
        reason,
        envCode: row.env_code,
        overriddenConflicts: conflicts.map((o) => o.id),
      },
    });
    await writeAudit(conn, {
      entityType: 'occupation',
      entityId: occupationId,
      action: 'create',
      actor: decider.email,
      after: { reservationRequestId: id, envCode: row.env_code },
    });
  });
  return getReservation(pool, decider, id);
}

export async function rejectReservation(
  pool: Pool,
  decider: User,
  id: string,
  reason: string,
): Promise<ReservationRequest> {
  await withTransaction(pool, async (conn) => {
    await lockPending(conn, id);
    await decide(conn, id, 'rejected', decider, reason);
    await writeAudit(conn, {
      entityType: 'reservation_request',
      entityId: id,
      action: 'reservation_rejected',
      actor: decider.email,
      after: { reason },
    });
  });
  return getReservation(pool, decider, id);
}

/** Only the demandeur cancels, and only while pending. */
export async function cancelReservation(
  pool: Pool,
  actor: User,
  id: string,
): Promise<ReservationRequest> {
  await withTransaction(pool, async (conn) => {
    const [rows] = await conn.query<(RowDataPacket & { demandeur_id: string })[]>(
      'SELECT demandeur_id FROM eenv_reservation_requests WHERE id = ?',
      [id],
    );
    if (rows[0]?.demandeur_id !== actor.id) throw notFound();
    await lockPending(conn, id);
    await conn.execute("UPDATE eenv_reservation_requests SET status = 'cancelled' WHERE id = ?", [
      id,
    ]);
    await writeAudit(conn, {
      entityType: 'reservation_request',
      entityId: id,
      action: 'reservation_cancelled',
      actor: actor.email,
    });
  });
  return getReservation(pool, actor, id);
}
