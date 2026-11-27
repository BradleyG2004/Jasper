import type { OccupationType } from '@eenv/shared';

/** Colour key of occupation types, as in the Calendar.app calendars list. */
export function TypeLegend({ types }: { types: readonly OccupationType[] }) {
  return (
    <ul aria-label="Légende des types" className="flex flex-wrap gap-x-4 gap-y-1.5">
      {types.map((type) => (
        <li key={type.id} className="flex items-center gap-1.5 text-xs text-label-2">
          <span className="size-2.5 rounded-full" style={{ backgroundColor: type.colorHex }} />
          {type.label}
        </li>
      ))}
    </ul>
  );
}
