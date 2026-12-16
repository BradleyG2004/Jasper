import type { EnvRelease, EnvVacation } from '@eenv/shared';
import type { Placement } from './lib/weeks';
import { formatDay } from '@/lib/format';

/** Hatched band behind the occupations: the environment stays bookable. */
export function VacationBand({
  vacation,
  placement,
}: {
  vacation: EnvVacation;
  placement: Placement;
}) {
  const dates = `du ${formatDay(vacation.startDate)} au ${formatDay(vacation.endDate)}`;
  return (
    <div
      className="eenv-vacation"
      style={{ left: `${String(placement.leftPct)}%`, width: `${String(placement.widthPct)}%` }}
      role="note"
      aria-label={`Vacation ${dates} : ${vacation.reason}`}
    >
      {/* The band lets clicks through to the cells; only its label carries the tooltip. */}
      <span
        className="eenv-vacation-label"
        title={`Vacation ${dates} : ${vacation.reason} (n’empêche pas les demandes)`}
      >
        Vacation
      </span>
    </div>
  );
}

/** P@ release installed that day: a tick and its label on top of the track. */
export function ReleaseMark({ release, leftPct }: { release: EnvRelease; leftPct: number }) {
  return (
    <span
      className="eenv-release-mark"
      style={{ left: `${String(leftPct)}%` }}
      title={`P@ ${release.releaseLabel} installée le ${formatDay(release.installedOn)}`}
    >
      {release.releaseLabel}
    </span>
  );
}
