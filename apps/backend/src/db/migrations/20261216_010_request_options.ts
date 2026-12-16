import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';

const TABLE_OPTIONS = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci';

// Starting catalogue of test types, read from the campaigns of the team's Excel; valideurs
// edit it on /admin/request-options.
const TEST_TYPES = [
  'Recette fonctionnelle',
  'Tests de bout en bout (BeB)',
  'Non-régression (TNR)',
  'Tests de performance',
  'Recette technique',
  'Migration / reprise de données',
  'Formation / démonstration',
  'Autre',
];

// The demandeur form picks its team and its test type from lists (no free text). A request
// keeps the label it was made with: renaming or retiring an option leaves history intact.
// The project name is no longer asked; the test type names the request instead.
// Occupations born from requests become utilisations (they were typed intervention).
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`CREATE TABLE eenv_request_options (
    id         CHAR(36)                    NOT NULL,
    kind       ENUM('team','test_type')    NOT NULL,
    label      VARCHAR(120)                NOT NULL,
    sort_order INT                         NOT NULL DEFAULT 0,
    is_active  TINYINT(1)                  NOT NULL DEFAULT 1,
    created_at DATETIME(6)                 NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_eenv_request_options_label (kind, label)
  ) ${TABLE_OPTIONS}`);
  await knex.raw(`ALTER TABLE eenv_reservation_requests
    ADD COLUMN test_type VARCHAR(120) NULL,
    ADD COLUMN needs_performance TINYINT(1) NOT NULL DEFAULT 0`);

  await knex('eenv_request_options').insert(
    TEST_TYPES.map((label, index) => ({
      id: randomUUID(),
      kind: 'test_type',
      label,
      sort_order: (index + 1) * 10,
    })),
  );
  // A demandeur's request is always an utilisation: so is the occupation it became.
  await knex.raw(`UPDATE eenv_occupations
      SET type_id = (SELECT id FROM eenv_occupation_types WHERE code = 'utilisation')
    WHERE source = 'reservation_request'
      AND EXISTS (SELECT 1 FROM eenv_occupation_types WHERE code = 'utilisation')`);

  // Teams already named in requests stay selectable.
  const teams = (await knex('eenv_reservation_requests')
    .distinct('team_name')
    .orderBy('team_name')) as { team_name: string }[];
  if (teams.length > 0) {
    await knex('eenv_request_options').insert(
      teams.map(({ team_name }, index) => ({
        id: randomUUID(),
        kind: 'team',
        label: team_name.trim(),
        sort_order: (index + 1) * 10,
      })),
    );
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`ALTER TABLE eenv_reservation_requests
    DROP COLUMN test_type, DROP COLUMN needs_performance`);
  await knex.schema.dropTableIfExists('eenv_request_options');
}
