import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dayPeriod, rankEnvironments, type BusySpan } from './suggest.js';

const ENVS = ['FTPM', 'CTPM', 'PERF', 'FORM', 'PROJ1'];
const PERIOD = dayPeriod('2026-12-15', '2026-12-18');

function busy(envCode: string, startDate: string, endDate: string): BusySpan {
  return { envCode, ...dayPeriod(startDate, endDate) };
}

void describe('dayPeriod', () => {
  void it('covers whole days, end exclusive', () => {
    assert.deepEqual(PERIOD, {
      start: new Date('2026-12-15T00:00:00Z'),
      end: new Date('2026-12-19T00:00:00Z'),
    });
  });
});

void describe('rankEnvironments', () => {
  void it('suggests the first environment in display order when everything is free', () => {
    assert.deepEqual(rankEnvironments(ENVS, [], PERIOD), {
      suggested: 'FTPM',
      alternatives: ['CTPM', 'PERF', 'FORM'],
      free: true,
    });
  });

  void it('skips busy environments and prefers the least loaded over the next 30 days', () => {
    const spans = [
      busy('FTPM', '2026-12-17', '2026-12-17'), // overlaps the period: excluded
      busy('CTPM', '2026-12-19', '2026-12-31'), // 13 days right after
      busy('PERF', '2027-01-10', '2027-01-11'), // 2 days after
      busy('PROJ1', '2026-12-20', '2026-12-20'), // 1 day after
    ];
    assert.deepEqual(rankEnvironments(ENVS, spans, PERIOD), {
      suggested: 'FORM',
      alternatives: ['PROJ1', 'PERF', 'CTPM'],
      free: true,
    });
  });

  void it('only offers free environments as alternatives', () => {
    const spans = ['FTPM', 'CTPM', 'PERF'].map((env) => busy(env, '2026-12-01', '2026-12-31'));
    assert.deepEqual(rankEnvironments(ENVS, spans, PERIOD), {
      suggested: 'FORM',
      alternatives: ['PROJ1'],
      free: true,
    });
  });

  void it('returns the least busy environment when none is free', () => {
    const spans = [
      busy('FTPM', '2026-12-15', '2026-12-18'), // 4 days
      busy('CTPM', '2026-12-18', '2026-12-18'), // 1 day
      busy('PERF', '2026-12-16', '2026-12-17'), // 2 days
    ];
    assert.deepEqual(rankEnvironments(['FTPM', 'CTPM', 'PERF'], spans, PERIOD), {
      suggested: 'CTPM',
      alternatives: ['PERF', 'FTPM'],
      free: false,
    });
  });

  void it('ignores occupations that only touch the period or belong to unknown environments', () => {
    const spans = [
      busy('FTPM', '2026-12-10', '2026-12-14'), // ends where the period starts
      busy('MIG9', '2026-12-15', '2026-12-18'), // inactive / unknown environment
    ];
    assert.equal(rankEnvironments(['FTPM'], spans, PERIOD).free, true);
  });

  void it('has nothing to suggest without environments', () => {
    assert.deepEqual(rankEnvironments([], [], PERIOD), {
      suggested: null,
      alternatives: [],
      free: false,
    });
  });
});
