/**
 * Dashboard figures, computed from plain data (no I/O) so they can be tested without MySQL.
 * Days are calendar days, like the stored all-day occupations, and `today` is the Paris day.
 * The occupancy rate is in calendar days (working days come in iteration 2).
 */
import type {
  CapacityAlert,
  DashboardResponse,
  Environment,
  EnvOccupancy,
  EnvRelease,
  Occupation,
} from '@eenv/shared';
import { capacityLimit, PROD_ENV_CODE } from '@eenv/shared/reservations';

const DAY_MS = 86_400_000;

function dayNumber(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

function dayString(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** [first, last] inclusive day numbers of an occupation (end_at is exclusive). */
export function occupationDays(o: Pick<Occupation, 'startAt' | 'endAt'>): [number, number] {
  const first = Math.floor(Date.parse(o.startAt) / DAY_MS);
  const last = Math.ceil(Date.parse(o.endAt) / DAY_MS) - 1;
  return [first, Math.max(first, last)];
}

/** Number of utilisations on each day of [start, start + days). */
function dailyLoad(occupations: readonly Occupation[], start: number, days: number): number[] {
  const load = Array.from({ length: days }, () => 0);
  for (const o of occupations) {
    const [first, last] = occupationDays(o);
    for (let d = Math.max(first, start); d <= Math.min(last, start + days - 1); d++) {
      load[d - start] = (load[d - start] ?? 0) + 1;
    }
  }
  return load;
}

/** Contiguous runs of days above `limit`. */
function overloadRuns(
  envCode: string,
  load: readonly number[],
  start: number,
  limit: number,
): CapacityAlert[] {
  const alerts: CapacityAlert[] = [];
  let run: CapacityAlert | null = null;
  load.forEach((count, i) => {
    if (count > limit) {
      const day = dayString(start + i);
      if (run) {
        run.to = day;
        run.peak = Math.max(run.peak, count);
      } else {
        run = { envCode, from: day, to: day, peak: count, limit };
        alerts.push(run);
      }
    } else {
      run = null;
    }
  });
  return alerts;
}

export interface DashboardInput {
  today: string;
  days: number;
  horizonDays: number;
  environments: readonly Environment[];
  /** Active occupations overlapping at least [today, today + max(days, horizonDays)). */
  occupations: readonly Occupation[];
  releases: readonly EnvRelease[];
  pendingReservations: number;
}

export function computeDashboard(input: DashboardInput): DashboardResponse {
  const { today, days, horizonDays } = input;
  const start = dayNumber(today);
  const active = input.environments.filter((e) => e.isActive);
  const activeCodes = new Set(active.map((e) => e.code));
  // A deactivated environment's campaigns are kept but no longer shown.
  const occupations = input.occupations.filter((o) => activeCodes.has(o.environment.code));
  // Interventions never block nor count: load, alerts and "in progress" are about utilisations.
  const utilisations = occupations.filter((o) => o.type.category === 'utilisation');
  const byEnv = new Map<string, Occupation[]>();
  for (const o of utilisations) {
    const list = byEnv.get(o.environment.code) ?? [];
    list.push(o);
    byEnv.set(o.environment.code, list);
  }

  const occupancy: EnvOccupancy[] = [];
  const capacityAlerts: CapacityAlert[] = [];
  const freeEnvironments: string[] = [];
  for (const env of active) {
    if (env.code === PROD_ENV_CODE) continue; // not bookable: no occupancy, never "free"
    const items = byEnv.get(env.code) ?? [];
    const load = dailyLoad(items, start, days);
    const occupiedDays = load.filter((n) => n > 0).length;
    const limit = capacityLimit(env);
    occupancy.push({
      envCode: env.code,
      label: env.label,
      occupiedDays,
      rate: days === 0 ? 0 : occupiedDays / days,
      peak: Math.max(0, ...load),
      limit,
      currentRelease: env.currentRelease?.releaseLabel ?? null,
    });
    const horizon = dailyLoad(items, start, horizonDays);
    if (horizon.every((n) => n === 0)) freeEnvironments.push(env.code);
    if (limit !== null) capacityAlerts.push(...overloadRuns(env.code, horizon, start, limit));
  }

  const windowEnd = start + days - 1;
  const inWindow = occupations.filter((o) => {
    const [first, last] = occupationDays(o);
    return first <= windowEnd && last >= start;
  });
  const horizonEnd = dayString(start + horizonDays - 1);
  const prod = input.environments.find((e) => e.code === PROD_ENV_CODE);

  return {
    today,
    days,
    horizonDays,
    activeToday: utilisations.filter((o) => {
      const [first, last] = occupationDays(o);
      return first <= start && last >= start;
    }).length,
    pendingReservations: input.pendingReservations,
    freeEnvironments,
    capacityAlerts,
    upcomingReleases: input.releases.filter(
      (r) => activeCodes.has(r.envCode) && r.installedOn >= today && r.installedOn <= horizonEnd,
    ),
    byCategory: {
      utilisation: inWindow.filter((o) => o.type.category === 'utilisation').length,
      intervention: inWindow.filter((o) => o.type.category === 'intervention').length,
    },
    occupancy,
    overallRate:
      occupancy.length === 0 ? 0 : occupancy.reduce((sum, e) => sum + e.rate, 0) / occupancy.length,
    prodRelease: { current: prod?.currentRelease ?? null, next: prod?.nextRelease ?? null },
  };
}
