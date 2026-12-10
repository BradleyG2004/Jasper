/**
 * Integration tests against a real MySQL database, named in TEST_DB_URL (environment or
 * root .env), e.g. mysql://eenv_app:pw@127.0.0.1:3306/etat_env_mh_test.
 * Without it those tests are skipped. The database name must end in `_test`: the tests
 * wipe the auth tables.
 */
import { config as loadDotenv } from 'dotenv';
import type { Pool } from 'mysql2/promise';
import { ROOT_ENV_FILE, type DbConfig } from '../config.js';
import { createKnex } from '../db/knex.js';
import { createPool } from '../db/pool.js';
import { runDevSeed } from '../db/seeds/devSeed.js';
import type { Email, EmailNotifier } from '../email.js';

loadDotenv({ path: ROOT_ENV_FILE, quiet: true });
const url = process.env.TEST_DB_URL;

/** `skip` option of the integration suites. */
export const skipWithoutDb: string | false =
  url === undefined || url === '' ? 'TEST_DB_URL non défini (voir apps/backend/README.md)' : false;

function testDbConfig(): DbConfig {
  if (!url) throw new Error('TEST_DB_URL is not set');
  const parsed = new URL(url);
  const database = parsed.pathname.slice(1);
  if (!database.endsWith('_test')) {
    throw new Error(`TEST_DB_URL must name a *_test database, got "${database}"`);
  }
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
    connectionLimit: 5,
    ssl: false,
  };
}

/** Migrates the test database to the latest schema and returns a pool on it. */
export async function openTestDb(): Promise<Pool> {
  const config = testDbConfig();
  const knex = createKnex(config);
  try {
    await knex.migrate.latest();
  } finally {
    await knex.destroy();
  }
  return createPool(config);
}

/** Resets reference data, occupations and reservations to the dev seed (accounts are kept). */
export async function seedTestDb(now?: Date): Promise<void> {
  const knex = createKnex(testDbConfig());
  try {
    await runDevSeed(knex, now);
  } finally {
    await knex.destroy();
  }
}

/** Deletes accounts and everything that points at them (reservations and their occupations). */
export async function wipeAuthTables(pool: Pool): Promise<void> {
  await pool.query('DELETE FROM eenv_occupations WHERE reservation_request_id IS NOT NULL');
  for (const table of [
    'eenv_reservation_requests',
    'eenv_role_promotion_requests',
    'eenv_auth_tokens',
    'eenv_sessions',
    'eenv_audit_log',
    'eenv_users',
  ]) {
    await pool.query(`DELETE FROM ${table}`);
  }
}

/** Keeps sent mails; `tokenOf` extracts the token of the last link sent to an address. */
export class MailBox implements EmailNotifier {
  readonly sent: Email[] = [];

  send(email: Email): Promise<void> {
    this.sent.push(email);
    return Promise.resolve();
  }

  tokenOf(to: string): string {
    const mail = this.sent.findLast((m) => m.to === to);
    const token = /token=([A-Za-z0-9_-]{43})/.exec(mail?.text ?? '')?.[1];
    if (!token) throw new Error(`no token mailed to ${to}`);
    return token;
  }
}

/** A clock the tests move by hand. */
export class TestClock {
  constructor(private ms = Date.UTC(2026, 11, 8, 9)) {}

  now = (): Date => new Date(this.ms);

  advance(ms: number): void {
    this.ms += ms;
  }
}
