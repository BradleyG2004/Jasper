/**
 * Calendar filters and their URL form:
 * ?period=week&envs=FTPM,FORM&types=preparation&q=migration (+ from/to for "custom").
 * Default values are left out of the URL; invalid values are ignored, never fatal.
 */
import type { Occupation } from '@eenv/shared';

export type Period = 'today' | 'week' | 'month' | 'custom';
export type ViewMode = 'grid' | 'month' | 'week';

/** Inclusive `YYYY-MM-DD` days. */
export interface DateRange {
  from: string;
  to: string;
}

export interface CalendarFilters {
  view: ViewMode;
  period: Period;
  /** Only meaningful when `period` is "custom". */
  range: DateRange | null;
  envs: string[];
  types: string[];
  q: string;
}

export const DEFAULT_FILTERS: CalendarFilters = {
  view: 'month',
  period: 'month',
  range: null,
  envs: [],
  types: [],
  q: '',
};

const PERIODS: readonly Period[] = ['today', 'week', 'month', 'custom'];
const VIEWS: readonly ViewMode[] = ['grid', 'month', 'week'];
const ENV_CODE = /^[A-Z0-9_-]{1,32}$/;
const TYPE_CODE = /^[a-z0-9_]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_QUERY_LENGTH = 100;

function codes(raw: string | null, normalise: (s: string) => string, pattern: RegExp): string[] {
  if (raw === null) return [];
  const items = raw
    .split(',')
    .map((item) => normalise(item.trim()))
    .filter((item) => pattern.test(item));
  return [...new Set(items)];
}

function isPeriod(value: string | null): value is Period {
  return PERIODS.some((period) => period === value);
}

function isView(value: string | null): value is ViewMode {
  return VIEWS.some((view) => view === value);
}

function parseRange(params: URLSearchParams): DateRange | null {
  const from = params.get('from');
  const to = params.get('to');
  if (from === null || to === null || !DAY.test(from) || !DAY.test(to) || from > to) return null;
  return { from, to };
}

export function parseFilters(search: string): CalendarFilters {
  const params = new URLSearchParams(search);
  const rawPeriod = params.get('period');
  const range = parseRange(params);
  // "custom" without a valid range falls back to the default period.
  const period = isPeriod(rawPeriod) && (rawPeriod !== 'custom' || range) ? rawPeriod : 'month';
  const rawView = params.get('view');
  return {
    view: isView(rawView) ? rawView : DEFAULT_FILTERS.view,
    period,
    range: period === 'custom' ? range : null,
    envs: codes(params.get('envs'), (s) => s.toUpperCase(), ENV_CODE),
    types: codes(params.get('types'), (s) => s.toLowerCase(), TYPE_CODE),
    q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH),
  };
}

/** Query string (with "?"), or "" when every filter has its default value. */
export function serializeFilters(filters: CalendarFilters): string {
  const entries: [string, string][] = [];
  if (filters.view !== DEFAULT_FILTERS.view) entries.push(['view', filters.view]);
  if (filters.period !== DEFAULT_FILTERS.period) entries.push(['period', filters.period]);
  if (filters.period === 'custom' && filters.range) {
    entries.push(['from', filters.range.from], ['to', filters.range.to]);
  }
  if (filters.envs.length > 0) entries.push(['envs', filters.envs.join(',')]);
  if (filters.types.length > 0) entries.push(['types', filters.types.join(',')]);
  if (filters.q.trim() !== '') entries.push(['q', filters.q.trim()]);
  if (entries.length === 0) return '';
  // Commas stay readable in shared links (envs=FTPM,FORM).
  const encode = (value: string) => encodeURIComponent(value).replace(/%2C/g, ',');
  return `?${entries.map(([key, value]) => `${key}=${encode(value)}`).join('&')}`;
}

/** Number of active criteria, shown as "Filtres (n)". */
export function activeFilterCount(filters: CalendarFilters): number {
  return (
    (filters.period !== DEFAULT_FILTERS.period ? 1 : 0) +
    filters.envs.length +
    filters.types.length +
    (filters.q.trim() !== '' ? 1 : 0)
  );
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
