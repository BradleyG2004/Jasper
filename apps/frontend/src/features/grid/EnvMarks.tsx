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

/** Row under the header naming the PROD go-lives (MEP) of the window. */
export function MepRow({ meps }: { meps: readonly { release: EnvRelease; leftPct: number }[] }) {
  return (
    <div role="row" className="contents">
      <div role="rowheader" className="eenv-grid-env eenv-mep-head flex items-center px-3">
        <span className="text-[11px] font-semibold text-label-2" title="Mises en production">
          MEP · PROD
        </span>
      </div>
      <div className="eenv-grid-track eenv-mep-track">
        {meps.map(({ release, leftPct }) => (
          <span
            key={release.id}
            role="note"
            className="eenv-mep-label"
            style={{ left: `${String(leftPct)}%` }}
            title={`Mise en production ${release.releaseLabel} le ${formatDay(release.installedOn)}`}
          >
            MEP {release.releaseLabel}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The go-live day drawn through an environment row. */
export function MepLine({ leftPct }: { leftPct: number }) {
  return <span className="eenv-mep-line" style={{ left: `${String(leftPct)}%` }} aria-hidden />;
}
