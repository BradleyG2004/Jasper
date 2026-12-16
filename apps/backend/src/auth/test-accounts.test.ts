import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { openTestDb, skipWithoutDb, wipeAuthTables } from '../testing/db.js';
import { bootstrapTestDemandeur, bootstrapValideurs, TEST_DEMANDEUR_EMAIL } from './bootstrap.js';
import { listTestAccounts, purgeTestAccounts } from './test-accounts.js';

const VALIDEUR = 'jean.dupont@malakoffhumanis.com';

void describe('test accounts purge', { skip: skipWithoutDb }, () => {
  let pool: Pool;

  before(async () => {
    pool = await openTestDb();
  });
  after(async () => {
    await pool.end();
  });
  beforeEach(async () => {
    await wipeAuthTables(pool);
    await bootstrapValideurs(pool, [VALIDEUR]);
    await bootstrapTestDemandeur(pool, 'Premier-mdp-1', undefined);
  });

  const emails = async () => {
    const [rows] = await pool.query<RowDataPacket[]>('SELECT email FROM eenv_users ORDER BY email');
    return rows.map((row) => String(row.email));
  };

  void it('lists only the flagged accounts', async () => {
    const accounts = await listTestAccounts(pool);
    assert.deepEqual(
      accounts.map((a) => a.email),
      [TEST_DEMANDEUR_EMAIL],
    );
  });

  void it('deletes nothing on a dry run', async () => {
    const result = await purgeTestAccounts(pool, false);
    assert.equal(result.accounts.length, 1);
    assert.deepEqual(result.deleted, {});
    assert.deepEqual(await emails(), [TEST_DEMANDEUR_EMAIL, VALIDEUR]);
  });

  void it('deletes the test accounts and keeps the others', async () => {
    const result = await purgeTestAccounts(pool, true);
    assert.equal(result.deleted.eenv_users, 1);
    assert.deepEqual(await emails(), [VALIDEUR]);
  });
});
