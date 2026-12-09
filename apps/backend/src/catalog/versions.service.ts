import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { z } from 'zod';
import type { ApplicationVersion, User } from '@eenv/shared';
import type { versionInputSchema } from '@eenv/shared/reservations';
import { writeAudit } from '../audit.js';
import { isDuplicateKey, withTransaction } from '../db/transaction.js';
import { HttpError } from '../http/errors.js';
import { requireApplication } from './applications.service.js';

export type VersionFields = z.output<typeof versionInputSchema>;

interface VersionRow extends RowDataPacket {
  id: string;
  application_code: string;
  version_label: string;
  released_at: string | null;
  is_deprecated: number;
}

const SELECT_VERSIONS = `
  SELECT v.id, a.code AS application_code, v.version_label,
         DATE_FORMAT(v.released_at, '%Y-%m-%d') AS released_at, v.is_deprecated
    FROM eenv_application_versions v JOIN eenv_applications a ON a.id = v.application_id`;

function toVersion(row: VersionRow): ApplicationVersion {
  return {
    id: row.id,
    applicationCode: row.application_code,
    versionLabel: row.version_label,
    releasedAt: row.released_at,
    isDeprecated: row.is_deprecated === 1,
  };
}

/** Newest release first; versions without a date last. */
export async function listVersions(pool: Pool, appCode: string): Promise<ApplicationVersion[]> {
  await requireApplication(pool, appCode);
  const [rows] = await pool.query<VersionRow[]>(
    `${SELECT_VERSIONS} WHERE a.code = ?
      ORDER BY v.released_at IS NULL, v.released_at DESC, v.version_label DESC`,
    [appCode],
  );
  return rows.map(toVersion);
}

async function requireVersion(
  db: Pool | PoolConnection,
  appCode: string,
  id: string,
  lock = false,
): Promise<ApplicationVersion> {
  const [rows] = await db.query<VersionRow[]>(
    `${SELECT_VERSIONS} WHERE a.code = ? AND v.id = ?${lock ? ' FOR UPDATE' : ''}`,
    [appCode, id],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Version introuvable.');
  return toVersion(row);
}

async function uniquely<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw new HttpError(409, 'VERSION_EXISTS', 'Cette version existe déjà pour l’application.');
    }
    throw err;
  }
}

export async function createVersion(
  pool: Pool,
  actor: User,
  appCode: string,
  input: VersionFields,
): Promise<ApplicationVersion> {
  const id = randomUUID();
  await uniquely(() =>
    withTransaction(pool, async (conn) => {
      const application = await requireApplication(conn, appCode, { lock: true });
      await conn.execute(
        `INSERT INTO eenv_application_versions (id, application_id, version_label, released_at)
         VALUES (?, ?, ?, ?)`,
        [id, application.id, input.versionLabel, input.releasedAt ?? null],
      );
      await writeAudit(conn, {
        entityType: 'application_version',
        entityId: id,
        action: 'create',
        actor: actor.email,
        after: { applicationCode: appCode, ...input },
      });
    }),
  );
  return requireVersion(pool, appCode, id);
}

export async function updateVersion(
  pool: Pool,
  actor: User,
  appCode: string,
  id: string,
  input: VersionFields,
): Promise<ApplicationVersion> {
  await uniquely(() =>
    withTransaction(pool, async (conn) => {
      const before = await requireVersion(conn, appCode, id, true);
      await conn.execute(
        'UPDATE eenv_application_versions SET version_label = ?, released_at = ? WHERE id = ?',
        [input.versionLabel, input.releasedAt ?? null, id],
      );
      await writeAudit(conn, {
        entityType: 'application_version',
        entityId: id,
        action: 'update',
        actor: actor.email,
        before,
        after: input,
      });
    }),
  );
  return requireVersion(pool, appCode, id);
}

/** Soft delete: past requests keep the version. `changed` is false if already deprecated. */
export async function deprecateVersion(
  pool: Pool,
  actor: User,
  appCode: string,
  id: string,
): Promise<{ version: ApplicationVersion; changed: boolean }> {
  const changed = await withTransaction(pool, async (conn) => {
    const before = await requireVersion(conn, appCode, id, true);
    if (before.isDeprecated) return false;
    await conn.execute('UPDATE eenv_application_versions SET is_deprecated = 1 WHERE id = ?', [id]);
    await writeAudit(conn, {
      entityType: 'application_version',
      entityId: id,
      action: 'update',
      actor: actor.email,
      before: { isDeprecated: false },
      after: { isDeprecated: true },
    });
    return true;
  });
  return { version: await requireVersion(pool, appCode, id), changed };
}
