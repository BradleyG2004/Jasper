import type { Occupation } from '@eenv/shared';
import { occupationDatesLabel } from './lib/weeks';
import { TypeIcon } from './TypeIcon';

function OccupationItem({
  occupation,
  onPick,
}: {
  occupation: Occupation;
  onPick: (occupation: Occupation) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => {
          onPick(occupation);
        }}
        className="grid w-full grid-cols-[auto_1fr] items-start gap-x-2 rounded-control px-2 py-1.5 text-left outline-none hover:bg-fill focus-visible:ring-4 focus-visible:ring-ring"
      >
        <TypeIcon
          code={occupation.type.code}
          className="mt-0.5 size-3.5"
          style={{ color: occupation.type.colorHex }}
        />
        <span className="min-w-0">
          <span className="block text-[11px] font-semibold text-label-2">
            {occupation.type.label}
          </span>
          <span className="block truncate text-[13px] font-medium text-label">
            {occupation.title}
          </span>
          <span className="block text-[11px] text-label-2 tabular-nums">
            {occupationDatesLabel(occupation)}
            {occupation.requesterLabel !== null && ` · ${occupation.requesterLabel}`}
          </span>
        </span>
      </button>
    </li>
  );
}

/** Occupations of a « +N supplément » chip or a dot cluster: type, title, dates, requester. */
export function OccupationList({
  occupations,
  onPick,
}: {
  occupations: readonly Occupation[];
  onPick: (occupation: Occupation) => void;
}) {
  return (
    <ul className="flex flex-col">
      {occupations.map((occupation) => (
        <OccupationItem key={occupation.id} occupation={occupation} onPick={onPick} />
      ))}
    </ul>
  );
}
