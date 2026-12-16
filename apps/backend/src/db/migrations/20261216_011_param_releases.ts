import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { PARAM_RELEASES } from '../reference/paramReleases.js';

// The dev seed is refused in production: this brings the Param planning to every database.
// Only missing (environment, release) pairs are added; dates a valideur changed stay as they
// are, and environments that do not exist are skipped.
export async function up(knex: Knex): Promise<void> {
  const envs: { id: string; code: string }[] = await knex('eenv_environments')
    .whereIn('code', Object.keys(PARAM_RELEASES))
    .select('id', 'code');
  const rows = envs.flatMap((env) =>
    (PARAM_RELEASES[env.code] ?? []).map(([label, installedOn]) => ({
      id: randomUUID(),
      environment_id: env.id,
      release_label: label,
      installed_on: installedOn,
    })),
  );
  if (rows.length > 0) {
    await knex('eenv_env_releases')
      .insert(rows)
      .onConflict(['environment_id', 'release_label'])
      .ignore();
  }
}

// Data only: the rows may have been edited since, so nothing is removed.
export function down(): Promise<void> {
  return Promise.resolve();
}
