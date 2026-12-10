import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CsvExportButton } from '@/features/csv/CsvExportButton';
import { api } from '@/lib/api';
import { reservationListKey } from './reservationKeys';
import { ReservationRow } from './ReservationRow';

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
        <>
          <CsvExportButton path="/api/csv/export/reservations" label="Exporter" />
          <Button asChild>
            <Link to="/reservations/new">
              <Plus aria-hidden /> Nouvelle demande
            </Link>
          </Button>
        </>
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
            <ReservationRow key={r.id} reservation={r} />
          ))}
        </ul>
      </Card>
    </AppLayout>
  );
}
