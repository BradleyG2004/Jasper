import type { OccupationCategory, OccupationType } from '@eenv/shared';

export interface TypeGroup {
  category: OccupationCategory;
  label: string;
  types: OccupationType[];
}

const CATEGORIES: { category: OccupationCategory; label: string }[] = [
  { category: 'utilisation', label: 'Utilisations' },
  { category: 'intervention', label: 'Interventions' },
];

/** The catalog's types by category, alphabetical: a new type shows up without code changes. */
export function typeGroups(types: readonly OccupationType[]): TypeGroup[] {
  return CATEGORIES.map(({ category, label }) => ({
    category,
    label,
    types: types
      .filter((type) => type.category === category)
      .sort((a, b) => a.label.localeCompare(b.label, 'fr')),
  })).filter((group) => group.types.length > 0);
}
