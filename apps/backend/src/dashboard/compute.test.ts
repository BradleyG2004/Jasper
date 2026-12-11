import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Environment, EnvRelease, Occupation, OccupationCategory } from '@eenv/shared';
import { currentAndNext } from '../modules/environments/environments.repository.js';
import { computeDashboard, occupationDays } from './compute.js';

function env(code: string, overrides: Partial<Environment> = {}): Environment {
  return {
    id: `id-${code}`,
    code,
    label: code,
    description: null,
    isActive: true,
    sortOrder: 0,
    capacityMode: null,
    maxConcurrent: null,
    currentRelease: null,
    nextRelease: null,
    ...overrides,
  };
}

/** All-day occupation on inclusive days [first, last]. */
function occ(
  envCode: string,
  first: string,
  last: string,
  category: OccupationCategory = 'utilisation',
): Occupation {
  const end = new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000).toISOString();
  return {
    id: `${envCode}-${first}-${last}`,
    environment: { id: `id-${envCode}`, code: envCode, label: envCode },
    application: null,
    type: { id: 't', code: category, label: category, category, colorHex: '#000000' },
    startAt: `${first}T00:00:00.000Z`,
    endAt: end,
    allDay: true,
    title: 'x',
    description: null,
    authorUpn: 'a@x',
    requesterUpn: null,
    requesterLabel: null,
    status: 'active',
    reservationRequestId: null,
    createdAt: first,
    updatedAt: first,
  };
}

const release = (envCode: string, label: string, installedOn: string): EnvRelease => ({
  id: `${envCode}-${label}`,
  envCode,
  releaseLabel: label,
  installedOn,
});

const BASE = {
  today: '2026-12-10',
  days: 10,
  horizonDays: 7,
  releases: [],
  pendingReservations: 0,
};

void describe('computeDashboard', () => {
  void it('reads an exclusive end bound as the previous day', () => {
    const [first, last] = occupationDays(occ('A', '2026-12-10', '2026-12-12'));
    assert.equal(last - first, 2);
  });

  void it('counts occupied calendar days, not campaigns, in the occupancy rate', () => {
    const result = computeDashboard({
      ...BASE,
      environments: [env('A'), env('B')],
      occupations: [occ('A', '2026-12-08', '2026-12-11'), occ('A', '2026-12-11', '2026-12-12')],
    });
    const a = result.occupancy.find((o) => o.envCode === 'A');
    assert.deepEqual(
      { days: a?.occupiedDays, rate: a?.rate, peak: a?.peak },
      { days: 3, rate: 0.3, peak: 2 },
      'Dec 10 to 12 inside the window, two campaigns on the 11th',
    );
    assert.equal(result.overallRate, 0.15);
    assert.equal(result.activeToday, 1);
    assert.deepEqual(result.freeEnvironments, ['B']);
  });

  void it('raises capacity alerts only where a limit is set', () => {
    const result = computeDashboard({
      ...BASE,
      environments: [
        env('EXCL', { capacityMode: 'exclusive' }),
        env('SHARED', { capacityMode: 'shared', maxConcurrent: 2 }),
        env('UNSET'),
      ],
      occupations: [
        occ('EXCL', '2026-12-11', '2026-12-13'),
        occ('EXCL', '2026-12-12', '2026-12-14'),
        occ('SHARED', '2026-12-10', '2026-12-20'),
        occ('SHARED', '2026-12-10', '2026-12-20'),
        occ('UNSET', '2026-12-10', '2026-12-11'),
        occ('UNSET', '2026-12-10', '2026-12-11'),
      ],
    });
    assert.deepEqual(result.capacityAlerts, [
      { envCode: 'EXCL', from: '2026-12-12', to: '2026-12-13', peak: 2, limit: 1 },
    ]);
  });

  void it('ignores inactive environments and lists releases within the horizon', () => {
    const result = computeDashboard({
      ...BASE,
      environments: [env('A'), env('OLD', { isActive: false })],
      occupations: [occ('A', '2026-12-01', '2026-12-31', 'intervention')],
      releases: [
        release('A', '4.46', '2026-12-09'),
        release('A', '4.47', '2026-12-16'),
        release('A', '4.48', '2026-12-17'),
      ],
    });
    assert.deepEqual(
      result.occupancy.map((o) => o.envCode),
      ['A'],
    );
    assert.deepEqual(
      result.upcomingReleases.map((r) => r.releaseLabel),
      ['4.47'],
    );
    assert.deepEqual(result.byCategory, { utilisation: 0, intervention: 1 });
  });

  void it('counts utilisations only, hides inactive environments and never frees PROD', () => {
    const result = computeDashboard({
      ...BASE,
      environments: [
        env('A', { capacityMode: 'exclusive' }),
        env('OLD', { isActive: false }),
        env('PROD'),
      ],
      occupations: [
        occ('A', '2026-12-10', '2026-12-11'),
        occ('A', '2026-12-10', '2026-12-11', 'intervention'),
        occ('OLD', '2026-12-10', '2026-12-11'),
      ],
      releases: [release('OLD', '4.47', '2026-12-12'), release('PROD', '4.47', '2026-12-13')],
    });
    assert.equal(result.activeToday, 1, 'the intervention and the inactive env do not count');
    assert.deepEqual(result.capacityAlerts, [], 'an intervention never overloads');
    assert.deepEqual(result.byCategory, { utilisation: 1, intervention: 1 });
    assert.deepEqual(
      result.occupancy.map((o) => o.envCode),
      ['A'],
    );
    assert.deepEqual(result.freeEnvironments, []);
    assert.deepEqual(
      result.upcomingReleases.map((r) => r.envCode),
      ['PROD'],
    );
  });
});

void describe('currentAndNext', () => {
  const releases = [
    release('P', '4.44', '2026-05-30'),
    release('P', '4.45', '2026-10-15'),
    release('P', '4.46', '2027-01-28'),
  ];

  void it('takes the latest installed release and the first planned one', () => {
    const { currentRelease, nextRelease } = currentAndNext(releases, '2026-12-10');
    assert.equal(currentRelease?.releaseLabel, '4.45');
    assert.equal(nextRelease?.releaseLabel, '4.46');
  });

  void it('counts a release installed today as current', () => {
    assert.equal(currentAndNext(releases, '2027-01-28').currentRelease?.releaseLabel, '4.46');
    assert.equal(currentAndNext(releases, '2026-01-01').currentRelease, null);
  });
});
