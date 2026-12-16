import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Pool } from 'mysql2/promise';
import { Scrubber } from './scrubber.js';
import { executeTool, type ToolContext } from './tools.js';

/** A pool that must not be reached: the tool has to refuse before querying. */
const UNREACHABLE_POOL = {
  query: () => Promise.reject(new Error('the database must not be queried')),
} as unknown as Pool;

const context: ToolContext = {
  pool: UNREACHABLE_POOL,
  scrubber: new Scrubber(),
  catalog: { environments: [], types: [], teams: [], testTypes: [] },
  today: '2026-12-08',
  role: 'demandeur',
};

void describe('search_occupations date order', () => {
  void it('refuses an end before today when start_date is omitted (never "free" by mistake)', async () => {
    const outcome = await executeTool('search_occupations', { end_date: '2026-12-06' }, context);
    assert.equal(outcome.kind, 'error');
    assert.match(String(outcome.result.error), /fin précède le début/);
  });

  void it('refuses an end before an explicit start', async () => {
    const outcome = await executeTool(
      'search_occupations',
      { start_date: '2026-12-10', end_date: '2026-12-09' },
      context,
    );
    assert.equal(outcome.kind, 'error');
  });
});

void describe('search_occupations environments', () => {
  void it('searches the catalog (active) environments only when none is given', async () => {
    const params: unknown[] = [];
    const pool = {
      query: (_sql: string, values: unknown[]) => {
        params.push(...values);
        return Promise.resolve([[]]);
      },
    } as unknown as Pool;
    const catalog = { environments: [{ code: 'FORM', label: 'Formation' }], types: [] };
    await executeTool('search_occupations', {}, {
      ...context,
      pool,
      catalog,
    } as unknown as ToolContext);
    assert.deepEqual(
      params.find((p) => Array.isArray(p)),
      ['FORM'],
      'a deactivated environment is not in the catalog, so not searched',
    );
  });
});

void describe('draft_create_reservation_request', () => {
  const FORM = {
    id: 'env-form',
    code: 'FORM',
    label: 'Formation',
    description: null,
    isActive: true,
    sortOrder: 40,
    capacityMode: null,
    maxConcurrent: null,
    currentRelease: null,
    nextRelease: null,
  };
  const ARGS = {
    project_name: 'Omega',
    team_name: 'Intégration',
    test_type: 'Recette fonctionnelle',
    start: '2026-12-20',
    end: '2026-12-22',
  };
  /** Only the suggestion queries reach it: FTPM then FORM, nothing occupied. */
  const SUGGESTION_POOL = {
    query: (sql: string) =>
      Promise.resolve([
        sql.includes('FROM eenv_environments') ? [{ code: 'FTPM' }, { code: 'FORM' }] : [],
      ]),
  } as unknown as Pool;
  const withCatalog: ToolContext = {
    ...context,
    catalog: {
      environments: [FORM],
      types: [],
      teams: ['Intégration'],
      testTypes: ['Recette fonctionnelle'],
    },
  };

  void it('drafts the request body that Apply will submit, without touching the database', async () => {
    const outcome = await executeTool(
      'draft_create_reservation_request',
      { ...ARGS, env_code: 'form', note: 'Jeu de données client' },
      withCatalog,
    );
    assert.equal(outcome.kind, 'draft');
    assert.equal(outcome.draft.kind, 'reservation');
    assert.deepEqual(outcome.draft.preview.reservation, {
      projectName: 'Omega',
      teamName: 'Intégration',
      testType: 'Recette fonctionnelle',
      needsPerformance: false,
      envCode: 'FORM',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      note: 'Jeu de données client',
    });
    assert.equal(outcome.draft.preview.after.title, 'Omega — Intégration');
    assert.equal(outcome.draft.preview.summary, 'Demander FORM pour « Omega »');
  });

  void it('refuses a test type or a team outside the lists, naming the valid ones', async () => {
    const outcome = await executeTool(
      'draft_create_reservation_request',
      { ...ARGS, env_code: 'FORM', test_type: 'Tests au hasard' },
      withCatalog,
    );
    assert.equal(outcome.kind, 'error');
    assert.match(String(outcome.result.error), /Recette fonctionnelle/);
  });

  void it('takes the suggested environment when none is given', async () => {
    const outcome = await executeTool('draft_create_reservation_request', ARGS, {
      ...withCatalog,
      pool: SUGGESTION_POOL,
    });
    assert.equal(outcome.kind, 'draft');
    assert.equal(outcome.draft.preview.reservation?.envCode, 'FTPM');
    assert.equal(outcome.draft.preview.summary, 'Demander FTPM (suggéré) pour « Omega »');
  });

  void it('applies the form rules and the known codes', async () => {
    const short = await executeTool(
      'draft_create_reservation_request',
      { ...ARGS, env_code: 'FORM', project_name: 'ab' },
      withCatalog,
    );
    assert.equal(short.result.error, 'Arguments invalides');
    const reversed = await executeTool(
      'draft_create_reservation_request',
      { ...ARGS, env_code: 'FORM', end: '2026-12-01' },
      withCatalog,
    );
    assert.equal(reversed.result.error, 'Arguments invalides');
    const unknown = await executeTool(
      'draft_create_reservation_request',
      { ...ARGS, env_code: 'NOPE' },
      withCatalog,
    );
    assert.deepEqual(unknown.result.unknown_env_codes, ['NOPE']);
  });

  void it('points a valideur to a direct occupation, before any query', async () => {
    const outcome = await executeTool('draft_create_reservation_request', ARGS, {
      ...context,
      role: 'valideur',
    });
    assert.equal(outcome.kind, 'error');
    assert.match(String(outcome.result.error), /draft_create_occupation/);
  });
});
