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

/** Occupations overlapping the visible range; an empty env selection means "all environments". */
export function useOccupations(range: VisibleRange | null, envCodes: readonly string[]) {
  const env = [...envCodes].sort().join(',');
  return useQuery({
    queryKey: ['occupations', range?.from, range?.to, env],
    queryFn: () => api.occupations({ from: range?.from, to: range?.to, env }),
    enabled: range !== null,
    placeholderData: keepPreviousData,
  });
}
