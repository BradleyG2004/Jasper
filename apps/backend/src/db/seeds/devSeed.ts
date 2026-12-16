import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import type { OccupationCategory } from '@eenv/shared';

const SEED_AUTHOR = 'eenv-seed@malakoffhumanis.com';
const DAY_MS = 86_400_000;

// Display order follows the legacy Excel. FTPM is the canonical code of the Excel's "TST".
const ENVIRONMENTS: { code: string; label: string; description?: string }[] = [
  { code: 'FTPM', label: 'FTPM', description: 'Alias Excel : TST' },
  { code: 'CTPM', label: 'CTPM' },
  { code: 'PERF', label: 'Performance' },
  { code: 'FORM', label: 'Formation' },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ code: `PROJ${n}`, label: `Projet ${n}` })),
  { code: 'PROD', label: 'Production' },
];

const APPLICATIONS = [
  { code: 'PLEIADE-ESRC', trigram: null, label: 'Pléiade ESRC' },
  { code: 'PLEIADE-GD', trigram: 'PGD', label: 'Pléiade GD' },
  { code: 'PLEIADE-GI', trigram: 'PGI', label: 'Pléiade GI' },
];

// Demo catalog versions (CHECKAPP will feed the real ones in a later iteration).
const VERSIONS: Record<string, { label: string; releasedAt: string; deprecated?: boolean }[]> = {
  'PLEIADE-ESRC': [
    { label: '24.4', releasedAt: '2026-03-16', deprecated: true },
    { label: '25.1', releasedAt: '2026-09-14' },
  ],
  'PLEIADE-GD': [
    { label: '8.2', releasedAt: '2026-05-04' },
    { label: '8.3', releasedAt: '2026-10-19' },
    { label: '9.0', releasedAt: '2026-12-07' },
  ],
  'PLEIADE-GI': [
    { label: '3.7', releasedAt: '2026-06-22' },
    { label: '3.8', releasedAt: '2026-11-23' },
  ],
};

// Environments where CHECKENV currently probes the Pléiade applications.
const PLEIADE_ENVIRONMENTS = [
  'FTPM',
  'CTPM',
  'PERF',
  'FORM',
  'PROJ1',
  'PROJ2',
  'PROJ3',
  'PROJ4',
  'PROJ5',
  'PROJ6',
];

// P@ releases per environment, from the Excel (Param, table TAB_versions), TST read as FTPM.
// Reference data, not demo data. Two fixes, to confirm with the environment team:
// - TST lists 4.38 twice (2023-10-30 and 2024-04-08): the later date is kept;
// - PROD 4.46 is dated 2026-01-28, before its 4.43 (2026-01-29): read as 2027-01-28,
//   the next production release (MEP).
const RELEASES: Record<string, [label: string, installedOn: string][]> = {
  FTPM: [
    ['4.35', '2022-09-23'],
    ['LIC 4.35.1', '2023-01-23'],
    ['4.36', '2023-03-21'],
    ['LIC 4.36.1', '2023-06-14'],
    ['4.37', '2023-10-09'],
    ['LIC 4.37.1', '2023-12-11'],
    ['4.38', '2024-04-08'],
    ['LIC 4.38.1', '2024-06-17'],
    ['4.39', '2024-08-21'],
    ['4.40', '2025-01-06'],
    ['4.41', '2025-06-16'],
    ['4.42', '2025-10-13'],
    ['4.43', '2026-02-09'],
    ['4.44', '2026-06-23'],
  ],
  CTPM: [
    ['LIC 4.35.1', '2022-11-30'],
    ['4.36', '2023-03-07'],
    ['LIC 4.36.1', '2023-05-05'],
    ['4.37', '2023-08-07'],
    ['LIC 4.37.1', '2023-11-20'],
    ['4.38', '2024-02-01'],
    ['LIC 4.38.1', '2024-05-13'],
    ['4.39', '2024-07-01'],
    ['4.40', '2024-11-27'],
    ['4.41', '2025-03-18'],
    ['4.42', '2025-07-29'],
    ['4.43', '2025-11-17'],
    ['4.44', '2026-03-30'],
    ['4.45', '2026-08-04'],
    ['4.46', '2026-11-24'],
  ],
  PERF: [
    ['4.42', '2025-07-29'],
    ['4.43', '2025-11-17'],
    ['4.44', '2026-03-30'],
    ['4.45', '2026-07-08'],
    ['4.46', '2026-11-30'],
  ],
  FORM: [
    ['4.39', '2024-11-05'],
    ['4.40', '2025-02-19'],
    ['4.41', '2025-07-21'],
    ['4.42', '2025-10-22'],
    ['4.43', '2026-02-06'],
    ['4.44', '2026-07-01'],
  ],
  PROJ1: [
    ['4.39', '2024-09-02'],
    ['4.40', '2025-01-20'],
    ['4.41', '2025-06-12'],
    ['4.42', '2025-09-08'],
    ['4.43', '2026-02-24'],
    ['4.46', '2026-10-30'],
    ['4.45', '2026-11-03'],
  ],
  PROJ2: [
    ['4.39', '2024-11-06'],
    ['4.40', '2025-02-17'],
    ['4.41', '2025-07-02'],
    ['4.43', '2026-02-24'],
  ],
  PROJ3: [
    ['4.39', '2024-09-02'],
    ['4.40', '2025-01-22'],
    ['4.41', '2025-06-23'],
    ['4.42', '2025-09-15'],
    ['4.44', '2026-09-16'],
    ['4.46', '2026-10-30'],
    ['4.45', '2026-11-05'],
  ],
  PROJ4: [
    ['4.39', '2024-09-02'],
    ['4.40', '2025-01-14'],
    ['4.41', '2025-06-18'],
    ['4.42', '2025-09-30'],
    ['4.43', '2026-01-23'],
    ['4.44', '2026-05-18'],
    ['4.45', '2026-09-04'],
  ],
  PROJ5: [
    ['4.39', '2024-09-02'],
    ['4.40', '2025-01-15'],
    ['4.41', '2025-06-10'],
    ['4.42', '2025-08-21'],
    ['4.43', '2026-01-23'],
    ['4.44', '2026-09-30'],
    ['4.47', '2026-11-19'],
  ],
  PROJ6: [
    ['4.39', '2024-09-02'],
    ['4.40', '2025-01-27'],
    ['4.41', '2025-06-25'],
    ['4.43', '2025-12-11'],
    ['4.44', '2026-05-18'],
  ],
  PROD: [
    ['4.42', '2025-10-09'],
    ['4.43', '2026-01-29'],
    ['4.44', '2026-05-30'],
    ['4.45', '2026-10-15'],
    ['4.46', '2027-01-28'],
  ],
};

