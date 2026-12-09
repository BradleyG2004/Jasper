import { Link } from 'react-router';
import type { ReservationRequest } from '@eenv/shared';
import { Badge } from '@/components/ui/badge';
import { formatPeriod } from '@/lib/format';
import { ReservationStatusBadge } from './ReservationStatusBadge';

const createdFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });

/** One request in a list, linking to its detail page. */
export function ReservationRow({
  reservation: r,
  showDemandeur = false,
}: {
  reservation: ReservationRequest;
  showDemandeur?: boolean;
}) {
  return (
    <li>
      <Link
        to={`/reservations/${r.id}`}
        className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-[13px] outline-none hover:bg-fill focus-visible:bg-fill"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-label">
            {r.projectName} — {r.teamName}
          </span>
          <span className="text-label-2">
            {showDemandeur && `${r.demandeur.displayName} · `}
            {formatPeriod({ ...r, allDay: true })} · demandée le{' '}
            {createdFormat.format(new Date(r.createdAt))}
          </span>
        </span>
        <Badge variant="brand">{r.environment.code}</Badge>
        <ReservationStatusBadge status={r.status} />
      </Link>
    </li>
  );
}
