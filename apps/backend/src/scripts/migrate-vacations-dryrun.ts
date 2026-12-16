// Usage: pnpm --filter @eenv/backend dryrun:vacations
// Read-only: shows what the vacation clean-up migration would convert, delete and report.
import { loadConfig } from '../config.js';
import { createKnex } from '../db/knex.js';
import { planVacationCleanup } from '../modules/vacations/legacyVacations.js';

const day = (date: Date) => date.toISOString().slice(0, 10);
/** Stored end is exclusive: show the last day. */
const lastDay = (date: Date) => day(new Date(date.getTime() - 1));

async function main(): Promise<void> {
  const knex = createKnex(loadConfig().db);
  try {
    const plan = await planVacationCleanup(knex);
    console.log('DRY RUN — rien n’est modifié\n');
    if (!plan.typeExists) {
      console.log('Le type « vacation » n’existe plus : rien à migrer.');
      return;
    }
    console.log(`À convertir en vacations d’environnement : ${String(plan.convert.length)}`);
    for (const { legacy, reason, createdBy, overlapping } of plan.convert) {
      console.log(
        `  [${legacy.envCode}] ${day(legacy.startAt)} → ${lastDay(legacy.endAt)} · « ${reason} »`,
      );
      console.log(
        `      auteur ${legacy.authorUpn} → ${createdBy === null ? 'aucun compte (created_by vide)' : `compte ${createdBy}`}`,
      );
      for (const o of overlapping) {
        console.log(
          `      ⚠ chevauche « ${o.title} » (${day(o.startAt)} → ${lastDay(o.endAt)}) : conservée`,
        );
      }
    }
    console.log(
      `\nOccupations « vacation » annulées, supprimées sans conversion : ${String(plan.drop.length)}`,
    );
    for (const legacy of plan.drop) {
      console.log(`  [${legacy.envCode}] ${day(legacy.startAt)} · ${legacy.title}`);
    }
    console.log('\nPuis : suppression du type « vacation » de eenv_occupation_types.');
  } finally {
    await knex.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? `✖ ${err.message}` : err);
  process.exit(1);
});
