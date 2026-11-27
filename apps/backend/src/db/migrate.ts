// Usage: pnpm --filter backend db:migrate   |   db:rollback
import { loadConfig } from '../config.js';
import { createKnex } from './knex.js';

async function main(): Promise<void> {
  const rollback = process.argv.includes('--rollback');
  const knex = createKnex(loadConfig().db);
  try {
    const [batch, names] = rollback
      ? ((await knex.migrate.rollback()) as [number, string[]])
      : ((await knex.migrate.latest()) as [number, string[]]);
    const verb = rollback ? 'Rolled back' : 'Applied';
    console.log(
      names.length === 0
        ? 'Nothing to do — schema already up to date.'
        : `${verb} batch ${batch}: ${names.join(', ')}`,
    );
  } finally {
    await knex.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? `✖ ${err.message}` : err);
  process.exit(1);
});
