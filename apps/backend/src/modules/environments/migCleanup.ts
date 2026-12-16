/**
 * PROJ1-6 replace the MIG1-9 environments. An MIG without occupation nor reservation request
 * is deleted (its releases and deployments cascade); one that holds some is deactivated, so
 * its history stays readable. The plan is read-only, shared by the dry-run and the migration.
 */
import type { Knex } from 'knex';

export const MIG_CODE = /^MIG\d+$/;

export interface MigCounts {
  occupations: number;
  reservations: number;
  releases: number;
  deployments: number;
}

export interface MigEnvironmentPlan {
  id: string;
  code: string;
  isActive: boolean;
  counts: MigCounts;
  fate: 'delete' | 'deactivate';
}

/** Deleting would break occupations and requests (no cascade on purpose): keep those envs. */
export function migFate(
  counts: Pick<MigCounts, 'occupations' | 'reservations'>,
): 'delete' | 'deactivate' {
  return counts.occupations === 0 && counts.reservations === 0 ? 'delete' : 'deactivate';
}

/** A table not created yet (dry-run before its migration) counts as empty. */
async function countBy(knex: Knex, table: string, column: string, id: string): Promise<number> {
  if (!(await knex.schema.hasTable(table))) return 0;
  const row = (await knex(table).where(column, id).count({ n: '*' }).first()) as
    { n: number | string } | undefined;
  return Number(row?.n ?? 0);
}

export async function planMigCleanup(knex: Knex): Promise<MigEnvironmentPlan[]> {
  const envs: { id: string; code: string; is_active: number }[] = await knex('eenv_environments')
    .where('code', 'like', 'MIG%')
    .orderBy('sort_order')
    .select('id', 'code', 'is_active');
  const plans: MigEnvironmentPlan[] = [];
  for (const env of envs.filter((e) => MIG_CODE.test(e.code))) {
    const counts: MigCounts = {
      occupations: await countBy(knex, 'eenv_occupations', 'environment_id', env.id),
      reservations: await countBy(knex, 'eenv_reservation_requests', 'environment_id', env.id),
      releases: await countBy(knex, 'eenv_env_releases', 'environment_id', env.id),
      deployments: await countBy(knex, 'eenv_env_app_deployments', 'environment_id', env.id),
    };
    plans.push({
      id: env.id,
      code: env.code,
      isActive: env.is_active === 1,
      counts,
      fate: migFate(counts),
    });
  }
  return plans;
}
