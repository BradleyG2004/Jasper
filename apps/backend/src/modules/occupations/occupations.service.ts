import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { z } from 'zod';
import type { Occupation, ReservationConflictDetails, User } from '@eenv/shared';
import {
  PROD_ENV_CODE,
  type occupationCreateSchema,
  type occupationPatchSchema,
} from '@eenv/shared/reservations';
import { writeAudit } from '../../audit.js';
import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../http/errors.js';
import { dayPeriod } from '../../reservations/suggest.js';
import { getOccupationById, listOccupations } from './occupations.repository.js';

export type OccupationChange = z.output<typeof occupationPatchSchema>;
export type NewOccupation = z.output<typeof occupationCreateSchema>;

/** The 409 body listing overlapping occupations, as the UI shows it. */
export function conflictDetails(conflicts: Occupation[]): ReservationConflictDetails {
  return {
    conflicts: conflicts.map(({ id, title, startAt, endAt, allDay, type }) => ({
      id,
      title,
      startAt,
      endAt,
      allDay,
      type,
    })),
  };
}

interface CurrentRow extends RowDataPacket {
  environment_id: string;
  env_code: string;
  type_id: string;
  type_code: string;
  start_at: Date;
  end_at: Date;
  all_day: number;
  title: string;
  description: string | null;
  requester_upn: string | null;
  requester_label: string | null;
  reservation_request_id: string | null;
  status: 'active' | 'cancelled';
}

interface RefRow extends RowDataPacket {
  id: string;
  is_active?: number;
  requires_requester?: number;
  allows_conflict?: number;
  category?: 'utilisation' | 'intervention';
}

const invalid = (code: string, message: string) => new HttpError(400, code, message);

/**
 * The environment and the type behind two codes (400 when unknown). `placed` means the
 * campaign lands there: the environment must be active and PROD takes no utilisation. A
 * campaign that stays on a deactivated environment can still be edited or cancelled.
 */
async function resolveRefs(
  conn: PoolConnection,
  envCode: string,
  typeCode: string,
  placed: { env: boolean; type: boolean },
) {
  const [[env]] = await conn.query<RefRow[]>(
    'SELECT id, is_active FROM eenv_environments WHERE code = ?',
    [envCode],
  );
  const [[type]] = await conn.query<RefRow[]>(
    `SELECT id, requires_requester, allows_conflict, category
       FROM eenv_occupation_types WHERE code = ?`,
    [typeCode],
  );
  if (!env || (placed.env && env.is_active !== 1)) {
    throw invalid('UNKNOWN_ENVIRONMENT', `Environnement ${envCode} inconnu ou inactif.`);
  }
  if (!type) throw invalid('UNKNOWN_TYPE', `Type de campagne ${typeCode} inconnu.`);
  if ((placed.env || placed.type) && envCode === PROD_ENV_CODE && type.category === 'utilisation') {
    throw invalid('PROD_NOT_BOOKABLE', 'La production n’est pas réservable.');
  }
  return { env, type };
}

/**
 * Active occupations that make the environment unavailable (dérogations do not) overlapping
 * the period on that environment, other than `exceptId`:
 * 409 with the list unless `force`; returns the ids overridden, for the audit.
 */
async function checkOverlaps(
  conn: PoolConnection,
  {
    envCode,
    start,
    end,
    exceptId,
    force,
  }: {
    envCode: string;
    start: Date;
    end: Date;
    exceptId?: string;
    force: boolean;
  },
): Promise<string[]> {
  const conflicts = (
    await listOccupations(conn, { from: start, to: end, envCodes: [envCode], blockingOnly: true })
  ).filter((o) => o.id !== exceptId);
  if (conflicts.length > 0 && !force) {
    throw new HttpError(
      409,
      'OCCUPATION_CONFLICTS',
      'La période chevauche des campagnes existantes.',
      conflictDetails(conflicts),
    );
  }
  return conflicts.map((o) => o.id);
}

