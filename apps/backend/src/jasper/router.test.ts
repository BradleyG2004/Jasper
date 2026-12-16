import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Pool } from 'mysql2/promise';
import type { JasperEvent } from '@eenv/shared';
import { LLMError, type GenerateRequest, type LLMEvent, type LLMProvider } from './llm.js';
import { JasperSessionStore, MAX_TOOL_ROUNDS, runJasperTurn, type TurnDeps } from './router.js';

/** Every query returns no rows: empty catalog, nothing to read. */
const EMPTY_POOL = { query: () => Promise.resolve([[]]) } as unknown as Pool;

type Script = (round: number) => LLMEvent[] | Error;

/** Fake provider: records each request and answers according to `script`. */
function fakeProvider(script: Script) {
  const requests: GenerateRequest[] = [];
  const provider: LLMProvider = {
    name: 'fake',
    isConfigured: () => true,
    stream(request) {
      requests.push(request);
      const answer = script(requests.length - 1);
      if (answer instanceof Error) return Promise.reject(answer);
      async function* events() {
        await Promise.resolve();
        yield* answer as LLMEvent[];
      }
      return Promise.resolve({ model: 'fake-model', events: events() });
    },
  };
  return { provider, requests };
}

function deps(provider: LLMProvider, warnings: unknown[] = []): TurnDeps {
  return {
    provider,
    pool: EMPTY_POOL,
    log: () => undefined,
    logger: { warn: (obj: unknown) => void warnings.push(obj) } as TurnDeps['logger'],
    now: () => new Date('2026-12-08T10:00:00Z'),
  };
}

const toolCall = (name: string): LLMEvent[] => [{ type: 'tool_call', call: { name, args: {} } }];
const text = (delta: string): LLMEvent[] => [{ type: 'text', delta }];

void describe('runJasperTurn', () => {
  void it('caps tool rounds: 4 rounds with tools, then one without, never more', async () => {
    const { provider, requests } = fakeProvider(() => toolCall('unknown_tool'));
    const session = new JasperSessionStore().get('session-1');
    const events: JasperEvent[] = [];
    await runJasperTurn(deps(provider), {
      session,
      conversationId: 'c1',
      role: 'demandeur',
      message: 'Boucle infinie ?',
      emit: (event) => void events.push(event),
    });

    assert.equal(requests.length, MAX_TOOL_ROUNDS + 1);
    assert.ok(requests.slice(0, -1).every((r) => r.tools.length > 0));
    assert.deepEqual(requests.at(-1)?.tools, []);
    // The call made despite "no tools" is dropped: the turn ends on a model text answer.
    assert.equal(events.filter((e) => e.type === 'tool_result').length, MAX_TOOL_ROUNDS);
    const turns = session.conversations.get('c1') ?? [];
    assert.deepEqual(
      turns.at(-1)?.parts.map((p) => p.kind),
      ['text'],
    );
    assert.equal(events.at(-1)?.type, 'done');
  });

  void it('rolls the conversation back when the LLM fails mid-turn', async () => {
    let failing = false;
    const { provider } = fakeProvider((round) => {
      if (!failing) return text('Bonjour.');
      return round === 2 ? new LLMError('unavailable', 'saturé', true) : toolCall('unknown_tool');
    });
    const session = new JasperSessionStore().get('session-2');
    const input = {
      session,
      conversationId: 'c1',
      role: 'demandeur' as const,
      emit: () => undefined,
    };

    await runJasperTurn(deps(provider), { ...input, message: 'Premier message' });
    const before = session.conversations.get('c1')?.length;
    assert.equal(before, 2);

    failing = true;
    await assert.rejects(
      runJasperTurn(deps(provider), { ...input, message: 'Second message' }),
      LLMError,
    );
    assert.equal(session.conversations.get('c1')?.length, before);
  });

  void it('reports database failures on the server console, not only to the model', async () => {
    const failingPool = {
      query: (sql: string) =>
        sql.includes('eenv_occupations')
          ? Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:3306'))
          : Promise.resolve([[]]),
    } as unknown as Pool;
    const { provider } = fakeProvider((round) =>
      round === 0
        ? [
            {
              type: 'tool_call',
              call: { name: 'search_occupations', args: { start_date: '2026-12-07' } },
            },
          ]
        : text('Base indisponible.'),
    );
    const warnings: unknown[] = [];
    await runJasperTurn(
      { ...deps(provider, warnings), pool: failingPool },
      {
        session: new JasperSessionStore().get('session-3'),
        conversationId: 'c1',
        role: 'demandeur',
        message: 'FORM ?',
        emit: () => undefined,
      },
    );
    assert.deepEqual(warnings, [
      { tool: 'search_occupations', err: 'connect ECONNREFUSED 127.0.0.1:3306' },
    ]);
  });
});

void describe('reservation draft through a turn', () => {
  void it('streams a reservation draft card from a mocked LLM call', async () => {
    const catalogPool = {
      query: (sql: string) =>
        Promise.resolve([
          sql.includes('FROM eenv_environments')
            ? [
                {
                  id: 'e1',
                  code: 'FORM',
                  label: 'Formation',
                  description: null,
                  is_active: 1,
                  sort_order: 1,
                },
              ]
            : sql.includes('FROM eenv_request_options')
              ? [
                  { id: 'o1', kind: 'team', label: 'Intégration', is_active: 1 },
                  { id: 'o2', kind: 'test_type', label: 'Recette fonctionnelle', is_active: 1 },
                ]
              : [],
        ]),
    } as unknown as Pool;
    const { provider } = fakeProvider((round) =>
      round === 0
        ? [
            {
              type: 'tool_call',
              call: {
                name: 'draft_create_reservation_request',
                args: {
                  project_name: 'Omega',
                  team_name: 'Intégration',
                  test_type: 'Recette fonctionnelle',
                  env_code: 'FORM',
                  start: '2026-12-20',
                  end: '2026-12-22',
                },
              },
            },
          ]
        : text('Brouillon prêt, à valider.'),
    );
    const events: JasperEvent[] = [];
    await runJasperTurn(
      { ...deps(provider), pool: catalogPool },
      {
        session: new JasperSessionStore().get('session-4'),
        conversationId: 'c1',
        role: 'demandeur',
        message: 'Fais une demande de réservation pour FORM du 20 au 22 pour le projet Omega',
        emit: (event) => void events.push(event),
      },
    );
    const draft = events.find((e) => e.type === 'draft_action');
    assert.equal(draft?.type, 'draft_action');
    assert.equal(draft.kind, 'reservation');
    assert.deepEqual(draft.preview.reservation, {
      projectName: 'Omega',
      teamName: 'Intégration',
      testType: 'Recette fonctionnelle',
      needsPerformance: false,
      envCode: 'FORM',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
    });
  });
});
