import type { Occupation } from '@eenv/shared';
import {
  Circle,
  CircleArrowUp,
  Clock,
  Hourglass,
  KeyRound,
  RefreshCw,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type * as React from 'react';
import { bandTop, type Placement } from './lib/weeks';

/** One icon per occupation type; unknown types fall back to a plain circle. */
const TYPE_ICONS: Record<string, LucideIcon> = {
  preparation: KeyRound,
  derogation: Hourglass,
  intervention: Zap,
  vacation: Clock,
  utilisation: Circle,
  refresh: RefreshCw,
  version_upgrade: CircleArrowUp,
  update: Wrench,
};

function formatDay(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-');
  return `${day ?? ''}/${month ?? ''}/${year ?? ''}`;
}

/** Inclusive last day of an all-day occupation (stored with an exclusive end). */
function lastDay(occupation: Occupation): string {
  if (!occupation.allDay) return occupation.endAt;
  const end = new Date(occupation.endAt);
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString();
}

interface OccupationBlockProps {
  occupation: Occupation;
  placement: Placement;
  band: number;
  onClick: (occupation: Occupation) => void;
}

/** Coloured block spanning the occupation's days on the ruler. */
export function OccupationBlock({ occupation, placement, band, onClick }: OccupationBlockProps) {
  const Icon = TYPE_ICONS[occupation.type.code] ?? Circle;
  // CSS custom properties are not part of React's CSSProperties type.
  const style = {
    '--block': occupation.type.colorHex,
    left: `${String(placement.leftPct)}%`,
    width: `${String(placement.widthPct)}%`,
    top: bandTop(band),
  } as React.CSSProperties;
  const dates = `${formatDay(occupation.startAt)} → ${formatDay(lastDay(occupation))}`;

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
      <Icon
        className="size-3 shrink-0"
        aria-hidden
        {...(occupation.type.code === 'utilisation' && { fill: 'currentColor' })}
      />
      <span className="truncate">{occupation.title}</span>
      {placement.clippedEnd && (
        <span className="eenv-block-clip ml-auto" aria-hidden>
          …
        </span>
      )}
    </button>
  );
}
