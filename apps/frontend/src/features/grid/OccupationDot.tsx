import type { Occupation } from '@eenv/shared';
import { useState } from 'react';
import type * as React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { occupationDatesLabel } from './lib/weeks';
import { OccupationList } from './OccupationList';
import { usePulse } from './usePulse';

interface OccupationDotProps {
  /** One occupation, or a cluster of occupations starting within a couple of pixels. */
  occupations: readonly Occupation[];
  /** Start date of the first one, as a percentage of the track width. */
  leftPct: number;
  pulseNonce?: number | undefined;
  onOccupationClick: (occupation: Occupation) => void;
}

const describe = (o: Occupation) =>
  `${o.environment.code} · ${o.title} · ${o.type.label} · ${occupationDatesLabel(o)}`;

/**
 * Occupation too short to read as a block on a quarter, semester or year scale: a 10 px dot
 * in the type colour at its start date. A cluster shows « ×N » and lists its occupations.
 */
export function OccupationDot({
  occupations,
  leftPct,
  pulseNonce,
  onOccupationClick,
}: OccupationDotProps) {
  const [open, setOpen] = useState(false);
  const pulseRef = usePulse<HTMLButtonElement>(pulseNonce);
  const [first] = occupations;
  if (!first) return null;
  // CSS custom properties are not part of React's CSSProperties type.
  const style = {
    '--dot': first.type.colorHex,
    left: `${String(leftPct)}%`,
  } as React.CSSProperties;

  if (occupations.length === 1) {
    return (
      <button
        ref={pulseRef}
        type="button"
        className="eenv-dot"
        style={style}
        data-occupation-id={first.id}
        title={describe(first)}
        aria-label={`${first.title}, ${first.type.label}, ${occupationDatesLabel(first)}`}
        onClick={() => {
          onOccupationClick(first);
        }}
      />
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          ref={pulseRef}
          type="button"
          className="eenv-dot"
          style={style}
          title={occupations.map(describe).join('\n')}
          aria-label={`${String(occupations.length)} campagnes courtes, voir la liste`}
        >
          <span className="eenv-dot-count">×{occupations.length}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" align="start" className="w-72 p-1.5">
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
