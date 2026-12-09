import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { matchesFilters, type ReservationFilters } from './reservationFilters.ts';

// Days 15 to 18 December: endAt is 00:00Z on the 19th.
const r = {
  demandeur: { id: 'u1', email: 'alice.martin@malakoffhumanis.com', displayName: 'Alice Martin' },
  environment: { id: 'e1', code: 'FORM', label: 'Formation' },
  startAt: '2030-12-15T00:00:00.000Z',
  endAt: '2030-12-19T00:00:00.000Z',
};
const none: ReservationFilters = { env: '', demandeur: '', from: '', to: '' };
const match = (f: Partial<ReservationFilters>) => matchesFilters(r, { ...none, ...f });

void describe('matchesFilters', () => {
  void it('keeps a request overlapping the period, boundary days included', () => {
    assert.equal(match({ from: '2030-12-18' }), true); // last day
    assert.equal(match({ from: '2030-12-19' }), false); // day after the end
    assert.equal(match({ to: '2030-12-15' }), true); // first day
    assert.equal(match({ to: '2030-12-14' }), false);
  });

  void it('filters by environment and by demandeur name or email, case-insensitive', () => {
    assert.equal(match({ env: 'FORM', demandeur: ' MARTIN ' }), true);
    assert.equal(match({ demandeur: 'alice.martin@' }), true);
    assert.equal(match({ env: 'PERF' }), false);
    assert.equal(match({ demandeur: 'bob' }), false);
  });
});
