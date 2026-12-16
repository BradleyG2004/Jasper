import type { Environment, OccupationType } from '@eenv/shared';
import { PROD_ENV_CODE } from '@eenv/shared/reservations';
import type { CodeOption } from './CodeMultiSelect';
import { envFamilyOf } from './envFamilies';

/** Bookable environments: active, never PROD (its go-lives are markers, not a row). */
export function envOptions(environments: readonly Environment[]): CodeOption[] {
  return environments
    .filter((e) => e.isActive && e.code !== PROD_ENV_CODE)
    .map((e) => ({ code: e.code, label: e.label, group: envFamilyOf(e.code) }));
}

export function typeOptions(types: readonly OccupationType[]): CodeOption[] {
  return types.map((t) => ({ code: t.code, label: t.label, color: t.colorHex }));
}
