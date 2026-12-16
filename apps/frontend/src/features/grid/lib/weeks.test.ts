import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  emptyColumns,
  fromWeekParam,
  isDay,
  isoWeek,
  occupationDatesLabel,
  occupationSpan,
  placeSpan,
  rowHeight,
  startOfWeek,
  toDayNumber,
  toWeekParam,
  weekLabel,
  weekRangeLabel,
  weeksBetween,
  windowTitle,
} from './weeks.ts';

const day = (value: string) => toDayNumber(value);

void describe('startOfWeek', () => {
  void it('returns the Monday of the week', () => {
    assert.equal(startOfWeek('2026-12-07'), '2026-12-07'); // Monday
    assert.equal(startOfWeek('2026-12-08'), '2026-12-07'); // Tuesday
    assert.equal(startOfWeek('2026-12-13'), '2026-12-07'); // Sunday
  });

  void it('crosses months and years', () => {
    assert.equal(startOfWeek('2027-01-01'), '2026-12-28');
    assert.equal(startOfWeek('2026-03-01'), '2026-02-23');
  });
});

void describe('weeksBetween', () => {
  void it('counts whole weeks between the weeks of two days', () => {
    assert.equal(weeksBetween('2026-12-07', '2026-12-13'), 0);
    assert.equal(weeksBetween('2026-12-13', '2026-12-14'), 1);
    assert.equal(weeksBetween('2026-12-08', '2027-03-01'), 12);
  });

  void it('crosses the year and goes negative backwards', () => {
    assert.equal(weeksBetween('2026-12-28', '2027-01-04'), 1);
    assert.equal(weeksBetween('2026-12-14', '2026-12-08'), -1);
  });
});

void describe('ISO week labels', () => {
  void it('numbers weeks ISO 8601', () => {
    assert.equal(weekLabel('2026-12-08'), 'S50');
    assert.equal(weekLabel('2026-01-01'), 'S1');
    assert.equal(weekLabel('2027-01-01'), 'S53'); // 2026 has 53 ISO weeks
    assert.deepEqual(isoWeek('2021-01-03'), { year: 2020, week: 53 });
  });

  void it('formats compact French ranges', () => {
    assert.equal(weekRangeLabel('2026-12-09'), '7-13 déc.');
    assert.equal(weekRangeLabel('2026-12-28'), '28 déc.-3 janv.');
    assert.equal(weekRangeLabel('2026-03-04'), '2-8 mars');
  });

  void it('titles a window of weeks', () => {
    assert.equal(windowTitle('2026-12-07', 84), '7 déc. 2026 – 28 févr. 2027');
  });
});

void describe('week URL params', () => {
  void it('round-trips 2026-W50', () => {
    assert.equal(toWeekParam('2026-12-10'), '2026-W50');
    assert.equal(fromWeekParam('2026-W50'), '2026-12-07');
    assert.equal(fromWeekParam('2026-W01'), '2025-12-29');
    assert.equal(fromWeekParam('2026-W53'), '2026-12-28');
  });

  void it('rejects weeks that do not exist or malformed values', () => {
    assert.equal(fromWeekParam('2026-W54'), null);
    assert.equal(fromWeekParam('2027-W53'), null); // 2027 has 52 weeks
    assert.equal(fromWeekParam('2026-W00'), null);
    assert.equal(fromWeekParam('2026-50'), null);
    assert.equal(isDay('2026-02-30'), false);
  });
});

void describe('occupation spans', () => {
  void it('uses the stored exclusive end of all-day occupations', () => {
    const span = occupationSpan({
      startAt: '2026-12-07T00:00:00.000Z',
      endAt: '2026-12-10T00:00:00.000Z',
      allDay: true,
    });
    assert.deepEqual(span, { start: day('2026-12-07'), end: day('2026-12-10') });
  });

  void it('covers every day a timed occupation touches', () => {
    const span = occupationSpan({
      startAt: '2026-12-07T09:00:00.000Z',
      endAt: '2026-12-08T11:30:00.000Z',
      allDay: false,
    });
    assert.deepEqual(span, { start: day('2026-12-07'), end: day('2026-12-09') });
  });

  void it('labels inclusive dates', () => {
    const allDay = { allDay: true, startAt: '2026-12-07T00:00:00.000Z' };
    assert.equal(
      occupationDatesLabel({ ...allDay, endAt: '2026-12-10T00:00:00.000Z' }),
      '07/12/2026 → 09/12/2026',
    );
    assert.equal(
      occupationDatesLabel({ ...allDay, endAt: '2026-12-08T00:00:00.000Z' }),
      '07/12/2026',
    );
  });
});

void describe('placement in the window', () => {
  const window = { start: day('2026-12-07'), days: 14 };

  void it('positions a span on the day ruler', () => {
    const placement = placeSpan({ start: day('2026-12-08'), end: day('2026-12-15') }, window);
    assert.deepEqual(placement, {
      leftPct: (1 / 14) * 100,
      widthPct: (7 / 14) * 100,
      clippedStart: false,
      clippedEnd: false,
    });
  });

  void it('clips spans overflowing the window and flags the cut sides', () => {
    const placement = placeSpan({ start: day('2026-12-01'), end: day('2026-12-31') }, window);
    assert.deepEqual(placement, {
      leftPct: 0,
      widthPct: 100,
      clippedStart: true,
      clippedEnd: true,
    });
  });

  void it('ignores spans outside the window', () => {
    assert.equal(placeSpan({ start: day('2026-12-01'), end: day('2026-12-07') }, window), null);
    assert.equal(placeSpan({ start: day('2026-12-21'), end: day('2026-12-22') }, window), null);
  });

  void it('lists the columns no span touches', () => {
    const spans = [{ start: day('2026-12-16'), end: day('2026-12-17') }];
    const weeks = [
      { start: day('2026-12-07'), end: day('2026-12-14') },
      { start: day('2026-12-14'), end: day('2026-12-21') },
    ];
    const months = [
      { start: day('2026-11-01'), end: day('2026-12-01') },
      { start: day('2026-12-01'), end: day('2027-01-01') },
    ];
    assert.deepEqual(emptyColumns(spans, weeks), [true, false]);
    assert.deepEqual(emptyColumns(spans, months), [true, false]);
  });

  void it('sizes rows as 56 + maxBand x 24 px', () => {
    assert.equal(rowHeight(-1), 56);
    assert.equal(rowHeight(0), 56);
    assert.equal(rowHeight(2), 104);
    assert.equal(rowHeight(3), 128);
  });
});
