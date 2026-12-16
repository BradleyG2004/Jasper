import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { z } from 'zod';
import type { EnvDeployment, User } from '@eenv/shared';
import type { deploymentInputSchema } from '@eenv/shared/reservations';
import { writeAudit } from '../audit.js';
import { requireApplication } from '../catalog/applications.service.js';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../http/errors.js';
import { requireEnvironment } from './service.js';

export type NewDeployment = z.output<typeof deploymentInputSchema>;

interface DeploymentRow extends RowDataPacket {
  id: string;
  env_code: string;
  application_code: string;
  application_label: string;
  version_id: string;
  version_label: string;
  deployed_on: string;
  created_by: string | null;
}

/** Latest first within each application: the first row of an application is its current version. */
const SELECT_DEPLOYMENTS = `
  SELECT d.id, e.code AS env_code, a.code AS application_code, a.label AS application_label,
         v.id AS version_id, v.version_label,
         DATE_FORMAT(d.deployed_on, '%Y-%m-%d') AS deployed_on, u.display_name AS created_by
    FROM eenv_env_app_deployments d
    JOIN eenv_environments e ON e.id = d.environment_id
    JOIN eenv_applications a ON a.id = d.application_id
    JOIN eenv_application_versions v ON v.id = d.version_id
    LEFT JOIN eenv_users u ON u.id = d.created_by`;
const ORDER = 'ORDER BY a.label, d.deployed_on DESC, d.created_at DESC';

function toDeployment(row: DeploymentRow): EnvDeployment {
  return {
    id: row.id,
    envCode: row.env_code,
    applicationCode: row.application_code,
    applicationLabel: row.application_label,
    versionId: row.version_id,
    versionLabel: row.version_label,
    deployedOn: row.deployed_on,
    createdBy: row.created_by,
  };
}

/** Every deployment recorded on an environment (its version history). */
export async function listDeployments(
  db: Pool | PoolConnection,
  envCode: string,
): Promise<EnvDeployment[]> {
  const [rows] = await db.query<DeploymentRow[]>(
    `${SELECT_DEPLOYMENTS} WHERE e.code = ? ${ORDER}`,
    [envCode],
  );
  return rows.map(toDeployment);
}

/** Version of an application currently deployed on an environment, or null. */
export async function currentVersionId(
  db: Pool | PoolConnection,
  envCode: string,
  applicationId: string,
): Promise<string | null> {
  const [rows] = await db.query<(RowDataPacket & { version_id: string })[]>(
    `SELECT d.version_id FROM eenv_env_app_deployments d
       JOIN eenv_environments e ON e.id = d.environment_id
      WHERE e.code = ? AND d.application_id = ?
      ORDER BY d.deployed_on DESC, d.created_at DESC LIMIT 1`,
    [envCode, applicationId],
  );
  return rows[0]?.version_id ?? null;
}

export async function addDeployment(
  pool: Pool,
  actor: User,
  envCode: string,
  input: NewDeployment,
): Promise<EnvDeployment> {
  const id = randomUUID();
  await withTransaction(pool, async (conn) => {
    const environment = await requireEnvironment(conn, envCode);
    const application = await requireApplication(conn, input.applicationCode);
    const [versions] = await conn.query<RowDataPacket[]>(
      'SELECT id FROM eenv_application_versions WHERE id = ? AND application_id = ?',
      [input.versionId, application.id],
    );
    if (versions.length === 0) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        'Cette version n’appartient pas à l’application.',
      );
    }
    await conn.execute(
      `INSERT INTO eenv_env_app_deployments
         (id, environment_id, application_id, version_id, deployed_on, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, environment.id, application.id, input.versionId, input.deployedOn, actor.id],
    );
    await writeAudit(conn, {
      entityType: 'env_deployment',
      entityId: id,
      action: 'create',
      actor: actor.email,
      after: { envCode: environment.code, ...input },
    });
  });
  const [rows] = await pool.query<DeploymentRow[]>(`${SELECT_DEPLOYMENTS} WHERE d.id = ?`, [id]);
  const created = rows[0];
  if (!created) throw new Error(`deployment ${id} vanished after insert`);
  return toDeployment(created);
}

/** Removes a deployment recorded by mistake (the history is otherwise append-only). */
export async function deleteDeployment(pool: Pool, actor: User, id: string): Promise<void> {
  await withTransaction(pool, async (conn) => {
    const [rows] = await conn.query<DeploymentRow[]>(
      `${SELECT_DEPLOYMENTS} WHERE d.id = ? FOR UPDATE`,
      [id],
    );
    const before = rows[0];
    if (!before) throw new HttpError(404, 'NOT_FOUND', 'Déploiement introuvable.');
    await conn.execute('DELETE FROM eenv_env_app_deployments WHERE id = ?', [id]);
    await writeAudit(conn, {
      entityType: 'env_deployment',
      entityId: id,
      action: 'delete',
      actor: actor.email,
      before: toDeployment(before),
    });
  });
}
