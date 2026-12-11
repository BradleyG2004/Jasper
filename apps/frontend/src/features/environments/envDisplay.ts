import type { Environment } from '@eenv/shared';

export const ENVIRONMENTS_KEY = ['environments'] as const;
export const RELEASES_KEY = ['env-releases'] as const;

/** `Partagé · 3 max`, `Exclusif`, or `null` when the capacity is not set. */
export function capacityLabel(
  env: Pick<Environment, 'capacityMode' | 'maxConcurrent'>,
): string | null {
  if (env.capacityMode === 'exclusive') return 'Exclusif';
  if (env.capacityMode === 'shared') {
    return env.maxConcurrent === null ? 'Partagé' : `Partagé · ${String(env.maxConcurrent)} max`;
  }
  return null;
}

/** Compact form for the grid's 140 px column: `Excl.`, `≤ 3`, `Partagé`. */
export function capacityShort(
  env: Pick<Environment, 'capacityMode' | 'maxConcurrent'>,
): string | null {
  if (env.capacityMode === 'exclusive') return 'Excl.';
  if (env.capacityMode === 'shared') {
    return env.maxConcurrent === null ? 'Partagé' : `≤ ${String(env.maxConcurrent)}`;
  }
  return null;
}
