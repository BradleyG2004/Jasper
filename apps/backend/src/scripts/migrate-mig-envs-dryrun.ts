// Usage: pnpm --filter @eenv/backend dryrun:mig-envs
// Read-only: shows which MIG environments the clean-up migration would delete or deactivate.
import { loadConfig } from '../config.js';
import { createKnex } from '../db/knex.js';
import { planMigCleanup } from '../modules/environments/migCleanup.js';

async function main(): Promise<void> {
  const knex = createKnex(loadConfig().db);
  try {
    const plans = await planMigCleanup(knex);
    console.log('DRY RUN — rien n’est modifié\n');
    if (plans.length === 0) {
      console.log('Aucun environnement MIG en base.');
      return;
    }
    for (const { code, isActive, counts, fate } of plans) {
      const detail = `${String(counts.occupations)} occupation(s), ${String(counts.reservations)} demande(s), ${String(counts.releases)} version(s) P@, ${String(counts.deployments)} déploiement(s)`;
      const action = fate === 'delete' ? 'SUPPRIMÉ' : 'DÉSACTIVÉ (données conservées)';
      console.log(
        `  ${code.padEnd(5)} ${isActive ? 'actif  ' : 'inactif'} · ${detail} → ${action}`,
      );
    }
    const deleted = plans.filter((p) => p.fate === 'delete').length;
    console.log(
      `\n${String(deleted)} suppression(s), ${String(plans.length - deleted)} désactivation(s).`,
    );
  } finally {
    await knex.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? `✖ ${err.message}` : err);
  process.exit(1);
});
