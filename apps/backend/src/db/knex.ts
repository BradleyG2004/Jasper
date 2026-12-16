import knexFactory, { type Knex } from 'knex';
import type { DbConfig } from '../config.js';
import { tlsOptions, UTC_SESSION } from './pool.js';
import * as init from './migrations/20261127_001_init.js';
import * as auth from './migrations/20261208_002_auth.js';
import * as reservations from './migrations/20261210_003_reservations.js';
import * as csvSource from './migrations/20261210_004_csv_source.js';
import * as pilotage from './migrations/20261211_005_pilotage.js';
import * as testAccounts from './migrations/20261216_006_test_accounts.js';
import * as deployments from './migrations/20261216_007_env_app_deployments.js';
import * as vacationsCleanup from './migrations/20261216_008_vacations_and_env_cleanup.js';
import * as interventionReds from './migrations/20261216_009_intervention_reds.js';
import * as requestOptions from './migrations/20261216_010_request_options.js';
import * as paramReleases from './migrations/20261216_011_param_releases.js';

interface Migration {
  up(knex: Knex): Promise<void>;
  down(knex: Knex): Promise<void>;
}

// Explicit, ordered list: no filesystem scan, works the same under tsx and compiled JS.
const MIGRATIONS: Record<string, Migration> = {
  '20261127_001_init': init,
  '20261208_002_auth': auth,
  '20261210_003_reservations': reservations,
  '20261210_004_csv_source': csvSource,
  '20261211_005_pilotage': pilotage,
  '20261216_006_test_accounts': testAccounts,
  '20261216_007_env_app_deployments': deployments,
  '20261216_008_vacations_and_env_cleanup': vacationsCleanup,
  '20261216_009_intervention_reds': interventionReds,
  '20261216_010_request_options': requestOptions,
  '20261216_011_param_releases': paramReleases,
};

const migrationSource: Knex.MigrationSource<string> = {
  getMigrations: () => Promise.resolve(Object.keys(MIGRATIONS)),
  getMigrationName: (name) => name,
  getMigration: (name) => {
    const migration = MIGRATIONS[name];
    if (!migration) throw new Error(`Unknown migration ${name}`);
    return Promise.resolve(migration);
  },
};

/** Knex is only used for migrations and seeds; the API uses the mysql2 pool directly. */
export function createKnex(db: DbConfig): Knex {
  return knexFactory({
    client: 'mysql2',
    connection: {
      host: db.host,
      port: db.port,
      user: db.user,
      password: db.password,
      database: db.database,
      charset: 'utf8mb4',
      timezone: 'Z',
      ...tlsOptions(db),
    },
    pool: {
      min: 0,
      max: 2,
      afterCreate: (
        conn: { query: (sql: string, cb: (err: Error | null) => void) => void },
        done: (err: Error | null, conn: unknown) => void,
      ) => {
        conn.query(UTC_SESSION, (err) => {
          done(err, conn);
        });
      },
    },
    migrations: { migrationSource, tableName: 'eenv_knex_migrations' },
  });
}
