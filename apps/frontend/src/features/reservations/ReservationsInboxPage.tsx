import { useQuery } from '@tanstack/react-query';
import { Inbox } from 'pixelarticons/react';
import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { CsvExportButton } from '@/features/csv/CsvExportButton';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useEnvironments } from '@/hooks/useCalendarData';
import { api } from '@/lib/api';
import { reservationListKey } from './reservationKeys';
import { matchesFilters, type ReservationFilters } from './reservationFilters';
import { ReservationRow } from './ReservationRow';

type Tab = 'pending' | 'approved' | 'rejected' | 'all';

const controlClass =
  'h-8 rounded-control bg-fill px-2.5 text-[13px] text-label ring-1 ring-separator ring-inset outline-none focus:ring-4 focus:ring-ring';

/** Valideur inbox: tabs by status, filters applied in the browser (a few dozen requests). */
export function ReservationsInboxPage() {
  const [tab, setTab] = useState<Tab>('pending');
  const [filters, setFilters] = useState<ReservationFilters>({
    env: '',
    demandeur: '',
    from: '',
    to: '',
  });
  const environments = useEnvironments();
  const query = {} as const;
  const all = useQuery({
    queryKey: reservationListKey(query),
    queryFn: () => api.reservations(query),
  });

  const filtered = (all.data ?? []).filter((r) => matchesFilters(r, filters));
  const pendingCount = filtered.filter((r) => r.status === 'pending').length;
  const shown = tab === 'all' ? filtered : filtered.filter((r) => r.status === tab);
  const set = (key: keyof ReservationFilters) => (event: { target: { value: string } }) => {
    setFilters({ ...filters, [key]: event.target.value });
  };

  return (
    <AppLayout
      title="Demandes de réservation"
      actions={<CsvExportButton path="/api/csv/export/reservations" label="Exporter" />}
    >
      <div className="flex max-w-5xl flex-col gap-3">
        <SegmentedControl
          aria-label="Statut"
          className="self-start"
          value={tab}
          onValueChange={setTab}
          options={[
            {
              value: 'pending',
              label: all.data ? `En attente (${String(pendingCount)})` : 'En attente',
            },
            { value: 'approved', label: 'Approuvées' },
            { value: 'rejected', label: 'Rejetées' },
            { value: 'all', label: 'Toutes' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-label-2">
          <select
            aria-label="Environnement"
            className={controlClass}
            value={filters.env}
            onChange={set('env')}
          >
            <option value="">Tous les environnements</option>
            {environments.data?.map((env) => (
              <option key={env.id} value={env.code}>
                {env.code}
              </option>
            ))}
          </select>
          <Input
            aria-label="Demandeur"
            placeholder="Demandeur"
            className="h-8 w-48"
            value={filters.demandeur}
            onChange={set('demandeur')}
          />
          <label className="flex items-center gap-1.5">
            Du
            <Input type="date" className="h-8 w-36" value={filters.from} onChange={set('from')} />
          </label>
          <label className="flex items-center gap-1.5">
            au
            <Input type="date" className="h-8 w-36" value={filters.to} onChange={set('to')} />
          </label>
        </div>

        <Card className="p-0">
          {all.isError && (
            <p role="alert" className="p-5 text-[13px] text-humanis">
              Impossible de charger les demandes : {all.error.message}
            </p>
          )}
          {all.isSuccess && shown.length === 0 && (
            <p className="flex items-center gap-3 p-5 text-[13px] text-label-2">
              <Inbox className="size-5" aria-hidden /> Aucune demande.
            </p>
          )}
          <ul className="divide-y divide-separator">
            {shown.map((r) => (
              <ReservationRow key={r.id} reservation={r} showDemandeur />
            ))}
          </ul>
        </Card>
      </div>
    </AppLayout>
  );
}