// Utilisation in blue, interventions in shades of red (see migration 009); the brand red
// #E2230F stays reserved for today and selection.
const OCCUPATION_TYPES: {
  code: string;
  label: string;
  category: OccupationCategory;
  colorHex: string;
}[] = [
  { code: 'utilisation', label: 'Utilisation', category: 'utilisation', colorHex: '#2964AE' },
  { code: 'preparation', label: 'Préparation', category: 'intervention', colorHex: '#B4442F' },
  { code: 'derogation', label: 'Dérogations', category: 'intervention', colorHex: '#A85A52' },
  { code: 'refresh', label: 'Refresh', category: 'intervention', colorHex: '#8B1E1E' },
  {
    code: 'version_upgrade',
    label: 'Montée de version',
    category: 'intervention',
    colorHex: '#7A0F2E',
  },
  { code: 'update', label: 'MAJ', category: 'intervention', colorHex: '#C0262D' },
  { code: 'intervention', label: 'Intervention', category: 'intervention', colorHex: '#5C1A14' },
];

interface FakeOccupationBase {
  env: string;
  type: string;
  app?: string;
  title: string;
  description?: string;
  requesterUpn?: string;
  requesterLabel?: string;
}

type FakeOccupation = FakeOccupationBase &
  (
    | {
        /** Inclusive day range within the current month (clamped to its length). */
        days: [number, number];
      }
    | {
        /** Inclusive day offsets from Monday of the current week (0 = Monday, 7 = next Monday). */
        weekDays: [number, number];
      }
  );

