/**
 * Time scales of the matrix view: one column per week, month, quarter, semester or year.
 * Pure functions on `YYYY-MM-DD` days (see weeks.ts), runnable as-is under `node --test`.
 */
import {
  addDays,
  DAYS_PER_WEEK,
  startOfWeek,
  toDayNumber,
  weekLabel,
  weekRangeLabel,
} from './weeks.ts';

export type GridScale = 'week' | 'month' | 'quarter' | 'semester' | 'year';

export const GRID_SCALES: readonly GridScale[] = ['week', 'month', 'quarter', 'semester', 'year'];

export const SCALE_LABELS: Record<GridScale, string> = {
  week: 'Semaine',
  month: 'Mois',
  quarter: 'Trimestre',
  semester: 'Semestre',
  year: 'Année',
};

/** Columns shown by default on a wide screen; more are a horizontal scroll away. */
export const DEFAULT_COLUMNS: Record<GridScale, number> = {
  week: 12,
  month: 6,
  quarter: 4,
  semester: 4,
  year: 3,
};

/** Months per period; weeks are counted in days. */
const MONTHS_PER_PERIOD: Record<Exclude<GridScale, 'week'>, number> = {
  month: 1,
  quarter: 3,
  semester: 6,
  year: 12,
};

const MONTH_TITLES = [
  'Janv.',
  'Févr.',
  'Mars',
  'Avr.',
  'Mai',
  'Juin',
  'Juil.',
  'Août',
  'Sept.',
  'Oct.',
  'Nov.',
  'Déc.',
];
const MONTH_SHORT = [
  'janv',
  'févr',
  'mars',
  'avr',
  'mai',
  'juin',
  'juil',
  'août',
  'sept',
  'oct',
  'nov',
  'déc',
];

export function isGridScale(value: unknown): value is GridScale {
  return GRID_SCALES.some((scale) => scale === value);
}

/** Months since year 0: 2026-12 → 2026 × 12 + 11. */
function monthIndex(day: string): number {
  return Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
}

function fromMonthIndex(index: number): string {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
}

/** First day of the period of `scale` containing `day` (Monday for weeks). */
export function startOfPeriod(day: string, scale: GridScale): string {
  if (scale === 'week') return startOfWeek(day);
  const step = MONTHS_PER_PERIOD[scale];
  const index = monthIndex(day);
  return fromMonthIndex(index - (index % step));
}

/** Start of the period `n` periods after the one containing `day` (n may be negative). */
export function addPeriods(day: string, scale: GridScale, n: number): string {
  const start = startOfPeriod(day, scale);
  if (scale === 'week') return addDays(start, n * DAYS_PER_WEEK);
  return fromMonthIndex(monthIndex(start) + n * MONTHS_PER_PERIOD[scale]);
}

/** Whole periods from the period of `a` to the period of `b` (negative when `b` is earlier). */
export function columnsBetween(a: string, b: string, scale: GridScale): number {
  const from = startOfPeriod(a, scale);
  const to = startOfPeriod(b, scale);
  if (scale === 'week') return (toDayNumber(to) - toDayNumber(from)) / DAYS_PER_WEEK;
  return (monthIndex(to) - monthIndex(from)) / MONTHS_PER_PERIOD[scale];
}

/** Column header: "S49" / "2-8 déc.", "Déc. 2026", "T4 2026" / "oct-déc", "S2 2026" / "juil-déc", "2026". */
export function labelForPeriod(day: string, scale: GridScale): { title: string; subtitle: string } {
  const start = startOfPeriod(day, scale);
  const year = start.slice(0, 4);
  const month = Number(start.slice(5, 7)) - 1;
  const range = (months: number) =>
    `${MONTH_SHORT[month] ?? ''}-${MONTH_SHORT[month + months - 1] ?? ''}`;
  switch (scale) {
    case 'week':
      return { title: weekLabel(start), subtitle: weekRangeLabel(start) };
    case 'month':
      return { title: `${MONTH_TITLES[month] ?? ''} ${year}`, subtitle: '' };
    case 'quarter':
      return { title: `T${String(month / 3 + 1)} ${year}`, subtitle: range(3) };
    case 'semester':
      return { title: `S${String(month / 6 + 1)} ${year}`, subtitle: range(6) };
    case 'year':
      return { title: year, subtitle: '' };
  }
}

/** One column of the grid: its first day and its length in days. */
export interface PeriodColumn {
  start: string;
  days: number;
}

/** `count` consecutive periods from the period containing `day`. */
export function periodColumns(day: string, scale: GridScale, count: number): PeriodColumn[] {
  return Array.from({ length: count }, (_, i) => {
    const start = addPeriods(day, scale, i);
    return { start, days: toDayNumber(addPeriods(start, scale, 1)) - toDayNumber(start) };
  });
}

/** True when `day` falls in the period starting on `start`. */
export function periodContains(start: string, scale: GridScale, day: string): boolean {
  return startOfPeriod(day, scale) === startOfPeriod(start, scale);
}
