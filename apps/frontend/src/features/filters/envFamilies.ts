import { PROD_ENV_CODE } from '@eenv/shared/reservations';

// Families mirror the sections of the legacy Excel planning.
// TODO: store the family on eenv_environments instead of deriving it from the code.
export const ENV_FAMILIES = ['Recette', 'Projets', 'Migrations', 'Production'] as const;
export type EnvFamily = (typeof ENV_FAMILIES)[number];

export function envFamilyOf(code: string): EnvFamily {
  if (/^PROJ\d+$/.test(code) || code === 'FORM') return 'Projets';
  if (/^MIG\d+$/.test(code)) return 'Migrations';
  if (code === PROD_ENV_CODE) return 'Production';
  return 'Recette';
}
