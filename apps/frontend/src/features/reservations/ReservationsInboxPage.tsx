import { useQuery } from '@tanstack/react-query';
import { Inbox } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { ReservationRequest } from '@eenv/shared';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useEnvironments } from '@/hooks/useCalendarData';
import { api } from '@/lib/api';
import { formatPeriod } from '@/lib/format';
import { reservationListKey } from './reservationKeys';
import { ReservationStatusBadge } from './ReservationStatusBadge';

type Tab = 'pending' | 'approved' | 'rejected' | 'all';

const controlClass =
  'h-8 rounded-control bg-fill px-2.5 text-[13px] text-label ring-1 ring-separator ring-inset outline-none focus:ring-4 focus:ring-ring';

const createdFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });

interface Filters {
  env: string;
  demandeur: string;
  /** `YYYY-MM-DD`; requests overlapping [from, to] are kept. */
  from: string;
  to: string;
}

function matches(r: ReservationRequest, f: Filters): boolean {
  const who = `${r.demandeur.displayName} ${r.demandeur.email}`.toLocaleLowerCase('fr-FR');
  return (
    (f.env === '' || r.environment.code === f.env) &&
    (f.demandeur.trim() === '' || who.includes(f.demandeur.trim().toLocaleLowerCase('fr-FR'))) &&
    (f.from === '' || r.endAt > `${f.from}T00:00:00.000Z`) &&
    (f.to === '' || r.startAt <= `${f.to}T00:00:00.000Z`)
  );
}

/** Valideur inbox: tabs by status, filters applied in the browser (a few dozen requests). */
export function ReservationsInboxPage() {
  const [tab, setTab] = useState<Tab>('pending');
  const [filters, setFilters] = useState<Filters>({ env: '', demandeur: '', from: '', to: '' });
  const environments = useEnvironments();
  const query = {} as const;
  const all = useQuery({
    queryKey: reservationListKey(query),
    queryFn: () => api.reservations(query),
  });

  const filtered = (all.data ?? []).filter((r) => matches(r, filters));
  const pendingCount = filtered.filter((r) => r.status === 'pending').length;
  const shown = tab === 'all' ? filtered : filtered.filter((r) => r.status === tab);
  const set = (key: keyof Filters) => (event: { target: { value: string } }) => {
    setFilters({ ...filters, [key]: event.target.value });
  };

  return (
    <AppLayout title="Demandes de réservation">
      <div className="flex max-w-5xl flex-col gap-3">
        <SegmentedControl
          aria-label="Statut"
          className="self-start"
          value={tab}
          onValueChange={setTab}
          options={[
            { value: 'pending', label: `En attente (${String(pendingCount)})` },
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
                      {r.demandeur.displayName} · {formatPeriod({ ...r, allDay: true })} · le{' '}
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
      </div>
    </AppLayout>
  );
}
