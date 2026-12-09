import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection } from 'mysql2/promise';
import type { z } from 'zod';
import type { Application, User } from '@eenv/shared';
import type { applicationInputSchema, applicationUpdateSchema } from '@eenv/shared/reservations';
import { writeAudit } from '../audit.js';
import { isDuplicateKey, withTransaction } from '../db/transaction.js';
import { HttpError } from '../http/errors.js';
import { findApplicationByCode } from '../modules/applications/applications.repository.js';

export type NewApplication = z.output<typeof applicationInputSchema>;
export type ApplicationUpdate = z.output<typeof applicationUpdateSchema>;

export async function requireApplication(
  db: Pool | PoolConnection,
  code: string,
  options: { lock?: boolean } = {},
): Promise<Application> {
  const application = await findApplicationByCode(db, code, options);
  if (!application) throw new HttpError(404, 'NOT_FOUND', 'Application introuvable.');
  return application;
}

/** Runs `work`, turning a unique-key clash into the 409 `conflict` builds. */
export async function uniquely<T>(conflict: () => HttpError, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict();
    throw err;
  }
}

const applicationExists = () =>
  new HttpError(409, 'APPLICATION_EXISTS', 'Ce code ou ce trigramme est déjà utilisé.');

export async function createApplication(
  pool: Pool,
  actor: User,
  input: NewApplication,
): Promise<Application> {
  const id = randomUUID();
  await uniquely(applicationExists, () =>
    withTransaction(pool, async (conn) => {
      await conn.execute(
        'INSERT INTO eenv_applications (id, code, trigram, label, description) VALUES (?, ?, ?, ?, ?)',
        [id, input.code, input.trigram ?? null, input.label, input.description ?? null],
      );
      await writeAudit(conn, {
        entityType: 'application',
        entityId: id,
        action: 'create',
        actor: actor.email,
        after: input,
      });
    }),
  );
  return requireApplication(pool, input.code);
}

export async function updateApplication(
  pool: Pool,
  actor: User,
  code: string,
  input: ApplicationUpdate,
): Promise<Application> {
  await uniquely(applicationExists, () =>
    withTransaction(pool, async (conn) => {
      const before = await requireApplication(conn, code, { lock: true });
      await conn.execute(
        'UPDATE eenv_applications SET trigram = ?, label = ?, description = ? WHERE id = ?',
        [input.trigram ?? null, input.label, input.description ?? null, before.id],
      );
      await writeAudit(conn, {
        entityType: 'application',
        entityId: before.id,
        action: 'update',
        actor: actor.email,
        before,
        after: input,
      });
    }),
  );
  return requireApplication(pool, code);
}

/** Soft delete: past requests keep the application. `changed` is false if already inactive. */
export async function deactivateApplication(
  pool: Pool,
  actor: User,
  code: string,
): Promise<{ application: Application; changed: boolean }> {
  const changed = await withTransaction(pool, async (conn) => {
    const before = await requireApplication(conn, code, { lock: true });
    if (!before.isActive) return false;
    await conn.execute('UPDATE eenv_applications SET is_active = 0 WHERE id = ?', [before.id]);
    await writeAudit(conn, {
      entityType: 'application',
      entityId: before.id,
      action: 'update',
      actor: actor.email,
      before: { isActive: true },
      after: { isActive: false },
    });
    return true;
  });
  return { application: await requireApplication(pool, code), changed };
}
