import type { Knex } from 'knex';

// Interventions take shades of red so they read apart from utilisations (blue) at a glance.
// All keep at least 4.9:1 contrast with the white block text, and none is the brand red
// (#E2230F, kept for today and selection). Dérogations get the softest, desaturated shade:
// they do not make the environment unavailable.
const COLOURS: [code: string, red: string, previous: string][] = [
  ['preparation', '#B4442F', '#008275'],
  ['derogation', '#A85A52', '#6D4CA7'],
  ['refresh', '#8B1E1E', '#008299'],
  ['version_upgrade', '#7A0F2E', '#D81E88'],
  ['update', '#C0262D', '#5F65E3'],
  ['intervention', '#5C1A14', '#636363'],
];

export async function up(knex: Knex): Promise<void> {
  for (const [code, red] of COLOURS) {
    await knex('eenv_occupation_types').where({ code }).update({ color_hex: red });
  }
}

export async function down(knex: Knex): Promise<void> {
  for (const [code, , previous] of COLOURS) {
    await knex('eenv_occupation_types').where({ code }).update({ color_hex: previous });
  }
}
