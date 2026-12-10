import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { z } from 'zod';
import type { Occupation, ReservationConflictDetails, User } from '@eenv/shared';
import type { occupationPatchSchema } from '@eenv/shared/reservations';
import { writeAudit } from '../../audit.js';
import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../http/errors.js';
import { dayPeriod } from '../../reservations/suggest.js';
import { getOccupationById, listOccupations } from './occupations.repository.js';

export type OccupationChange = z.output<typeof occupationPatchSchema>;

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
  requires_requester?: number;
  allows_conflict?: number;
}

const invalid = (code: string, message: string) => new HttpError(400, code, message);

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
    if (!before) throw new HttpError(404, 'NOT_FOUND', 'Occupation introuvable.');

    const envCode = change.envCode ?? before.env_code;
    const typeCode = change.typeCode ?? before.type_code;
    const [[env]] = await conn.query<RefRow[]>(
      'SELECT id FROM eenv_environments WHERE code = ? AND is_active = 1',
      [envCode],
    );
    const [[type]] = await conn.query<RefRow[]>(
      'SELECT id, requires_requester, allows_conflict FROM eenv_occupation_types WHERE code = ?',
      [typeCode],
    );
    if (!env) throw invalid('UNKNOWN_ENVIRONMENT', `Environnement ${envCode} inconnu ou inactif.`);
    if (!type) throw invalid('UNKNOWN_TYPE', `Type d’occupation ${typeCode} inconnu.`);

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
    let overridden: string[] = [];
    if (moved && status === 'active' && type.allows_conflict !== 1) {
      const conflicts = (
        await listOccupations(conn, { from: period.start, to: period.end, envCodes: [envCode] })
      ).filter((o) => o.id !== id);
      if (conflicts.length > 0 && !change.force) {
        throw new HttpError(
          409,
          'OCCUPATION_CONFLICTS',
          'La période chevauche des occupations existantes.',
          conflictDetails(conflicts),
        );
      }
      overridden = conflicts.map((o) => o.id);
    }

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
  if (!occupation) throw new HttpError(404, 'NOT_FOUND', 'Occupation introuvable.');
  return occupation;
}
