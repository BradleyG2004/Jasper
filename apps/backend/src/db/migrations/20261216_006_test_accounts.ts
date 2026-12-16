import type { Knex } from 'knex';

// Test accounts (e.g. demandeur-test@local.test, created at boot from TEST_DEMANDEUR_PASSWORD)
// are flagged so scripts/purge-test-accounts.ts can remove them before going live.
// No "AFTER <column added in this ALTER>": TiDB rejects it (Unknown column).
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`ALTER TABLE eenv_users
     ADD COLUMN is_test_account   TINYINT(1)   NOT NULL DEFAULT 0 AFTER role,
     ADD COLUMN test_account_note VARCHAR(500) NULL`);
  await knex.raw('CREATE INDEX ix_eenv_users_test_account ON eenv_users (is_test_account)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX ix_eenv_users_test_account ON eenv_users');
  await knex.raw(
    'ALTER TABLE eenv_users DROP COLUMN test_account_note, DROP COLUMN is_test_account',
  );
}
