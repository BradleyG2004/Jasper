import { useCallback, useEffect, useState } from 'react';
import {
  readStoredScale,
  readStoredView,
  storeScale,
  storeView,
} from '@/features/grid/viewPreference';
import {
  DEFAULT_VIEW,
  parseFilters,
  resetFilters,
  serializeFilters,
  type CalendarFilters,
} from './filterState';

/**
 * View and filters initialised from the URL (then the stored view and scale preferences);
 * every change is written back with history.replaceState (no navigation, no extra render)
 * and the view and grid scale are remembered in localStorage.
 */
export function useFilterState() {
  const [filters, setFilters] = useState<CalendarFilters>(() =>
    parseFilters(
      window.location.search,
      readStoredView() ?? DEFAULT_VIEW,
      undefined,
      readStoredScale() ?? 'week',
    ),
  );

  useEffect(() => {
    const { pathname, hash } = window.location;
    window.history.replaceState(
      window.history.state,
      '',
      pathname + serializeFilters(filters) + hash,
    );
  }, [filters]);

  useEffect(() => {
    storeView(filters.view);
  }, [filters.view]);

  useEffect(() => {
    storeScale(filters.scale);
  }, [filters.scale]);

  const update = useCallback((patch: Partial<CalendarFilters>) => {
    setFilters((previous) => ({ ...previous, ...patch }));
  }, []);

  const reset = useCallback(() => {
    setFilters(resetFilters);
  }, []);

  return { filters, update, reset };
}