const FAKE_OCCUPATIONS: FakeOccupation[] = [
  {
    env: 'CTPM',
    type: 'utilisation',
    days: [2, 20],
    title: 'Recette TPM v-janv27 (4.46)',
    requesterLabel: 'Équipe TPM',
    description: 'Campagne de recette de la version 4.46.',
  },
  {
    env: 'PERF',
    type: 'utilisation',
    app: 'PLEIADE-GD',
    days: [9, 13],
    title: 'Tir de charge v-janv (4.46)',
    requesterLabel: 'Équipe Performance',
  },
  {
    env: 'FTPM',
    type: 'preparation',
    days: [3, 4],
    title: 'Préparation v-janv27 (4.46)',
    requesterLabel: 'Équipe env.',
  },
  {
    env: 'CTPM',
    type: 'derogation',
    days: [23, 26],
    title: 'Dérogations v-janv27 (4.46)',
    requesterLabel: 'Équipe env.',
  },
  {
    env: 'PROJ1',
    type: 'utilisation',
    days: [1, 31],
    title: 'Évolution délégation – intermédiation',
    requesterLabel: 'Équipe projet MDD',
  },
  {
    env: 'PROJ4',
    type: 'refresh',
    days: [6, 6],
    title: 'Refresh 4.46',
    requesterLabel: 'Équipe env.',
  },
  { env: 'PROJ6', type: 'update', days: [7, 7], title: 'MAJ 4.46', requesterLabel: 'Équipe env.' },
  {
    env: 'PROJ5',
    type: 'version_upgrade',
    app: 'PLEIADE-GI',
    days: [12, 12],
    title: 'Montée de version 4.46',
    requesterLabel: 'Équipe env.',
  },
  {
    env: 'PROJ2',
    type: 'intervention',
    days: [25, 25],
    title: 'Intervention technique',
    description: 'Opération d’infrastructure planifiée.',
    requesterLabel: 'Équipe env.',
  },
  // Week-relative entries: Jasper demos ask about "this week" / "upcoming" on FORM and PERF.
  {
    env: 'FORM',
    type: 'utilisation',
    app: 'PLEIADE-GD',
    weekDays: [0, 2],
    title: 'Formation Pléiade – nouveaux arrivants',
    description: 'Session animée sur la base de formation srv-form01.mh.local.',
    requesterUpn: 'formateur.demo@malakoffhumanis.com',
    requesterLabel: 'Service formation',
  },
  {
    env: 'FORM',
    type: 'preparation',
    // Overlaps the training on its last day: the plain two-layer stacking case of the grid.
    weekDays: [2, 3],
    title: 'Préparation session formation',
    requesterLabel: 'Équipe env.',
  },
  {
    env: 'PERF',
    type: 'preparation',
    weekDays: [7, 8],
    title: 'Préparation tir de charge v-fév27',
    requesterLabel: 'Équipe Performance',
  },
  // Grid view demo: four CTPM occupations all active on Wednesday of the current week,
  // so the matrix always shows 3 stacked layers plus a "+N" overflow chip.
  {
    env: 'CTPM',
    type: 'refresh',
    weekDays: [1, 3],
    title: 'Refresh base CTPM',
    requesterLabel: 'Équipe env.',
  },
  {
    env: 'CTPM',
    type: 'derogation',
    weekDays: [2, 4],
    title: 'Dérogation batch de nuit',
    requesterLabel: 'Équipe TPM',
  },
  {
    env: 'CTPM',
    type: 'update',
    weekDays: [2, 2],
    title: 'MAJ correctif 4.46.1',
    requesterLabel: 'Équipe env.',
  },
  {
    env: 'CTPM',
    type: 'intervention',
    weekDays: [0, 2],
    title: 'Patch OS serveurs',
    description: 'Redémarrages planifiés.',
    requesterLabel: 'Équipe env.',
  },
];

// Vacations are their own entity (eenv_env_vacations): shown on the grid, never blocking.
const FAKE_VACATIONS: { env: string; days: [number, number]; reason: string }[] = [
  { env: 'FTPM', days: [16, 27], reason: 'Vacations batch v-janv27 (4.46) (DPI)' },
];

// Demo teams of the demandeur form (the test types come with migration 010). Added if
// missing, never wiped: valideurs maintain the list.
const TEAMS = [
  'Équipe TPM',
  'Équipe Performance',
  'Équipe projet MDD',
  'Service formation',
  'DPI',
  'Équipe env.',
  'Intégration',
  'Équipe suivi',
];

// Shown on the calendar without making the environment unavailable for requests.
const NON_BLOCKING_TYPES = new Set(['derogation']);

/** All-day [start, endExclusive) in UTC for an inclusive day range of the current month. */
function monthDayRange([first, last]: [number, number], now: Date): [Date, Date] {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const start = new Date(Date.UTC(year, month, Math.min(first, daysInMonth)));
  const lastDay = new Date(Date.UTC(year, month, Math.min(last, daysInMonth)));
  return [start, new Date(lastDay.getTime() + DAY_MS)];
}

/** All-day [start, endExclusive) in UTC for inclusive day offsets from this week's Monday. */
function weekDayRange([first, last]: [number, number], now: Date): [Date, Date] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const monday = today - ((now.getUTCDay() + 6) % 7) * DAY_MS;
  return [new Date(monday + first * DAY_MS), new Date(monday + (last + 1) * DAY_MS)];
}

async function idsByCode(trx: Knex.Transaction, table: string): Promise<Map<string, string>> {
  const rows = await trx<{ id: string; code: string }>(table).select('id', 'code');
  return new Map(rows.map((r) => [r.code, r.id]));
}

