/**
 * Calendar view and filters, and their URL form:
 * ?view=grid&weekStart=2026-W50&envs=FTPM,FORM&types=preparation&q=migration
 * The view (and, for the grid, its first week) is always written so a link reopens the
 * same window; empty filters are left out; invalid values are ignored, never fatal.
 * Links from iteration 2 (?period=...) still open the matching view.
 */
import type { Occupation } from '@eenv/shared';
import { fromWeekParam, isDay, startOfWeek, todayDay, toWeekParam } from '../grid/lib/weeks';

export type ViewMode = 'grid' | 'list' | 'month' | 'week';

/** Views that read the grid window (`weekStart` + weeks count) rather than FullCalendar's. */
export function usesGridWindow(view: ViewMode): view is 'grid' | 'list' {
  return view === 'grid' || view === 'list';
}

export interface CalendarFilters {
  view: ViewMode;
  /** Monday of the first week shown by the grid. */
  weekStart: string;
  envs: string[];
  types: string[];
  q: string;
}

export const DEFAULT_VIEW: ViewMode = 'grid';

const EMPTY_FILTERS = { envs: [], types: [], q: '' } satisfies Partial<CalendarFilters>;

const VIEWS: readonly ViewMode[] = ['grid', 'list', 'month', 'week'];
/** Iteration 2 period filter → view (the day view is gone; a custom range opens the grid). */
const LEGACY_PERIODS: Record<string, ViewMode> = {
  month: 'month',
  week: 'week',
  today: 'week',
  custom: 'grid',
};
const ENV_CODE = /^[A-Z0-9_-]{1,32}$/;
const TYPE_CODE = /^[a-z0-9_]{1,64}$/;
const MAX_QUERY_LENGTH = 100;

function codes(raw: string | null, normalise: (s: string) => string, pattern: RegExp): string[] {
  if (raw === null) return [];
  const items = raw
    .split(',')
    .map((item) => normalise(item.trim()))
    .filter((item) => pattern.test(item));
  return [...new Set(items)];
}

export function isViewMode(value: unknown): value is ViewMode {
  return VIEWS.some((view) => view === value);
}

/** View asked by the URL (`view`, or a legacy `period`), or null when none. */
function parseView(params: URLSearchParams): ViewMode | null {
  const view = params.get('view');
  if (isViewMode(view)) return view;
  return LEGACY_PERIODS[params.get('period') ?? ''] ?? null;
}

/** First grid week: `weekStart`, or the week of a legacy custom `from`, else this week. */
function parseWeekStart(params: URLSearchParams, today: string): string {
  const fromParam = fromWeekParam(params.get('weekStart') ?? '');
  if (fromParam !== null) return fromParam;
  const legacyFrom = params.get('period') === 'custom' ? (params.get('from') ?? '') : '';
  return startOfWeek(isDay(legacyFrom) ? legacyFrom : today);
}

/** `fallbackView` applies when the URL names no view (stored preference, then the grid). */
export function parseFilters(
  search: string,
  fallbackView: ViewMode = DEFAULT_VIEW,
  today: string = todayDay(),
): CalendarFilters {
  const params = new URLSearchParams(search);
  return {
    view: parseView(params) ?? fallbackView,
    weekStart: parseWeekStart(params, today),
    envs: codes(params.get('envs'), (s) => s.toUpperCase(), ENV_CODE),
    types: codes(params.get('types'), (s) => s.toLowerCase(), TYPE_CODE),
    q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH),
  };
}

/** Query string, always starting with the view. */
export function serializeFilters(filters: CalendarFilters): string {
  const entries: [string, string][] = [['view', filters.view]];
  if (usesGridWindow(filters.view)) {
    entries.push(['weekStart', toWeekParam(filters.weekStart)]);
  }
  if (filters.envs.length > 0) entries.push(['envs', filters.envs.join(',')]);
  if (filters.types.length > 0) entries.push(['types', filters.types.join(',')]);
  if (filters.q.trim() !== '') entries.push(['q', filters.q.trim()]);
  // Commas stay readable in shared links (envs=FTPM,FORM).
  const encode = (value: string) => encodeURIComponent(value).replace(/%2C/g, ',');
  return `?${entries.map(([key, value]) => `${key}=${encode(value)}`).join('&')}`;
}

/** Filters back to empty; the view and the grid window are not filters and stay. */
export function resetFilters(filters: CalendarFilters): CalendarFilters {
  return { ...filters, ...EMPTY_FILTERS };
}

/** Number of active criteria, shown as "Filtres (n)". */
export function activeFilterCount(filters: CalendarFilters): number {
  return filters.envs.length + filters.types.length + (filters.q.trim() !== '' ? 1 : 0);
}

function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** Free-text match on title, description and requester (case and accent insensitive). */
export function matchesQuery(occupation: Occupation, q: string): boolean {
  const needle = normalise(q.trim());
  if (needle === '') return true;
  return [occupation.title, occupation.description, occupation.requesterLabel]
    .filter((field): field is string => field !== null)
    .some((field) => normalise(field).includes(needle));
}
