import type { Occupation } from '@eenv/shared';
import type * as React from 'react';
import { bandTop, occupationDatesLabel, type Placement } from './lib/weeks';
import { TypeIcon } from './TypeIcon';
import { usePulse } from './usePulse';

interface OccupationBlockProps {
  occupation: Occupation;
  placement: Placement;
  band: number;
  /** Changes each time Jasper highlights this occupation (undefined = not highlighted). */
  pulseNonce?: number | undefined;
  onClick: (occupation: Occupation) => void;
}

/** Coloured block spanning the occupation's days on the ruler. */
export function OccupationBlock({
  occupation,
  placement,
  band,
  pulseNonce,
  onClick,
}: OccupationBlockProps) {
  const pulseRef = usePulse<HTMLButtonElement>(pulseNonce);
  // CSS custom properties are not part of React's CSSProperties type.
  const style = {
    '--block': occupation.type.colorHex,
    left: `${String(placement.leftPct)}%`,
    width: `${String(placement.widthPct)}%`,
    top: bandTop(band),
  } as React.CSSProperties;
  const dates = occupationDatesLabel(occupation);

  return (
    <button
      ref={pulseRef}
      type="button"
      className="eenv-block"
      style={style}
      data-occupation-id={occupation.id}
      data-clipped-start={placement.clippedStart || undefined}
      data-clipped-end={placement.clippedEnd || undefined}
      title={`${occupation.environment.code} · ${occupation.title} · ${occupation.type.label} · ${dates}`}
      aria-label={`${occupation.title}, ${occupation.type.label}, ${dates}`}
      onClick={() => {
        onClick(occupation);
      }}
    >
      {placement.clippedStart && (
        <span className="eenv-block-clip" aria-hidden>
          …
        </span>
      )}
      <TypeIcon code={occupation.type.code} className="size-3 shrink-0" />
      <span className="truncate">{occupation.title}</span>
      {placement.clippedEnd && (
        <span className="eenv-block-clip ml-auto" aria-hidden>
          …
        </span>
      )}
    </button>
  );
}
