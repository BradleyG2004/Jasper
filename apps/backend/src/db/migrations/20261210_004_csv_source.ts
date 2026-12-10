import type { Knex } from 'knex';

const SOURCES_V3 = `'ui','jasper','reservation_request'`;

/** Occupations created by a CSV import are traced as such. */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(
    `ALTER TABLE eenv_occupations MODIFY source ENUM(${SOURCES_V3},'csv') NOT NULL DEFAULT 'ui'`,
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`UPDATE eenv_occupations SET source = 'ui' WHERE source = 'csv'`);
  await knex.raw(
    `ALTER TABLE eenv_occupations MODIFY source ENUM(${SOURCES_V3}) NOT NULL DEFAULT 'ui'`,
  );
}
