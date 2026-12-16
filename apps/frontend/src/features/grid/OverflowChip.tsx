import type { Occupation } from '@eenv/shared';
import { useState } from 'react';
import type * as React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { bandTop, type Placement } from './lib/weeks';
import { OccupationList } from './OccupationList';
import { usePulse } from './usePulse';

interface OverflowChipProps {
  occupations: readonly Occupation[];
  placement: Placement;
  band: number;
  /** Set when Jasper highlights one of the hidden occupations. */
  pulseNonce?: number | undefined;
  onOccupationClick: (occupation: Occupation) => void;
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
        <OccupationList
          occupations={occupations}
          onPick={(picked) => {
            setOpen(false);
            onOccupationClick(picked);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
