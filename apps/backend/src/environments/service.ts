import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { z } from 'zod';
import type { Environment, EnvRelease, User } from '@eenv/shared';
import type {
  environmentInputSchema,
  environmentUpdateSchema,
  releaseInputSchema,
} from '@eenv/shared/reservations';
import { writeAudit } from '../audit.js';
import { uniquely } from '../catalog/applications.service.js';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../http/errors.js';
import {
  findEnvironmentByCode,
  listReleases,
} from '../modules/environments/environments.repository.js';

export type NewEnvironment = z.output<typeof environmentInputSchema>;
export type EnvironmentUpdate = z.output<typeof environmentUpdateSchema>;
export type NewRelease = z.output<typeof releaseInputSchema>;

export async function requireEnvironment(
  db: Pool | PoolConnection,
  code: string,
  options: { lock?: boolean } = {},
): Promise<Environment> {
  const environment = await findEnvironmentByCode(db, code, options);
  if (!environment) throw new HttpError(404, 'NOT_FOUND', 'Environnement introuvable.');
  return environment;
}

const environmentExists = () =>
  new HttpError(409, 'ENVIRONMENT_EXISTS', 'Ce code d’environnement existe déjà.');

/** Fields written by create / update, as stored. */
function capacityOf(input: Pick<NewEnvironment, 'capacityMode' | 'maxConcurrent'>) {
  return {
    capacityMode: input.capacityMode,
    // An exclusive environment holds one campaign: the limit is implied.
    maxConcurrent: input.capacityMode === 'exclusive' ? null : input.maxConcurrent,
  };
}

export async function createEnvironment(
  pool: Pool,
  actor: User,
  input: NewEnvironment,
): Promise<Environment> {
  const id = randomUUID();
  const { capacityMode, maxConcurrent } = capacityOf(input);
  await uniquely(environmentExists, () =>
    withTransaction(pool, async (conn) => {
      // New environments go last, after the Excel order.
      const [[last]] = await conn.query<(RowDataPacket & { next: number })[]>(
        'SELECT COALESCE(MAX(sort_order), 0) + 10 AS next FROM eenv_environments',
      );
      await conn.execute(
        `INSERT INTO eenv_environments
           (id, code, label, description, sort_order, capacity_mode, max_concurrent)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.code,
          input.label,
          input.description,
          last?.next ?? 10,
          capacityMode,
          maxConcurrent,
        ],
      );
      await writeAudit(conn, {
        entityType: 'environment',
        entityId: id,
        action: 'create',
        actor: actor.email,
        after: { ...input, capacityMode, maxConcurrent },
      });
    }),
  );
  return requireEnvironment(pool, input.code);
}

export async function updateEnvironment(
  pool: Pool,
  actor: User,
  code: string,
  input: EnvironmentUpdate,
): Promise<Environment> {
  const { capacityMode, maxConcurrent } = capacityOf(input);
  await withTransaction(pool, async (conn) => {
    const before = await requireEnvironment(conn, code, { lock: true });
    await conn.execute(
      `UPDATE eenv_environments
          SET label = ?, description = ?, capacity_mode = ?, max_concurrent = ?
        WHERE id = ?`,
      [input.label, input.description, capacityMode, maxConcurrent, before.id],
    );
    await writeAudit(conn, {
      entityType: 'environment',
      entityId: before.id,
      action: 'update',
      actor: actor.email,
      before: {
        label: before.label,
        description: before.description,
        capacityMode: before.capacityMode,
        maxConcurrent: before.maxConcurrent,
      },
      after: {
        label: input.label,
        description: input.description,
        capacityMode,
        maxConcurrent,
      },
    });
  });
  return requireEnvironment(pool, code);
}

/**
 * Soft delete (campaigns keep pointing at it and stay editable) or restore. Deactivating is
 * refused while requests on it are pending. `changed` is false when already in that state.
 */
export async function setEnvironmentActive(
  pool: Pool,
  actor: User,
  code: string,
  active: boolean,
): Promise<{ environment: Environment; changed: boolean }> {
  const changed = await withTransaction(pool, async (conn) => {
    const before = await requireEnvironment(conn, code, { lock: true });
    if (before.isActive === active) return false;
    if (!active) {
      const [[pending]] = await conn.query<(RowDataPacket & { n: number })[]>(
        `SELECT COUNT(*) AS n FROM eenv_reservation_requests
          WHERE environment_id = ? AND status = 'pending'`,
        [before.id],
      );
      if (pending && pending.n > 0) {
        throw new HttpError(
          409,
          'ENVIRONMENT_HAS_PENDING',
          `${pending.n} demande(s) en attente sur ${code} : traitez-les avant de désactiver.`,
        );
      }
    }
    await conn.execute('UPDATE eenv_environments SET is_active = ? WHERE id = ?', [
      active,
      before.id,
    ]);
    await writeAudit(conn, {
      entityType: 'environment',
      entityId: before.id,
      action: 'update',
      actor: actor.email,
      before: { isActive: before.isActive },
      after: { isActive: active },
    });
    return true;
  });
  return { environment: await requireEnvironment(pool, code), changed };
}

const releaseExists = () =>
  new HttpError(409, 'RELEASE_EXISTS', 'Cette version est déjà enregistrée sur cet environnement.');

export async function addRelease(
  pool: Pool,
  actor: User,
  code: string,
  input: NewRelease,
): Promise<EnvRelease> {
  const id = randomUUID();
  await uniquely(releaseExists, () =>
    withTransaction(pool, async (conn) => {
      const environment = await requireEnvironment(conn, code, { lock: true });
      await conn.execute(
        `INSERT INTO eenv_env_releases (id, environment_id, release_label, installed_on)
         VALUES (?, ?, ?, ?)`,
        [id, environment.id, input.releaseLabel, input.installedOn],
      );
      await writeAudit(conn, {
        entityType: 'env_release',
        entityId: id,
        action: 'create',
        actor: actor.email,
        after: { envCode: environment.code, ...input },
      });
    }),
  );
  const created = (await listReleases(pool, code)).find((r) => r.id === id);
  if (!created) throw new Error(`release ${id} vanished after insert`);
  return created;
}

export async function deleteRelease(pool: Pool, actor: User, id: string): Promise<void> {
  await withTransaction(pool, async (conn) => {
    const [rows] = await conn.query<(RowDataPacket & EnvRelease)[]>(
      `SELECT r.id, e.code AS envCode, r.release_label AS releaseLabel,
              DATE_FORMAT(r.installed_on, '%Y-%m-%d') AS installedOn
         FROM eenv_env_releases r
         JOIN eenv_environments e ON e.id = r.environment_id
        WHERE r.id = ? FOR UPDATE`,
      [id],
    );
    const before = rows[0];
    if (!before) throw new HttpError(404, 'NOT_FOUND', 'Version introuvable.');
    await conn.execute('DELETE FROM eenv_env_releases WHERE id = ?', [id]);
    await writeAudit(conn, {
      entityType: 'env_release',
      entityId: id,
      action: 'delete',
      actor: actor.email,
      before: {
        envCode: before.envCode,
        releaseLabel: before.releaseLabel,
        installedOn: before.installedOn,
      },
    });
  });
}
