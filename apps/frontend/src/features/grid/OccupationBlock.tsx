import type { Occupation } from '@eenv/shared';
import type * as React from 'react';
import { bandTop, occupationDatesLabel, type Placement } from './lib/weeks';
import { TypeIcon } from './TypeIcon';

interface OccupationBlockProps {
  occupation: Occupation;
  placement: Placement;
  band: number;
  onClick: (occupation: Occupation) => void;
}

/** Coloured block spanning the occupation's days on the ruler. */
export function OccupationBlock({ occupation, placement, band, onClick }: OccupationBlockProps) {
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
