// Families mirror the sections of the legacy Excel planning. PROD is not one: it is never
// booked, the calendar only shows its go-lives (MEP) as markers.
// TODO: store the family on eenv_environments instead of deriving it from the code.
export const ENV_FAMILIES = ['Recette', 'Projets'] as const;
export type EnvFamily = (typeof ENV_FAMILIES)[number];

export function envFamilyOf(code: string): EnvFamily {
  if (/^PROJ\d+$/.test(code) || code === 'FORM') return 'Projets';
  return 'Recette';
}
