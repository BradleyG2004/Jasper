import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { CapacityMode, Environment, EnvRelease } from '@eenv/shared';
import { parisDate } from '../../jasper/prompts.js';

interface EnvironmentRow extends RowDataPacket {
  id: string;
  code: string;
  label: string;
  description: string | null;
  is_active: number;
  sort_order: number;
  capacity_mode: CapacityMode | null;
  max_concurrent: number | null;
}

interface ReleaseRow extends RowDataPacket {
  id: string;
  env_code: string;
  release_label: string;
  installed_on: string;
}

const ENV_COLUMNS = `id, code, label, description, is_active, sort_order, capacity_mode, max_concurrent`;

function toRelease(row: ReleaseRow): EnvRelease {
  return {
    id: row.id,
    envCode: row.env_code,
    releaseLabel: row.release_label,
    installedOn: row.installed_on,
  };
}

/** Latest release on or before `today`, and the first one after it (`releases` sorted by date). */
export function currentAndNext(
  releases: readonly EnvRelease[],
  today: string,
): { currentRelease: EnvRelease | null; nextRelease: EnvRelease | null } {
  let currentRelease: EnvRelease | null = null;
  let nextRelease: EnvRelease | null = null;
  for (const release of releases) {
    if (release.installedOn <= today) currentRelease = release;
    else {
      nextRelease = release;
      break;
    }
  }
  return { currentRelease, nextRelease };
}

function toEnvironment(row: EnvironmentRow, releases: readonly EnvRelease[], today: string) {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    description: row.description,
    isActive: row.is_active === 1,
    sortOrder: row.sort_order,
    capacityMode: row.capacity_mode,
    maxConcurrent: row.max_concurrent,
    ...currentAndNext(releases, today),
  } satisfies Environment;
}

/** Every release, oldest first (DATE read as a string: no time-zone shift). */
export async function listReleases(
  db: Pool | PoolConnection,
  envCode?: string,
): Promise<EnvRelease[]> {
  const [rows] = await db.query<ReleaseRow[]>(
    `SELECT r.id, e.code AS env_code, r.release_label,
            DATE_FORMAT(r.installed_on, '%Y-%m-%d') AS installed_on
       FROM eenv_env_releases r
       JOIN eenv_environments e ON e.id = r.environment_id
      ${envCode === undefined ? '' : 'WHERE e.code = ?'}
      ORDER BY r.installed_on, r.release_label`,
    envCode === undefined ? [] : [envCode],
  );
  return rows.map(toRelease);
}

export async function listEnvironments(
  db: Pool | PoolConnection,
  now: Date = new Date(),
): Promise<Environment[]> {
  const [rows] = await db.query<EnvironmentRow[]>(
    `SELECT ${ENV_COLUMNS} FROM eenv_environments ORDER BY sort_order, code`,
  );
  const releases = await listReleases(db);
  const today = parisDate(now);
  return rows.map((row) =>
    toEnvironment(
      row,
      releases.filter((r) => r.envCode === row.code),
      today,
    ),
  );
}

export async function findEnvironmentByCode(
  db: Pool | PoolConnection,
  code: string,
  options: { lock?: boolean; now?: Date } = {},
): Promise<Environment | null> {
  const [rows] = await db.query<EnvironmentRow[]>(
    `SELECT ${ENV_COLUMNS} FROM eenv_environments WHERE code = ?${options.lock ? ' FOR UPDATE' : ''}`,
    [code],
  );
  const row = rows[0];
  if (!row) return null;
  return toEnvironment(row, await listReleases(db, code), parisDate(options.now ?? new Date()));
}
