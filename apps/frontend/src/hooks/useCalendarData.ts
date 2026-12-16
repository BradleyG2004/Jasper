import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface VisibleRange {
  from: string;
  to: string;
}

export function useEnvironments() {
  return useQuery({ queryKey: ['environments'], queryFn: api.environments });
}

export function useOccupationTypes() {
  return useQuery({ queryKey: ['occupation-types'], queryFn: api.occupationTypes });
}

const csv = (codes: readonly string[]) => [...codes].sort().join(',');

/** Occupations overlapping the visible range; an empty selection means "all". */
export function useOccupations(
  range: VisibleRange | null,
  envCodes: readonly string[],
  typeCodes: readonly string[] = [],
) {
  const env = csv(envCodes);
  const type = csv(typeCodes);
  return useQuery({
    queryKey: ['occupations', range?.from, range?.to, env, type],
    queryFn: () => api.occupations({ from: range?.from, to: range?.to, env, type }),
    enabled: range !== null,
    placeholderData: keepPreviousData,
  });
}

/** Vacations touching [from, to] (`YYYY-MM-DD`, inclusive): shown, never blocking. */
export function useVacations(range: { from: string; to: string }) {
  return useQuery({
    queryKey: ['env-vacations', range.from, range.to],
    queryFn: () => api.vacations(range),
    placeholderData: keepPreviousData,
  });
}

/** Every P@ release of every environment: the grid tells which one was in force when. */
export function useReleases() {
  return useQuery({ queryKey: ['env-releases'], queryFn: api.releases });
}
