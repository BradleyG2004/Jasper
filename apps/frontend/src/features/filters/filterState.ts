/**
 * Calendar view and filters, and their URL form:
 * ?view=grid&envs=FTPM,FORM&types=preparation&q=migration
 * The view is always written (shareable); empty filters are left out; invalid values are
 * ignored, never fatal. Links from iteration 2 (?period=...) still open the matching view.
 */
import type { Occupation } from '@eenv/shared';

export type ViewMode = 'grid' | 'month' | 'week';

export interface CalendarFilters {
  view: ViewMode;
  envs: string[];
  types: string[];
  q: string;
}

export const DEFAULT_VIEW: ViewMode = 'grid';

export const DEFAULT_FILTERS: CalendarFilters = {
  view: DEFAULT_VIEW,
  envs: [],
  types: [],
  q: '',
};

const VIEWS: readonly ViewMode[] = ['grid', 'month', 'week'];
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

/** `fallbackView` applies when the URL names no view (stored preference, then the grid). */
export function parseFilters(
  search: string,
  fallbackView: ViewMode = DEFAULT_VIEW,
): CalendarFilters {
  const params = new URLSearchParams(search);
  return {
    view: parseView(params) ?? fallbackView,
    envs: codes(params.get('envs'), (s) => s.toUpperCase(), ENV_CODE),
    types: codes(params.get('types'), (s) => s.toLowerCase(), TYPE_CODE),
    q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH),
  };
}

/** Query string, always starting with the view. */
export function serializeFilters(filters: CalendarFilters): string {
  const entries: [string, string][] = [['view', filters.view]];
  if (filters.envs.length > 0) entries.push(['envs', filters.envs.join(',')]);
  if (filters.types.length > 0) entries.push(['types', filters.types.join(',')]);
  if (filters.q.trim() !== '') entries.push(['q', filters.q.trim()]);
  // Commas stay readable in shared links (envs=FTPM,FORM).
  const encode = (value: string) => encodeURIComponent(value).replace(/%2C/g, ',');
  return `?${entries.map(([key, value]) => `${key}=${encode(value)}`).join('&')}`;
}

/** Filters back to empty; the chosen view is not a filter and stays. */
export function resetFilters(filters: CalendarFilters): CalendarFilters {
  return { ...DEFAULT_FILTERS, view: filters.view };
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
