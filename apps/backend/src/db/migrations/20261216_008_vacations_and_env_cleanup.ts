import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { planMigCleanup } from '../../modules/environments/migCleanup.js';
import {
  LEGACY_VACATION_TYPE,
  planVacationCleanup,
} from '../../modules/vacations/legacyVacations.js';

const TABLE_OPTIONS = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci';
const DAY_MS = 86_400_000;

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

// Iteration 9 clean-up, run only after its dry-runs were reviewed
// (pnpm dryrun:vacations, pnpm dryrun:mig-envs; see docs/migrations/vacation-cleanup.md).
// 1. Vacations leave the occupation types for their own table. They are shown on the
//    calendar but never make an environment unavailable, like Dérogations, hence the new
//    blocks_availability flag on occupation types.
// 2. PROJ1-6 replace MIG1-9: an MIG without occupation nor request is deleted (releases and
//    deployments cascade), the others are deactivated so their history stays readable.
// The data part is one-way: down() restores the schema only.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`ALTER TABLE eenv_occupation_types
    ADD COLUMN blocks_availability TINYINT(1) NOT NULL DEFAULT 1 AFTER allows_conflict`);
  await knex('eenv_occupation_types')
    .where({ code: 'derogation' })
    .update({ blocks_availability: 0 });

  await knex.raw(`CREATE TABLE eenv_env_vacations (
    id             CHAR(36)     NOT NULL,
    environment_id CHAR(36)     NOT NULL,
    start_on       DATE         NOT NULL,
    end_on         DATE         NOT NULL COMMENT 'inclusive',
    reason         VARCHAR(500) NOT NULL,
    created_by     CHAR(36)     NULL,
    created_at     DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at     DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
                                ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_eenv_env_vacations_period (environment_id, start_on, end_on),
    CONSTRAINT fk_eenv_env_vacations_env FOREIGN KEY (environment_id)
      REFERENCES eenv_environments (id) ON DELETE CASCADE,
    CONSTRAINT fk_eenv_env_vacations_user FOREIGN KEY (created_by)
      REFERENCES eenv_users (id) ON DELETE SET NULL,
    CONSTRAINT ck_eenv_env_vacations_period CHECK (end_on >= start_on)
  ) ${TABLE_OPTIONS}`);

  const vacations = await planVacationCleanup(knex);
  if (vacations.typeExists) {
    if (vacations.convert.length > 0) {
      await knex('eenv_env_vacations').insert(
        vacations.convert.map(({ legacy, reason, createdBy }) => ({
          id: randomUUID(),
          environment_id: legacy.environmentId,
          start_on: isoDay(legacy.startAt),
          // Occupations end on an exclusive instant: the last day is the one before.
          end_on: isoDay(new Date(legacy.endAt.getTime() - DAY_MS)),
          reason,
          created_by: createdBy,
        })),
      );
    }
    const ids = [
      ...vacations.convert.map((c) => c.legacy.occupationId),
      ...vacations.drop.map((l) => l.occupationId),
    ];
    if (ids.length > 0) await knex('eenv_occupations').whereIn('id', ids).del();
    await knex('eenv_occupation_types').where({ code: LEGACY_VACATION_TYPE }).del();
  }

  const migs = await planMigCleanup(knex);
  const doomed = migs.filter((m) => m.fate === 'delete').map((m) => m.id);
  const kept = migs.filter((m) => m.fate === 'deactivate').map((m) => m.id);
  if (doomed.length > 0) await knex('eenv_environments').whereIn('id', doomed).del();
  if (kept.length > 0) await knex('eenv_environments').whereIn('id', kept).update({ is_active: 0 });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('eenv_env_vacations');
  await knex.raw('ALTER TABLE eenv_occupation_types DROP COLUMN blocks_availability');
}
