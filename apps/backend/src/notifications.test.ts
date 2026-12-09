import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Pool } from 'mysql2/promise';
import type { ReservationRequest, User } from '@eenv/shared';
import { loggedNotifier } from './email.js';
import { emailHooks } from './notifications.js';

const reservation = {
  id: 'r1',
  demandeur: { id: 'u1', email: 'alice@malakoffhumanis.com', displayName: 'Alice' },
  projectName: 'Projet',
  teamName: 'Équipe',
  environment: { id: 'e1', code: 'FORM', label: 'Formation' },
  startAt: '2030-12-15T00:00:00.000Z',
  endAt: '2030-12-19T00:00:00.000Z',
  status: 'approved',
  decisionReason: null,
} as ReservationRequest;
const decider = { email: 'vera@malakoffhumanis.com', displayName: 'Vera' } as User;

void describe('emailHooks', () => {
  void it('logs a failed mail instead of failing the saved action', async () => {
    const logged: string[] = [];
    const hooks = emailHooks({
      pool: { query: () => Promise.reject(new Error('db down')) } as unknown as Pool,
      notifier: { send: () => Promise.reject(new Error('smtp down')) },
      appBaseUrl: 'http://app.test',
      logger: { error: (_obj: unknown, msg?: string) => logged.push(msg ?? '') },
    });

    await hooks.onReservationDecided(reservation, decider);
    await hooks.onReservationCreated(reservation);
    await hooks.onCatalogChanged({ actor: decider, summary: 'Version 9.0 ajoutée' });

    assert.deepEqual(logged, [
      'onReservationDecided: notification failed',
      'onReservationCreated: notification failed',
      'onCatalogChanged: notification failed',
    ]);
  });
});

void describe('loggedNotifier', () => {
  void it('logs a failed send and resolves', async () => {
    const logged: string[] = [];
    const notifier = loggedNotifier(
      { send: () => Promise.reject(new Error('smtp down')) },
      { error: (_obj: unknown, msg?: string) => logged.push(msg ?? '') },
    );
    await notifier.send({ to: 'a@malakoffhumanis.com', subject: 'Sujet', text: 'Texte' });
    assert.deepEqual(logged, ['mail not sent']);
  });
});
