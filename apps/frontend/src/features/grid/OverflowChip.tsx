import type { Occupation } from '@eenv/shared';
import { useState } from 'react';
import type * as React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { bandTop, occupationDatesLabel, type Placement } from './lib/weeks';
import { TypeIcon } from './TypeIcon';
import { usePulse } from './usePulse';

interface OverflowChipProps {
  occupations: readonly Occupation[];
  placement: Placement;
  band: number;
  /** Set when Jasper highlights one of the hidden occupations. */
  pulseNonce?: number | undefined;
  onOccupationClick: (occupation: Occupation) => void;
}

function HiddenItem({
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

/** "+N supplément(s)" for occupations beyond the third layer; the popover lists them all. */
const overflowLabel = (count: number) => `+${String(count)} supplément${count > 1 ? 's' : ''}`;

export function OverflowChip({
  occupations,
  placement,
  band,
  pulseNonce,
  onOccupationClick,
}: OverflowChipProps) {
  const [open, setOpen] = useState(false);
  const pulseRef = usePulse<HTMLButtonElement>(pulseNonce);
  const style: React.CSSProperties = {
    left: `${String(placement.leftPct)}%`,
    width: `${String(placement.widthPct)}%`,
    top: bandTop(band),
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          ref={pulseRef}
          type="button"
          data-overflow-chip
          className="eenv-overflow-chip"
          style={style}
          aria-label={`${String(occupations.length)} campagnes masquées, voir la liste`}
        >
          {overflowLabel(occupations.length)}
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" align="start" className="w-72 p-1.5">
        <p className="px-2 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-label-3 uppercase">
          {occupations.length} occupations masquées
        </p>
        <ul className="flex flex-col">
          {occupations.map((occupation) => (
            <HiddenItem
              key={occupation.id}
              occupation={occupation}
              onPick={(picked) => {
                setOpen(false);
                onOccupationClick(picked);
              }}
            />
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
