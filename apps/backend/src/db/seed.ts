// Usage: pnpm --filter backend db:seed   (run db:migrate first)
import { loadConfig } from '../config.js';
import { createKnex } from './knex.js';
import { runDevSeed, SEED_SUMMARY } from './seeds/devSeed.js';

async function main(): Promise<void> {
  const knex = createKnex(loadConfig().db);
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
