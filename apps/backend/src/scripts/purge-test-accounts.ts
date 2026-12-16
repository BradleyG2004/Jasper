// Usage: pnpm --filter @eenv/backend purge:test-accounts [--execute]
// Production (Render shell): node apps/backend/dist/scripts/purge-test-accounts.js [--execute]
// Dry run by default: lists the is_test_account users and deletes nothing.
import { appendFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { purgeTestAccounts } from '../auth/test-accounts.js';
import { loadConfig } from '../config.js';
import { createPool } from '../db/pool.js';

/** Repository root data/logs/ (gitignored), the same from src/ and dist/. */
const LOG_DIR = fileURLToPath(new URL('../../../../data/logs/', import.meta.url));

async function main(): Promise<void> {
  const execute = process.argv.includes('--execute');
  const startedAt = new Date().toISOString();
  const logFile = `${LOG_DIR}test-cleanup-${startedAt.replace(/[:.]/g, '-')}.log`;
  mkdirSync(LOG_DIR, { recursive: true });
  const log = (line: string) => {
    console.log(line);
    appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);
  };

  const pool = createPool(loadConfig().db);
  try {
    const { accounts, deleted } = await purgeTestAccounts(pool, execute);
    log(`${execute ? 'EXECUTE' : 'DRY RUN'} — ${accounts.length} compte(s) de test`);
    for (const a of accounts) {
      log(`  ${a.email} (${a.displayName}) — ${a.reservations} demande(s) — ${a.note ?? ''}`);
    }
    if (!execute) {
      log('Rien supprimé. Relancer avec --execute pour supprimer ces comptes.');
      return;
    }
    for (const [table, count] of Object.entries(deleted)) log(`  ${table}: ${count} supprimé(s)`);
  } finally {
    await pool.end();
    console.log(`Journal : ${logFile}`);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? `✖ ${err.message}` : err);
  process.exit(1);
});
