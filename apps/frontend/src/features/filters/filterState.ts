/**
 * Calendar view and filters, and their URL form:
 * ?view=grid&scale=week&weekStart=2026-W50&envs=FTPM,FORM&types=preparation&q=migration
 * ?view=grid&scale=quarter&start=2026-10-01
 * The view (and, for the grid, its scale and first period) is always written so a link
 * reopens the same window: weeks as `weekStart`, larger periods as their first day in
 * `start`. Empty filters are left out; invalid values are ignored, never fatal.
 * Older links (?period=..., ?view=month or week) open the grid.
 */
import type { Occupation } from '@eenv/shared';
import { isGridScale, startOfPeriod, type GridScale } from '../grid/lib/scales.ts';
import { fromWeekParam, isDay, todayDay, toWeekParam } from '../grid/lib/weeks.ts';

export type ViewMode = 'grid' | 'list';

export interface CalendarFilters {
  view: ViewMode;
  /** Time scale of the grid's columns (the list always works by weeks). */
  scale: GridScale;
  /** First day of the first column: a Monday, or the first day of a month. */
  start: string;
  envs: string[];
  types: string[];
  q: string;
}

export const DEFAULT_VIEW: ViewMode = 'grid';

const EMPTY_FILTERS = { envs: [], types: [], q: '' } satisfies Partial<CalendarFilters>;

const VIEWS: readonly ViewMode[] = ['grid', 'list'];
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

/** View asked by the URL, or null when none; a legacy `period` or month/week view is the grid. */
function parseView(params: URLSearchParams): ViewMode | null {
  const view = params.get('view');
  if (isViewMode(view)) return view;
  return view !== null || params.has('period') ? 'grid' : null;
}

/** First grid period: `start`, `weekStart`, a legacy custom `from`, else today's. */
function parseStart(params: URLSearchParams, scale: GridScale, today: string): string {
  const start = params.get('start') ?? '';
  const week = fromWeekParam(params.get('weekStart') ?? '');
  const legacyFrom = params.get('period') === 'custom' ? (params.get('from') ?? '') : '';
  const day = [start, week ?? '', legacyFrom].find(isDay) ?? today;
  return startOfPeriod(day, scale);
}

/**
 * `fallbackView` / `fallbackScale` apply when the URL names none (stored preferences, then
 * the grid by weeks).
 */
export function parseFilters(
  search: string,
  fallbackView: ViewMode = DEFAULT_VIEW,
  today: string = todayDay(),
  fallbackScale: GridScale = 'week',
): CalendarFilters {
  const params = new URLSearchParams(search);
  const scaleParam = params.get('scale');
  const scale = isGridScale(scaleParam) ? scaleParam : fallbackScale;
  return {
    view: parseView(params) ?? fallbackView,
    scale,
    start: parseStart(params, scale, today),
    envs: codes(params.get('envs'), (s) => s.toUpperCase(), ENV_CODE),
    types: codes(params.get('types'), (s) => s.toLowerCase(), TYPE_CODE),
    q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH),
  };
}

/** Query string, always starting with the view. */
export function serializeFilters(filters: CalendarFilters): string {
  const entries: [string, string][] = [['view', filters.view]];
  const scale = gridScaleOf(filters);
  if (filters.view === 'grid') entries.push(['scale', scale]);
  entries.push(
    scale === 'week' ? ['weekStart', toWeekParam(filters.start)] : ['start', filters.start],
  );
  if (filters.envs.length > 0) entries.push(['envs', filters.envs.join(',')]);
  if (filters.types.length > 0) entries.push(['types', filters.types.join(',')]);
  if (filters.q.trim() !== '') entries.push(['q', filters.q.trim()]);
  // Commas stay readable in shared links (envs=FTPM,FORM).
  const encode = (value: string) => encodeURIComponent(value).replace(/%2C/g, ',');
  return `?${entries.map(([key, value]) => `${key}=${encode(value)}`).join('&')}`;
}

/** Scale actually drawn: the grid's choice; the list always works by weeks. */
export function gridScaleOf(filters: Pick<CalendarFilters, 'view' | 'scale'>): GridScale {
  return filters.view === 'grid' ? filters.scale : 'week';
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
