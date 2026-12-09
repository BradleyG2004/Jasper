// Usage: pnpm --filter backend db:seed   (run db:migrate first)
import { loadConfig } from '../config.js';
import { createKnex } from './knex.js';
import { runDevSeed, SEED_SUMMARY } from './seeds/devSeed.js';

async function main(): Promise<void> {
  const config = loadConfig();
  // The seed wipes occupations and reference data.
  if (config.nodeEnv === 'production')
    throw new Error('db:seed is refused with NODE_ENV=production');
  const knex = createKnex(config.db);
  try {
    await runDevSeed(knex);
    console.log('Seed done:', SEED_SUMMARY);
  } finally {
    await knex.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? `✖ ${err.message}` : err);
  process.exit(1);
});
