// What the grid shows around the occupations of an environment: its vacations (never
// blocking) and the P@ release in force over time. Pure, day granularity.
import type { EnvRelease, EnvVacation } from '@eenv/shared';
import { overlapsWindow, toDayNumber, type DaySpan, type GridWindow } from './weeks.ts';

/** Half-open day span of a vacation (its end day is inclusive). */
export function vacationSpan(vacation: Pick<EnvVacation, 'startDate' | 'endDate'>): DaySpan {
  return { start: toDayNumber(vacation.startDate), end: toDayNumber(vacation.endDate) + 1 };
}

/** Releases of one environment, oldest first. */
export function releasesOf(releases: readonly EnvRelease[], envCode: string): EnvRelease[] {
  return releases
    .filter((r) => r.envCode === envCode)
    .sort((a, b) => a.installedOn.localeCompare(b.installedOn));
}

/** Release in force on `day` (the latest installed on or before it), or null. */
export function releaseOn(sorted: readonly EnvRelease[], day: string): EnvRelease | null {
  let current: EnvRelease | null = null;
  for (const release of sorted) {
    if (release.installedOn > day) break;
    current = release;
  }
  return current;
}

/** Releases installed inside the window, as offsets (percent of the track) of their day. */
export function releaseMarks(
  sorted: readonly EnvRelease[],
  window: GridWindow,
): { release: EnvRelease; leftPct: number }[] {
  return sorted.flatMap((release) => {
    const day = toDayNumber(release.installedOn);
    if (!overlapsWindow({ start: day, end: day + 1 }, window)) return [];
    return [{ release, leftPct: ((day - window.start) / window.days) * 100 }];
  });
}
