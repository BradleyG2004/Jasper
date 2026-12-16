import { randomUUID } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';

export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'user_signup'
  | 'role_promoted'
  | 'role_promotion_rejected'
  | 'reservation_created'
  | 'reservation_approved'
  | 'reservation_rejected'
  | 'reservation_cancelled';

export interface AuditEntry {
  entityType:
    | 'user'
    | 'role_promotion_request'
    | 'reservation_request'
    | 'occupation'
    | 'application'
    | 'application_version'
    | 'environment'
    | 'env_release'
    | 'env_deployment';
  entityId: string;
  action: AuditAction;
  /** Email of the user who acted. */
  actor: string;
  before?: unknown;
  after?: unknown;
}

/** Appends to eenv_audit_log, inside the caller's transaction. */
export async function writeAudit(conn: PoolConnection, entry: AuditEntry): Promise<void> {
  const json = (value: unknown): string | null =>
    value === undefined ? null : JSON.stringify(value);
  await conn.execute(
    `INSERT INTO eenv_audit_log
       (id, entity_type, entity_id, action, actor_upn, before_json, after_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      randomUUID(),
      entry.entityType,
      entry.entityId,
      entry.action,
      entry.actor,
      json(entry.before),
      json(entry.after),
    ],
  );
}
