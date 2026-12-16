import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EnvRelease } from '@eenv/shared';
import { releaseMarks, releaseOn, releasesOf, vacationSpan } from './envMarks.ts';
import { toDayNumber } from './weeks.ts';

const release = (envCode: string, releaseLabel: string, installedOn: string): EnvRelease => ({
  id: `${envCode}-${releaseLabel}`,
  envCode,
  releaseLabel,
  installedOn,
});

const RELEASES = [
  release('CTPM', '4.46', '2026-11-24'),
  release('PERF', '4.46', '2026-11-30'),
  release('CTPM', '4.45', '2026-08-04'),
];

void describe('vacationSpan', () => {
  void it('includes the end day', () => {
    const span = vacationSpan({ startDate: '2026-12-16', endDate: '2026-12-27' });
    assert.equal(span.end - span.start, 12);
  });
});

void describe('releaseOn', () => {
  const ctpm = releasesOf(RELEASES, 'CTPM');
  void it('keeps the environment and sorts by date', () => {
    assert.deepEqual(
      ctpm.map((r) => r.releaseLabel),
      ['4.45', '4.46'],
    );
  });
  void it('returns the release installed on or before the day', () => {
    assert.equal(releaseOn(ctpm, '2026-08-03'), null);
    assert.equal(releaseOn(ctpm, '2026-08-04')?.releaseLabel, '4.45');
    assert.equal(releaseOn(ctpm, '2026-11-23')?.releaseLabel, '4.45');
    assert.equal(releaseOn(ctpm, '2027-01-10')?.releaseLabel, '4.46');
  });
});

void describe('releaseMarks', () => {
  void it('places only the releases installed inside the window', () => {
    const window = { start: toDayNumber('2026-11-01'), days: 30 };
    const marks = releaseMarks(releasesOf(RELEASES, 'CTPM'), window);
    assert.deepEqual(
      marks.map((m) => [m.release.releaseLabel, Math.round(m.leftPct)]),
      [['4.46', 77]],
    );
  });
});
