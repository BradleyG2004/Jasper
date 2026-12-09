import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api } from '@/lib/api';
import { formatPeriod } from '@/lib/format';
import { reservationListKey } from './reservationKeys';
import { ReservationStatusBadge } from './ReservationStatusBadge';

const createdFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });

/** The signed-in user's requests, newest first. */
export function MyReservationsPage() {
  const query = { mine: true } as const;
  const reservations = useQuery({
    queryKey: reservationListKey(query),
    queryFn: () => api.reservations(query),
  });

  return (
    <AppLayout
      title="Mes demandes de réservation"
      actions={
        <Button asChild>
          <Link to="/reservations/new">
            <Plus aria-hidden /> Nouvelle demande
          </Link>
        </Button>
      }
    >
      <Card className="max-w-4xl p-0">
        {reservations.isError && (
          <p role="alert" className="p-5 text-[13px] text-humanis">
            Impossible de charger tes demandes : {reservations.error.message}
          </p>
        )}
        {reservations.data?.length === 0 && (
          <p className="flex items-center gap-3 p-5 text-[13px] text-label-2">
            <ClipboardList className="size-5" aria-hidden /> Aucune demande pour l’instant.
          </p>
        )}
        <ul className="divide-y divide-separator">
          {reservations.data?.map((r) => (
            <li key={r.id}>
              <Link
                to={`/reservations/${r.id}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-[13px] outline-none hover:bg-fill focus-visible:bg-fill"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-label">
                    {r.projectName} — {r.teamName}
                  </span>
                  <span className="text-label-2">
                    {formatPeriod({ ...r, allDay: true })} · demandée le{' '}
                    {createdFormat.format(new Date(r.createdAt))}
                  </span>
                </span>
                <Badge variant="brand">{r.environment.code}</Badge>
                <ReservationStatusBadge status={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </AppLayout>
  );
}
