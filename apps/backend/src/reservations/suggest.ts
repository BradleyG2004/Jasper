/**
 * Environment suggestion for a reservation (V1: availability only, not app compatibility).
 * Dérogations and vacations do not make an environment unavailable, so they are not counted.
 * Among active environments with no active occupation overlapping the period, the least
 * loaded over the 30 days after it comes first. When none is free, the least busy during the
 * period is still returned, flagged `free: false`.
 */
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { EnvSuggestion } from '@eenv/shared';
import { PROD_ENV_CODE } from '@eenv/shared/reservations';

const DAY_MS = 86_400_000;
export const LOOKAHEAD_DAYS = 30;
export const MAX_ALTERNATIVES = 3;

/** `end` is exclusive. */
export interface Period {
  start: Date;
  end: Date;
}

export interface BusySpan extends Period {
  envCode: string;
}

/** Whole days from `startDate` to `endDate`, both `YYYY-MM-DD` and inclusive. */
export function dayPeriod(startDate: string, endDate: string): Period {
  return {
    start: new Date(`${startDate}T00:00:00Z`),
    end: new Date(Date.parse(`${endDate}T00:00:00Z`) + DAY_MS),
  };
}

function overlapDays(a: Period, b: Period): number {
  const ms =
    Math.min(a.end.getTime(), b.end.getTime()) - Math.max(a.start.getTime(), b.start.getTime());
  return Math.max(0, ms) / DAY_MS;
}

/** Pure ranking. `envCodes`: active environments in display order (the final tie-break). */
export function rankEnvironments(
  envCodes: readonly string[],
  spans: readonly BusySpan[],
  period: Period,
): EnvSuggestion {
  const after: Period = {
    start: period.end,
    end: new Date(period.end.getTime() + LOOKAHEAD_DAYS * DAY_MS),
  };
  const load = (code: string, window: Period) =>
    spans
      .filter((span) => span.envCode === code)
      .reduce((days, span) => days + overlapDays(span, window), 0);

  const scored = envCodes
    .map((code, order) => ({ code, order, busy: load(code, period), later: load(code, after) }))
    .sort((a, b) => a.busy - b.busy || a.later - b.later || a.order - b.order);
  const free = scored.filter((env) => env.busy === 0);
  const candidates = free.length > 0 ? free : scored;
  return {
    suggested: candidates[0]?.code ?? null,
    alternatives: candidates.slice(1, 1 + MAX_ALTERNATIVES).map((env) => env.code),
    free: free.length > 0,
  };
}

/** Loads active environments (never PROD) and the occupations around `period`, then ranks them. */
export async function suggestEnvironments(
  db: Pool | PoolConnection,
  period: Period,
): Promise<EnvSuggestion> {
  const lookaheadEnd = new Date(period.end.getTime() + LOOKAHEAD_DAYS * DAY_MS);
  const [envs] = await db.query<(RowDataPacket & { code: string })[]>(
    'SELECT code FROM eenv_environments WHERE is_active = 1 AND code <> ? ORDER BY sort_order, code',
    [PROD_ENV_CODE],
  );
  const [spans] = await db.query<
    (RowDataPacket & { code: string; start_at: Date; end_at: Date })[]
  >(
    `SELECT e.code, o.start_at, o.end_at
       FROM eenv_occupations o
       JOIN eenv_environments e ON e.id = o.environment_id
       JOIN eenv_occupation_types t ON t.id = o.type_id
      WHERE o.status = 'active' AND t.blocks_availability = 1
        AND o.start_at < ? AND o.end_at > ?`,
    [lookaheadEnd, period.start],
  );
  return rankEnvironments(
    envs.map((env) => env.code),
    spans.map((span) => ({ envCode: span.code, start: span.start_at, end: span.end_at })),
    period,
  );
}
