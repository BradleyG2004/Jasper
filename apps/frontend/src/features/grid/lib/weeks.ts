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

/** Title of a window of `days` days: "7 déc. 2026 – 28 févr. 2027". */
export function windowTitle(firstDay: string, days: number): string {
  const first = dayAndMonth(firstDay);
  const last = dayAndMonth(addDays(firstDay, days - 1));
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

/** "07/12/2026 → 09/12/2026" (inclusive last day), or a single date for one day. */
export function occupationDatesLabel(
  occupation: Pick<Occupation, 'startAt' | 'endAt' | 'allDay'>,
): string {
  const span = occupationSpan(occupation);
  const format = (dayNumber: number) => {
    const [year, month, date] = fromDayNumber(dayNumber).split('-');
    return `${date ?? ''}/${month ?? ''}/${year ?? ''}`;
  };
  const first = format(span.start);
  const last = format(span.end - 1);
  return first === last ? first : `${first} → ${last}`;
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

// ---------------------------------------------------------------------------
// Placement in the visible window (day precision, like a ruler)
// ---------------------------------------------------------------------------

/** Vertical rhythm of a row: blocks of 20 px every 24 px, 18 px top padding, 56 px minimum. */
export const BLOCK_HEIGHT = 20;
export const BAND_HEIGHT = 24;
export const ROW_PADDING_TOP = 18;
export const MIN_ROW_HEIGHT = 56;

/** Row height for bands 0..maxBand: 56 + maxBand × 24. */
export function rowHeight(maxBand: number): number {
  return MIN_ROW_HEIGHT + Math.max(0, maxBand) * BAND_HEIGHT;
}

/**
 * Layers of blocks per grid row, the same at every scale: the next band holds the
 * "+N supplément" chips, so every row is rowHeight(ROW_LAYERS) high.
 */
export const ROW_LAYERS = 2;
export const GRID_ROW_HEIGHT = MIN_ROW_HEIGHT + ROW_LAYERS * BAND_HEIGHT;

export function bandTop(band: number): number {
  return ROW_PADDING_TOP + band * BAND_HEIGHT;
}

export interface Placement {
  /** Percentages of the track width. */
  leftPct: number;
  widthPct: number;
  /** The occupation starts before / ends after the visible window. */
  clippedStart: boolean;
  clippedEnd: boolean;
}

/** Visible window: `days` days from day number `start`. */
export interface GridWindow {
  start: number;
  days: number;
}

export function overlapsWindow(span: DaySpan, window: GridWindow): boolean {
  return span.start < window.start + window.days && span.end > window.start;
}

/** Horizontal placement of a span, clipped to the window; null when outside it. */
export function placeSpan(span: DaySpan, window: GridWindow): Placement | null {
  if (!overlapsWindow(span, window)) return null;
  const end = window.start + window.days;
  const from = Math.max(span.start, window.start);
  const to = Math.min(span.end, end);
  return {
    leftPct: ((from - window.start) / window.days) * 100,
    widthPct: ((to - from) / window.days) * 100,
    clippedStart: span.start < window.start,
    clippedEnd: span.end > end,
  };
}

/** Per column (week, month...): true when none of the spans touches it. */
export function emptyColumns(spans: readonly DaySpan[], columns: readonly DaySpan[]): boolean[] {
  return columns.map(
    (column) => !spans.some((span) => span.start < column.end && span.end > column.start),
  );
}

// ---------------------------------------------------------------------------
// Stacking: at most 3 layers per row, the rest folded into "+N" groups
// ---------------------------------------------------------------------------

export const MAX_LAYERS = 3;

export interface LayerInput<T> {
  item: T;
  span: DaySpan;
}

export interface LayeredItem<T> {
  item: T;
  /** Span clipped to the window. */
  span: DaySpan;
  layer: number;
}

export interface OverflowGroup<T> {
  items: T[];
  /** Smallest span covering every hidden item of the group (clipped to the window). */
  span: DaySpan;
}

export interface Layers<T> {
  layers: LayeredItem<T>[];
  overflow: OverflowGroup<T>[];
  /** Highest band used: layers 0..2, plus band 3 for "+N" chips. -1 when the row is empty. */
  maxBand: number;
}

function clip(span: DaySpan, window: GridWindow): DaySpan {
  return {
    start: Math.max(span.start, window.start),
    end: Math.min(span.end, window.start + window.days),
  };
}

/** Folds hidden items into groups of mutually overlapping spans. */
function groupOverflow<T>(hidden: readonly LayeredItem<T>[]): OverflowGroup<T>[] {
  const groups: OverflowGroup<T>[] = [];
  for (const { item, span } of hidden) {
    const last = groups.at(-1);
    if (last && span.start < last.span.end) {
      last.items.push(item);
      last.span = { start: last.span.start, end: Math.max(last.span.end, span.end) };
    } else {
      groups.push({ items: [item], span: { ...span } });
    }
  }
  return groups;
}

/**
 * Greedy interval partitioning inside the visible window: items sorted by start (longest
 * first on ties) take the first layer that is free; beyond `maxLayers` they are hidden and
 * grouped by overlapping range for the "+N" chips.
 */
export function computeLayers<T>(
  inputs: readonly LayerInput<T>[],
  window: GridWindow,
  maxLayers = MAX_LAYERS,
): Layers<T> {
  const visible = inputs
    .filter((input) => overlapsWindow(input.span, window))
    .map((input) => ({ item: input.item, span: clip(input.span, window) }))
    .sort((a, b) => a.span.start - b.span.start || b.span.end - a.span.end);

  const layerEnds: number[] = [];
  const layers: LayeredItem<T>[] = [];
  const hidden: LayeredItem<T>[] = [];
  for (const { item, span } of visible) {
    let layer = layerEnds.findIndex((end) => end <= span.start);
    if (layer === -1 && layerEnds.length < maxLayers) layer = layerEnds.length;
    if (layer === -1) {
      hidden.push({ item, span, layer: maxLayers });
      continue;
    }
    layerEnds[layer] = span.end;
    layers.push({ item, span, layer });
  }

  const overflow = groupOverflow(hidden);
  const maxBand = overflow.length > 0 ? maxLayers : layerEnds.length - 1;
  return { layers, overflow, maxBand };
}