/** A valideur's new occupation (calendar or Jasper draft), whole days, audited. */
export async function createOccupation(
  pool: Pool,
  actor: User,
  input: NewOccupation,
): Promise<Occupation> {
  const id = randomUUID();
  await withTransaction(pool, async (conn) => {
    const { env, type } = await resolveRefs(conn, input.envCode, input.typeCode, {
      env: true,
      type: true,
    });
    if (type.requires_requester === 1 && input.requesterUpn === undefined) {
      throw invalid('REQUESTER_REQUIRED', `Le type ${input.typeCode} demande un demandeur.`);
    }
    const period = dayPeriod(input.startDate, input.endDate);
    const overridden =
      type.allows_conflict === 1
        ? []
        : await checkOverlaps(conn, { ...period, envCode: input.envCode, force: input.force });
    await conn.execute(
      `INSERT INTO eenv_occupations
         (id, environment_id, type_id, start_at, end_at, all_day, title, description, author_upn,
          requester_upn, source)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      [
        id,
        env.id,
        type.id,
        period.start,
        period.end,
        input.title,
        input.description ?? null,
        actor.email,
        input.requesterUpn ?? null,
        input.source,
      ],
    );
    await writeAudit(conn, {
      entityType: 'occupation',
      entityId: id,
      action: 'create',
      actor: actor.email,
      after: { ...input, overriddenConflicts: overridden },
    });
  });
  const occupation = await getOccupationById(pool, id);
  if (!occupation) throw new HttpError(500, 'NOT_CREATED', 'Campagne introuvable après création.');
  return occupation;
}

/**
 * Applies a valideur's change. A new period, environment or a reactivation is checked for
 * overlaps (409 with the list) unless `force` or the type allows overlaps.
 */
export async function updateOccupation(
  pool: Pool,
  actor: User,
  id: string,
  change: OccupationChange,
): Promise<Occupation> {
  await withTransaction(pool, async (conn) => {
    const [rows] = await conn.query<CurrentRow[]>(
      `SELECT o.environment_id, e.code AS env_code, o.type_id, t.code AS type_code, o.start_at,
              o.end_at, o.all_day, o.title, o.description, o.requester_upn, o.requester_label,
              o.reservation_request_id, o.status
         FROM eenv_occupations o
         JOIN eenv_environments e ON e.id = o.environment_id
         JOIN eenv_occupation_types t ON t.id = o.type_id
        WHERE o.id = ? FOR UPDATE`,
      [id],
    );
    const before = rows[0];
    if (!before) throw new HttpError(404, 'NOT_FOUND', 'Campagne introuvable.');

    const envCode = change.envCode ?? before.env_code;
    const typeCode = change.typeCode ?? before.type_code;
    const { env, type } = await resolveRefs(conn, envCode, typeCode, {
      env:
        envCode !== before.env_code ||
        (change.status === 'active' && before.status === 'cancelled'),
      type: typeCode !== before.type_code,
    });

    const period =
      change.startDate !== undefined && change.endDate !== undefined
        ? { ...dayPeriod(change.startDate, change.endDate), allDay: true }
        : { start: before.start_at, end: before.end_at, allDay: before.all_day === 1 };
    const requesterUpn =
      change.requesterUpn === undefined ? before.requester_upn : change.requesterUpn;
    // A new email replaces the free-text requester of the legacy Excel rows, which still counts.
    const requesterLabel = change.requesterUpn === undefined ? before.requester_label : null;
    if (type.requires_requester === 1 && requesterUpn === null && requesterLabel === null) {
      throw invalid('REQUESTER_REQUIRED', `Le type ${typeCode} demande un demandeur.`);
    }
    const status = change.status ?? before.status;

    const moved =
      envCode !== before.env_code ||
      typeCode !== before.type_code ||
      period.start.getTime() !== before.start_at.getTime() ||
      period.end.getTime() !== before.end_at.getTime() ||
      (status === 'active' && before.status === 'cancelled');
    const overridden =
      moved && status === 'active' && type.allows_conflict !== 1
        ? await checkOverlaps(conn, {
            envCode,
            start: period.start,
            end: period.end,
            exceptId: id,
            force: change.force,
          })
        : [];

    const after = {
      envCode,
      typeCode,
      startAt: period.start,
      endAt: period.end,
      allDay: period.allDay,
      title: change.title ?? before.title,
      description: change.description === undefined ? before.description : change.description,
      requesterUpn,
      status,
    };
    await conn.execute(
      `UPDATE eenv_occupations
          SET environment_id = ?, type_id = ?, start_at = ?, end_at = ?, all_day = ?, title = ?,
              description = ?, requester_upn = ?, requester_label = ?, status = ?
        WHERE id = ?`,
      [
        env.id,
        type.id,
        after.startAt,
        after.endAt,
        after.allDay ? 1 : 0,
        after.title,
        after.description,
        after.requesterUpn,
        requesterLabel,
        after.status,
        id,
      ],
    );
    // An approved request follows its occupation, so « Mes demandes » shows the same thing.
    const requestId = before.reservation_request_id;
    if (requestId !== null) {
      const cancelling = status === 'cancelled' && before.status === 'active';
      await conn.execute(
        `UPDATE eenv_reservation_requests
            SET environment_id = ?, start_at = ?, end_at = ?,
                status = IF(?, 'cancelled', status), decision_reason = IF(?, ?, decision_reason)
          WHERE id = ?`,
        [
          env.id,
          after.startAt,
          after.endAt,
          cancelling,
          cancelling,
          change.reason ?? null,
          requestId,
        ],
      );
      if (cancelling) {
        await writeAudit(conn, {
          entityType: 'reservation_request',
          entityId: requestId,
          action: 'reservation_cancelled',
          actor: actor.email,
          after: { occupationId: id, reason: change.reason },
        });
      }
    }
    await writeAudit(conn, {
      entityType: 'occupation',
      entityId: id,
      action: 'update',
      actor: actor.email,
      before: {
        envCode: before.env_code,
        typeCode: before.type_code,
        startAt: before.start_at,
        endAt: before.end_at,
        title: before.title,
        description: before.description,
        requesterUpn: before.requester_upn,
        status: before.status,
      },
      after: { ...after, reason: change.reason, overriddenConflicts: overridden },
    });
  });
  const occupation = await getOccupationById(pool, id);
  if (!occupation) throw new HttpError(404, 'NOT_FOUND', 'Campagne introuvable.');
  return occupation;
}
