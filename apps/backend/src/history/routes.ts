/**
 * GET /api/audit: the audit log as a readable history (who did what, when), newest first.
 * Valideurs only: the log holds emails and request details. Mounted behind requireAuth.
 */
import { Router } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import type { AuditChange, AuditEntityType, AuditLogEntry, AuditPage } from '@eenv/shared';
import { requireRole } from '../auth/rbac.js';

const ENTITY_TYPES = [
  'user',
  'role_promotion_request',
  'reservation_request',
  'occupation',
  'application',
  'application_version',
  'environment',
  'env_release',
  'env_deployment',
  'env_vacation',
] as const satisfies readonly AuditEntityType[];

const querySchema = z.object({
  entity: z.enum(ENTITY_TYPES).optional(),
  /** Free text: actor, entity name or environment code. */
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** `nextCursor` of the previous page. */
  before: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{6}\|[0-9a-f-]{36}$/)
    .optional(),
});

interface AuditRow extends RowDataPacket {
  id: string;
  created_at: Date;
  /** created_at with its microseconds, for the cursor. */
  cursor_at: string;
  actor_upn: string;
  action: string;
  entity_type: AuditEntityType;
  entity_id: string;
  before_json: unknown;
  after_json: unknown;
  entity_label: string | null;
  env_code: string | null;
}

// One label per entity type; a deleted entity falls back to the audit payload.
const LABEL = `COALESCE(
    CASE a.entity_type
      WHEN 'occupation' THEN o.title
      WHEN 'reservation_request' THEN rr.project_name
      WHEN 'application' THEN app.code
      WHEN 'application_version' THEN CONCAT(vapp.code, ' ', v.version_label)
      WHEN 'environment' THEN env.code
      WHEN 'env_release' THEN rel.release_label
      WHEN 'user' THEN u.email
      WHEN 'role_promotion_request' THEN pu.email
    END,
    JSON_UNQUOTE(JSON_EXTRACT(COALESCE(a.after_json, a.before_json), '$.title')),
    JSON_UNQUOTE(JSON_EXTRACT(COALESCE(a.after_json, a.before_json), '$.releaseLabel')),
    JSON_UNQUOTE(JSON_EXTRACT(COALESCE(a.after_json, a.before_json), '$.reason')),
    JSON_UNQUOTE(JSON_EXTRACT(COALESCE(a.after_json, a.before_json), '$.applicationCode')),
    JSON_UNQUOTE(JSON_EXTRACT(COALESCE(a.after_json, a.before_json), '$.code'))
  )`;

const ENV_CODE = `COALESCE(
    oe.code, rre.code, rele.code,
    JSON_UNQUOTE(JSON_EXTRACT(COALESCE(a.after_json, a.before_json), '$.envCode'))
  )`;

const SELECT = `
  SELECT a.id, a.created_at, DATE_FORMAT(a.created_at, '%Y-%m-%d %H:%i:%s.%f') AS cursor_at,
         a.actor_upn, a.action, a.entity_type, a.entity_id,
         a.before_json, a.after_json, ${LABEL} AS entity_label, ${ENV_CODE} AS env_code
    FROM eenv_audit_log a
    LEFT JOIN eenv_occupations o ON a.entity_type = 'occupation' AND o.id = a.entity_id
    LEFT JOIN eenv_environments oe ON oe.id = o.environment_id
    LEFT JOIN eenv_reservation_requests rr
           ON a.entity_type = 'reservation_request' AND rr.id = a.entity_id
    LEFT JOIN eenv_environments rre ON rre.id = rr.environment_id
    LEFT JOIN eenv_applications app ON a.entity_type = 'application' AND app.id = a.entity_id
    LEFT JOIN eenv_application_versions v
           ON a.entity_type = 'application_version' AND v.id = a.entity_id
    LEFT JOIN eenv_applications vapp ON vapp.id = v.application_id
    LEFT JOIN eenv_environments env ON a.entity_type = 'environment' AND env.id = a.entity_id
    LEFT JOIN eenv_env_releases rel ON a.entity_type = 'env_release' AND rel.id = a.entity_id
    LEFT JOIN eenv_environments rele ON rele.id = rel.environment_id
    LEFT JOIN eenv_users u ON a.entity_type = 'user' AND u.id = a.entity_id
    LEFT JOIN eenv_role_promotion_requests p
           ON a.entity_type = 'role_promotion_request' AND p.id = a.entity_id
    LEFT JOIN eenv_users pu ON pu.id = p.user_id`;

/** Fields never shown: secrets and internal bookkeeping. */
const HIDDEN = new Set(['password', 'passwordHash', 'token', 'force', 'source']);

function display(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function asObject(json: unknown): Record<string, unknown> | null {
  const value: unknown = typeof json === 'string' ? JSON.parse(json) : json;
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Top-level fields that differ between the before and after payloads. */
export function diffPayloads(before: unknown, after: unknown): AuditChange[] {
  const b = asObject(before) ?? {};
  const a = asObject(after) ?? {};
  const fields = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((f) => !HIDDEN.has(f));
  return fields.flatMap((field) => {
    const was = display(b[field]);
    const now = display(a[field]);
    return was === now ? [] : [{ field, before: was, after: now }];
  });
}

function toEntry(row: AuditRow): AuditLogEntry {
  return {
    id: row.id,
    at: row.created_at.toISOString(),
    actor: row.actor_upn,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityLabel: row.entity_label,
    envCode: row.env_code,
    changes: diffPayloads(row.before_json, row.after_json),
  };
}

export function historyRouter({ pool }: { pool: Pool }): Router {
  const router = Router();

  router.get('/audit', requireRole('valideur'), async (req, res) => {
    const query = querySchema.parse(req.query);
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (query.entity) {
      conditions.push('a.entity_type = ?');
      params.push(query.entity);
    }
    if (query.q) {
      const like = `%${query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conditions.push(`(a.actor_upn LIKE ? OR ${LABEL} LIKE ? OR ${ENV_CODE} LIKE ?)`);
      params.push(like, like, like);
    }
    if (query.before) {
      const [at = '', id = ''] = query.before.split('|');
      conditions.push('(a.created_at < ? OR (a.created_at = ? AND a.id < ?))');
      params.push(at, at, id);
    }
    const where = conditions.length === 0 ? '' : `WHERE ${conditions.join(' AND ')}`;
    const [rows] = await pool.query<AuditRow[]>(
      `${SELECT} ${where} ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
      [...params, query.limit + 1],
    );
    const pageRows = rows.slice(0, query.limit);
    const last = pageRows.at(-1);
    const body: AuditPage = {
      entries: pageRows.map(toEntry),
      nextCursor: rows.length > query.limit && last ? `${last.cursor_at}|${last.id}` : null,
    };
    res.json(body);
  });

  return router;
}