function required(map: Map<string, string>, code: string): string {
  const id = map.get(code);
  if (!id) throw new Error(`Seed references unknown code "${code}"`);
  return id;
}

/**
 * Idempotent dev seed: wipes eenv_* reference, occupation and reservation data, then
 * re-inserts it. Accounts are kept.
 */
export async function runDevSeed(knex: Knex, now = new Date()): Promise<void> {
  await knex.transaction(async (trx) => {
    for (const table of [
      'eenv_env_vacations',
      'eenv_env_app_deployments',
      'eenv_env_releases',
      'eenv_occupations',
      'eenv_reservation_apps',
      'eenv_reservation_requests',
      'eenv_application_versions',
      'eenv_env_applications',
      'eenv_occupation_types',
      'eenv_applications',
      'eenv_environments',
    ]) {
      await trx(table).del();
    }

    await trx('eenv_environments').insert(
      ENVIRONMENTS.map((e, index) => ({
        code: e.code,
        label: e.label,
        description: e.description ?? null,
        sort_order: (index + 1) * 10,
      })),
    );
    await trx('eenv_applications').insert(APPLICATIONS);
    await trx('eenv_occupation_types').insert(
      OCCUPATION_TYPES.map((t) => ({
        code: t.code,
        label: t.label,
        category: t.category,
        color_hex: t.colorHex,
        requires_requester: t.category === 'utilisation',
        allows_conflict: t.category === 'intervention',
        blocks_availability: !NON_BLOCKING_TYPES.has(t.code),
        created_by: SEED_AUTHOR,
      })),
    );

    const envIds = await idsByCode(trx, 'eenv_environments');
    const appIds = await idsByCode(trx, 'eenv_applications');
    const typeIds = await idsByCode(trx, 'eenv_occupation_types');

    await trx('eenv_application_versions').insert(
      Object.entries(VERSIONS).flatMap(([app, versions]) =>
        versions.map((v) => ({
          id: randomUUID(),
          application_id: required(appIds, app),
          version_label: v.label,
          released_at: v.releasedAt,
          is_deprecated: v.deprecated ?? false,
        })),
      ),
    );

    await trx('eenv_env_applications').insert(
      PLEIADE_ENVIRONMENTS.flatMap((env) =>
        APPLICATIONS.map((app) => ({
          environment_id: required(envIds, env),
          application_id: required(appIds, app.code),
        })),
      ),
    );

    await trx('eenv_env_releases').insert(
      Object.entries(RELEASES).flatMap(([env, releases]) =>
        releases.map(([label, installedOn]) => ({
          id: randomUUID(),
          environment_id: required(envIds, env),
          release_label: label,
          installed_on: installedOn,
        })),
      ),
    );

    await trx('eenv_occupations').insert(
      FAKE_OCCUPATIONS.map((o) => {
        const [startAt, endAt] =
          'days' in o ? monthDayRange(o.days, now) : weekDayRange(o.weekDays, now);
        return {
          environment_id: required(envIds, o.env),
          application_id: o.app ? required(appIds, o.app) : null,
          type_id: required(typeIds, o.type),
          start_at: startAt,
          end_at: endAt,
          all_day: true,
          title: o.title,
          description: o.description ?? null,
          author_upn: SEED_AUTHOR,
          requester_upn: o.requesterUpn ?? null,
          requester_label: o.requesterLabel ?? null,
        };
      }),
    );

    await trx('eenv_request_options')
      .insert(
        TEAMS.map((label, index) => ({
          id: randomUUID(),
          kind: 'team',
          label,
          sort_order: (index + 1) * 10,
        })),
      )
      .onConflict(['kind', 'label'])
      .ignore();

    await trx('eenv_env_vacations').insert(
      FAKE_VACATIONS.map((v) => {
        const [start, endExclusive] = monthDayRange(v.days, now);
        return {
          id: randomUUID(),
          environment_id: required(envIds, v.env),
          start_on: start.toISOString().slice(0, 10),
          end_on: new Date(endExclusive.getTime() - DAY_MS).toISOString().slice(0, 10),
          reason: v.reason,
        };
      }),
    );
  });
}

export const SEED_SUMMARY = {
  environments: ENVIRONMENTS.length,
  applications: APPLICATIONS.length,
  applicationVersions: Object.values(VERSIONS).flat().length,
  occupationTypes: OCCUPATION_TYPES.length,
  releases: Object.values(RELEASES).flat().length,
  occupations: FAKE_OCCUPATIONS.length,
  vacations: FAKE_VACATIONS.length,
};
