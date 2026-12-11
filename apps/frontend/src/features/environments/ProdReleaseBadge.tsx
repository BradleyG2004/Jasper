import { PROD_ENV_CODE } from '@eenv/shared/reservations';
import { Link } from 'react-router';
import { useEnvironments } from '@/hooks/useCalendarData';
import { formatDay } from '@/lib/format';

/** Top bar reminder of the production release and the next MEP (from the PROD releases). */
export function ProdReleaseBadge() {
  const environments = useEnvironments();
  const prod = environments.data?.find((e) => e.code === PROD_ENV_CODE);
  if (!prod?.currentRelease && !prod?.nextRelease) return null;
  const { currentRelease, nextRelease } = prod;
  return (
    <Link
      to="/environments"
      className="hidden items-center gap-2 rounded-full bg-fill px-2.5 py-1 text-xs whitespace-nowrap text-label ring-1 ring-separator transition-colors hover:bg-fill-strong lg:flex"
      title="Version P@ de production et prochaine mise en production"
    >
      <span className="rounded-full bg-label px-1.5 py-px text-[10px] font-bold tracking-wide text-surface">
        PROD
      </span>
      {currentRelease && (
        <span className="font-semibold tabular-nums">P@ {currentRelease.releaseLabel}</span>
      )}
      {nextRelease && (
        <span className="text-approved tabular-nums">
          → {nextRelease.releaseLabel} le {formatDay(nextRelease.installedOn)}
        </span>
      )}
    </Link>
  );
}
