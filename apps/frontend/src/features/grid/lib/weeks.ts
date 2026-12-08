/**
 * Week math for the matrix view. Pure functions, no React, no runtime imports: the
 * file runs as-is under `node --test` (type-only imports are stripped).
 *
 * Days are `YYYY-MM-DD` strings or "day numbers" (days since 1970-01-01, UTC). All-day
 * occupations are stored at UTC midnights, so day numbers never shift with the timezone.
 * Weeks start on Monday and are numbered ISO 8601 (S1-S53).
 */
import type { Occupation } from '@eenv/shared';

export const DAYS_PER_WEEK = 7;
const DAY_MS = 86_400_000;
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEK_PARAM = /^(\d{4})-W(\d{2})$/;
const MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

/** Half-open span of days: `start` included, `end` excluded. */
export interface DaySpan {
  start: number;
  end: number;
}

export function isDay(value: string): boolean {
  return DAY_PATTERN.test(value) && fromDayNumber(toDayNumber(value)) === value;
}

export function toDayNumber(day: string): number {
  const match = DAY_PATTERN.exec(day);
  if (!match) throw new RangeError(`Not a YYYY-MM-DD day: ${day}`);
  const [, year, month, date] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(date)) / DAY_MS;
}

export function fromDayNumber(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(day: string, count: number): string {
  return fromDayNumber(toDayNumber(day) + count);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayIndex(day: string): number {
  return (new Date(toDayNumber(day) * DAY_MS).getUTCDay() + 6) % DAYS_PER_WEEK;
}

/** Monday of the week containing `day`. */
export function startOfWeek(day: string): string {
  return addDays(day, -weekdayIndex(day));
}

/** Whole weeks from the week of `a` to the week of `b` (negative when `b` is earlier). */
export function weeksBetween(a: string, b: string): number {
  return (toDayNumber(startOfWeek(b)) - toDayNumber(startOfWeek(a))) / DAYS_PER_WEEK;
}

/** ISO 8601 week-numbering year and week of `day`. */
export function isoWeek(day: string): { year: number; week: number } {
  // The ISO week belongs to the year of its Thursday.
  const thursday = addDays(startOfWeek(day), 3);
  const year = Number(thursday.slice(0, 4));
  const week =
    Math.floor((toDayNumber(thursday) - toDayNumber(`${year}-01-01`)) / DAYS_PER_WEEK) + 1;
  return { year, week };
}

/** "S50". */
export function weekLabel(day: string): string {
  return `S${isoWeek(day).week}`;
}

function dayAndMonth(day: string): { date: number; month: string; year: number } {
  return {
    date: Number(day.slice(8, 10)),
    month: MONTHS[Number(day.slice(5, 7)) - 1] ?? '',
    year: Number(day.slice(0, 4)),
  };
}

/** "7-13 déc.", or "28 déc.-3 janv." when the week spans two months. */
export function weekRangeLabel(day: string): string {
  const monday = startOfWeek(day);
  const first = dayAndMonth(monday);
  const last = dayAndMonth(addDays(monday, DAYS_PER_WEEK - 1));
  return first.month === last.month
    ? `${first.date}-${last.date} ${last.month}`
    : `${first.date} ${first.month}-${last.date} ${last.month}`;
}

/** Title of a window of weeks: "7 déc. 2026 – 28 févr. 2027". */
export function windowTitle(monday: string, weeksCount: number): string {
  const first = dayAndMonth(monday);
  const last = dayAndMonth(addDays(monday, weeksCount * DAYS_PER_WEEK - 1));
  const format = (d: { date: number; month: string; year: number }) =>
    `${String(d.date)} ${d.month} ${String(d.year)}`;
  return `${format(first)} – ${format(last)}`;
}

/** URL form of a week: "2026-W50". */
export function toWeekParam(day: string): string {
  const { year, week } = isoWeek(day);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** Monday of an ISO week given as "2026-W50", or null when invalid. */
export function fromWeekParam(param: string): string | null {
  const match = WEEK_PARAM.exec(param);
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  // Week 1 is the week containing January 4th.
  const monday = addDays(startOfWeek(`${String(year)}-01-04`), (week - 1) * DAYS_PER_WEEK);
  return week >= 1 && isoWeek(monday).year === year && isoWeek(monday).week === week
    ? monday
    : null;
}

/** Today in the browser's timezone, as `YYYY-MM-DD`. */
export function todayDay(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Days covered by an occupation (all-day: stored exclusive end; timed: whole days touched). */
export function occupationSpan(
  occupation: Pick<Occupation, 'startAt' | 'endAt' | 'allDay'>,
): DaySpan {
  const start = toDayNumber(occupation.startAt.slice(0, 10));
  if (occupation.allDay) return { start, end: toDayNumber(occupation.endAt.slice(0, 10)) };
  const endMs = Date.parse(occupation.endAt);
  return { start, end: Math.max(start + 1, Math.ceil(endMs / DAY_MS)) };
}
