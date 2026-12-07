import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_FILTERS,
  parseFilters,
  serializeFilters,
  type CalendarFilters,
} from './filterState';

/**
 * Filters initialised from the URL; every change is written back with
 * history.replaceState (no navigation, no extra render), so a link restores the view.
 */
export function useFilterState() {
  const [filters, setFilters] = useState<CalendarFilters>(() =>
    parseFilters(window.location.search),
  );

  useEffect(() => {
    const { pathname, hash } = window.location;
    window.history.replaceState(
      window.history.state,
      '',
      pathname + serializeFilters(filters) + hash,
    );
  }, [filters]);

  const update = useCallback((patch: Partial<CalendarFilters>) => {
    setFilters((previous) => ({ ...previous, ...patch }));
  }, []);

  const reset = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  return { filters, update, reset };
}
