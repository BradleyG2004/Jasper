import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addPeriods,
  clusterDots,
  columnsBetween,
  DOT_MAX_PX,
  isGridScale,
  labelForPeriod,
  minPxPerDay,
  periodColumns,
  periodContains,
  rendersAsDot,
  startOfPeriod,
} from './scales.ts';

void describe('startOfPeriod', () => {
  void it('finds the first day of each scale', () => {
    const day = '2026-12-16';
    assert.equal(startOfPeriod(day, 'week'), '2026-12-14');
    assert.equal(startOfPeriod(day, 'month'), '2026-12-01');
    assert.equal(startOfPeriod(day, 'quarter'), '2026-10-01');
    assert.equal(startOfPeriod(day, 'semester'), '2026-07-01');
    assert.equal(startOfPeriod(day, 'year'), '2026-01-01');
  });

  void it('keeps a day that already starts its period', () => {
    assert.equal(startOfPeriod('2027-04-01', 'quarter'), '2027-04-01');
    assert.equal(startOfPeriod('2027-06-30', 'semester'), '2027-01-01');
  });
});

void describe('addPeriods', () => {
  void it('moves by one period of each scale', () => {
    assert.equal(addPeriods('2026-12-16', 'week', 1), '2026-12-21');
    assert.equal(addPeriods('2026-12-16', 'month', 1), '2027-01-01');
    assert.equal(addPeriods('2026-12-16', 'quarter', 1), '2027-01-01');
    assert.equal(addPeriods('2026-12-16', 'semester', 1), '2027-01-01');
    assert.equal(addPeriods('2026-12-16', 'year', 1), '2027-01-01');
  });

  void it('goes back across years', () => {
    assert.equal(addPeriods('2027-02-10', 'month', -3), '2026-11-01');
    assert.equal(addPeriods('2027-02-10', 'quarter', -1), '2026-10-01');
    assert.equal(addPeriods('2027-01-04', 'week', -1), '2026-12-28');
  });
});

void describe('columnsBetween', () => {
  void it('counts whole periods, signed', () => {
    assert.equal(columnsBetween('2026-12-16', '2027-01-04', 'week'), 3);
    assert.equal(columnsBetween('2026-12-31', '2027-01-01', 'month'), 1);
    assert.equal(columnsBetween('2027-05-01', '2026-11-30', 'quarter'), -2);
    assert.equal(columnsBetween('2026-01-01', '2026-12-31', 'year'), 0);
  });
});

void describe('labelForPeriod', () => {
  void it('formats each scale like the brief', () => {
    assert.deepEqual(labelForPeriod('2026-12-02', 'week'), {
      title: 'S49',
      subtitle: '30 nov.-6 déc.',
    });
    assert.deepEqual(labelForPeriod('2026-12-16', 'month'), { title: 'Déc. 2026', subtitle: '' });
    assert.deepEqual(labelForPeriod('2026-12-16', 'quarter'), {
      title: 'T4 2026',
      subtitle: 'oct-déc',
    });
    assert.deepEqual(labelForPeriod('2026-12-16', 'semester'), {
      title: 'S2 2026',
      subtitle: 'juil-déc',
    });
    assert.deepEqual(labelForPeriod('2026-12-16', 'year'), { title: '2026', subtitle: '' });
  });
});

void describe('periodColumns', () => {
  void it('lists consecutive periods with their length in days', () => {
    assert.deepEqual(periodColumns('2027-01-15', 'month', 3), [
      { start: '2027-01-01', days: 31 },
      { start: '2027-02-01', days: 28 },
      { start: '2027-03-01', days: 31 },
    ]);
    assert.deepEqual(
      periodColumns('2028-03-01', 'year', 2).map((c) => c.days),
      [366, 365],
    );
    assert.ok(periodColumns('2026-12-16', 'week', 4).every((c) => c.days === 7));
  });
});

void describe('periodContains', () => {
  void it('tells whether a day is in the period', () => {
    assert.equal(periodContains('2026-10-01', 'quarter', '2026-12-31'), true);
    assert.equal(periodContains('2026-10-01', 'quarter', '2027-01-01'), false);
  });
});

void describe('isGridScale', () => {
  void it('accepts the five scales only', () => {
    assert.equal(isGridScale('semester'), true);
    assert.equal(isGridScale('day'), false);
    assert.equal(isGridScale(null), false);
  });
});

void describe('rendersAsDot', () => {
  void it('turns short occupations into dots on wide scales only', () => {
    assert.equal(rendersAsDot(3, 'year'), true);
    assert.equal(rendersAsDot(3, 'quarter'), true);
    assert.equal(rendersAsDot(3, 'week'), false);
    assert.equal(rendersAsDot(3, 'month'), false);
    assert.equal(rendersAsDot(60, 'year'), false);
  });

  void it('switches at 28 px of the narrowest column', () => {
    const limit = DOT_MAX_PX / minPxPerDay('quarter');
    assert.equal(rendersAsDot(Math.floor(limit), 'quarter'), true);
    assert.equal(rendersAsDot(Math.ceil(limit), 'quarter'), false);
  });
});

void describe('clusterDots', () => {
  void it('groups dots within the tolerance, in day order', () => {
    const clusters = clusterDots(
      [
        { item: 'c', day: 20 },
        { item: 'a', day: 10 },
        { item: 'b', day: 12 },
      ],
      2,
    );
    assert.deepEqual(clusters, [
      { day: 10, items: ['a', 'b'] },
      { day: 20, items: ['c'] },
    ]);
  });
});
