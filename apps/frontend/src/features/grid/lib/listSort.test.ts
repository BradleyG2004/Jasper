import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Occupation } from '@eenv/shared';
import { compareOccupations, situationOf } from './listSort.ts';

const NOW = Date.parse('2026-12-16T10:00:00Z');

function occupation(
  title: string,
  startAt: string,
  endAt: string,
  requesterLabel: string | null,
): Occupation {
  return {
    title,
    startAt: `${startAt}T00:00:00.000Z`,
    endAt: `${endAt}T00:00:00.000Z`,
    requesterLabel,
    requesterUpn: null,
  } as Occupation;
}

const PAST = occupation('past', '2026-12-01', '2026-12-05', 'zoé');
const CURRENT = occupation('current', '2026-12-15', '2026-12-20', null);
const UPCOMING = occupation('upcoming', '2027-01-04', '2027-01-08', 'Équipe TPM');

const sorted = (key: 'requester' | 'situation') =>
  [PAST, UPCOMING, CURRENT].sort((a, b) => compareOccupations(a, b, key, NOW)).map((o) => o.title);

void describe('list sort', () => {
  void it('reads the situation from the dates', () => {
    assert.equal(situationOf(PAST, NOW), 'past');
    assert.equal(situationOf(CURRENT, NOW), 'current');
    assert.equal(situationOf(UPCOMING, NOW), 'upcoming');
  });
  void it('sorts by situation: current, upcoming, past', () => {
    assert.deepEqual(sorted('situation'), ['current', 'upcoming', 'past']);
  });
  void it('sorts by interlocutor, ignoring case and accents, empty last', () => {
    assert.deepEqual(sorted('requester'), ['upcoming', 'past', 'current']);
  });
});
