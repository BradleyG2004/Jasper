import type { Environment, OccupationType } from '@eenv/shared';
import type { CodeOption } from './CodeMultiSelect';
import { envFamilyOf } from './envFamilies';

export function envOptions(environments: readonly Environment[]): CodeOption[] {
  return environments
    .filter((e) => e.isActive)
    .map((e) => ({ code: e.code, label: e.label, group: envFamilyOf(e.code) }));
}

export function typeOptions(types: readonly OccupationType[]): CodeOption[] {
  return types.map((t) => ({ code: t.code, label: t.label, color: t.colorHex }));
}
