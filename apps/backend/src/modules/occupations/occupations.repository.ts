import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { Occupation, OccupationCategory, OccupationStatus } from '@eenv/shared';

export interface OccupationFilter {
  /** Lower bound (inclusive): occupations ending after this instant. */
  from?: Date;
  /** Upper bound (exclusive): occupations starting before this instant. */
  to?: Date;
  envCodes?: string[];
  typeCodes?: string[];
  /** Occupations this person asked for or wrote. */
  personUpn?: string;
  /** Only occupations whose type makes the environment unavailable (not dérogations). */
  blockingOnly?: boolean;
  /** Maximum number of rows (no limit when omitted). */
  limit?: number;
}

interface OccupationRow extends RowDataPacket {
  id: string;
  start_at: Date;
  end_at: Date;
  all_day: number;
  title: string;
  description: string | null;
  author_upn: string;
  requester_upn: string | null;
  requester_label: string | null;
  status: OccupationStatus;
  reservation_request_id: string | null;
  created_at: Date;
  updated_at: Date;
  env_id: string;
  env_code: string;
  env_label: string;
  app_id: string | null;
  app_code: string | null;
  app_label: string | null;
  type_id: string;
  type_code: string;
  type_label: string;
  type_category: OccupationCategory;
  type_color_hex: string;
}

function toOccupation(row: OccupationRow): Occupation {
  return {
    id: row.id,
    environment: { id: row.env_id, code: row.env_code, label: row.env_label },
    application:
      row.app_id !== null && row.app_code !== null && row.app_label !== null
        ? { id: row.app_id, code: row.app_code, label: row.app_label }
        : null,
    type: {
      id: row.type_id,
      code: row.type_code,
      label: row.type_label,
      category: row.type_category,
      colorHex: row.type_color_hex,
    },
    startAt: row.start_at.toISOString(),
    endAt: row.end_at.toISOString(),
    allDay: row.all_day === 1,
    title: row.title,
    description: row.description,
    authorUpn: row.author_upn,
    requesterUpn: row.requester_upn,
    requesterLabel: row.requester_label,
    status: row.status,
    reservationRequestId: row.reservation_request_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const BASE_SELECT = `
  SELECT o.id, o.start_at, o.end_at, o.all_day, o.title, o.description, o.author_upn,
         o.requester_upn, o.requester_label, o.status, o.reservation_request_id,
         o.created_at, o.updated_at,
         e.id AS env_id, e.code AS env_code, e.label AS env_label,
         a.id AS app_id, a.code AS app_code, a.label AS app_label,
         t.id AS type_id, t.code AS type_code, t.label AS type_label,
         t.category AS type_category, t.color_hex AS type_color_hex
    FROM eenv_occupations o
    JOIN eenv_environments e ON e.id = o.environment_id
    LEFT JOIN eenv_applications a ON a.id = o.application_id
    JOIN eenv_occupation_types t ON t.id = o.type_id`;

/** Active occupations overlapping [from, to), optionally restricted to some environments / types. */
export async function listOccupations(
  pool: Pool | PoolConnection,
  filter: OccupationFilter,
): Promise<Occupation[]> {
  const conditions = ["o.status = 'active'"];
  const params: unknown[] = [];

  if (filter.to) {
    conditions.push('o.start_at < ?');
    params.push(filter.to);
  }
  if (filter.from) {
    conditions.push('o.end_at > ?');
    params.push(filter.from);
  }
  if (filter.envCodes && filter.envCodes.length > 0) {
    conditions.push('e.code IN (?)');
    params.push(filter.envCodes);
  }
  if (filter.typeCodes && filter.typeCodes.length > 0) {
    conditions.push('t.code IN (?)');
    params.push(filter.typeCodes);
  }

  if (filter.blockingOnly) conditions.push('t.blocks_availability = 1');

  if (filter.personUpn !== undefined) {
    conditions.push('(o.requester_upn = ? OR o.author_upn = ?)');
    params.push(filter.personUpn, filter.personUpn);
  }

  let sql = `${BASE_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY o.start_at, e.sort_order`;
  if (filter.limit !== undefined) {
    sql += ' LIMIT ?';
    params.push(filter.limit);
  }
  const [rows] = await pool.query<OccupationRow[]>(sql, params);
  return rows.map(toOccupation);
}

/** One occupation by id, whatever its status. */
export async function getOccupationById(pool: Pool, id: string): Promise<Occupation | null> {
  const [rows] = await pool.query<OccupationRow[]>(`${BASE_SELECT} WHERE o.id = ?`, [id]);
  const row = rows[0];
  return row ? toOccupation(row) : null;
}
