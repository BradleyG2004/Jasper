import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarText, WarningDiamond } from 'pixelarticons/react';
import type * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { ReservationRequest } from '@eenv/shared';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/features/auth/useAuth';
import { describeApiError } from '@/features/auth/formErrors';
import { toWeekParam } from '@/features/grid/lib/weeks';
import { api } from '@/lib/api';
import { formatPeriod } from '@/lib/format';
import { RESERVATIONS_KEY, reservationKey } from './reservationKeys';
import { DecisionPanel } from './DecisionPanel';
import { mepWarning } from './requestForm';
import { ReservationStatusBadge } from './ReservationStatusBadge';

const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[10rem_1fr] items-baseline gap-3 py-2.5 text-[13px]">
      <dt className="text-label-2">{label}</dt>
      <dd className="min-w-0 text-label whitespace-pre-line">{children}</dd>
    </div>
  );
}

const none = <span className="text-label-3">—</span>;

/** The grid week and environment of an approved request's occupation. */
function calendarLink(reservation: ReservationRequest): string {
  const params = new URLSearchParams({
    view: 'grid',
    weekStart: toWeekParam(reservation.startAt.slice(0, 10)),
    envs: reservation.environment.code,
  });
  return `/?${params.toString()}`;
}

export function ReservationDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: reservationKey(id), queryFn: () => api.reservation(id) });
  const cancel = useMutation({
    mutationFn: api.cancelReservation,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: RESERVATIONS_KEY });
      toast('Demande annulée');
    },
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Annulation impossible', 'error');
    },
  });
  const r = query.data;

  return (
    <AppLayout title={r ? r.projectName : 'Demande'}>
      <div className="flex max-w-3xl flex-col gap-3">
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => {
            void navigate(-1);
          }}
        >
          <ArrowLeft aria-hidden /> Retour
        </Button>
        {query.isError && (
          <Card role="alert" className="text-[13px] text-danger">
            {query.error.message}
          </Card>
        )}
        {r && (
          <>
            <Card className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ReservationStatusBadge status={r.status} />
                  <Badge variant="brand">{r.environment.code}</Badge>
                  <span className="text-[13px] text-label-2">
                    {formatPeriod({ ...r, allDay: true })}
                  </span>
                </div>
                {r.status === 'approved' && r.occupationId !== null && (
                  <Button asChild variant="secondary" size="sm">
                    <Link to={calendarLink(r)}>
                      <CalendarText aria-hidden /> Voir la campagne dans le calendrier
                    </Link>
                  </Button>
                )}
                {r.status === 'pending' && r.demandeur.id === user?.id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={cancel.isPending}
                    onClick={() => {
                      cancel.mutate(r.id);
                    }}
                  >
                    Annuler ma demande
                  </Button>
                )}
              </div>
              <dl className="mt-2 divide-y divide-separator">
                <Row label="Type de test">
                  {r.testType ?? none}
                  {r.needsPerformance && ' · besoin de performances'}
                </Row>
                {r.projectName !== r.testType && <Row label="Campagne">{r.projectName}</Row>}
                <Row label="Équipe">{r.teamName}</Row>
                <Row label="Environnement">
                  {r.environment.code}
                  {r.environment.label !== r.environment.code && (
                    <span className="text-label-2"> — {r.environment.label}</span>
                  )}
                </Row>
                <Row label="Date de MEP">
                  {r.mepDate ? day.format(new Date(r.mepDate)) : none}
                  {r.mepDate !== null && mepWarning(r.startAt.slice(0, 10), r.mepDate) && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded-chip bg-pending/12 px-1.5 text-xs font-medium text-pending">
                      <WarningDiamond className="size-3.5" aria-hidden />
                      antérieure au début de l’utilisation
                    </span>
                  )}
                </Row>
                <Row label="Applications">
                  {r.apps.length === 0
                    ? none
                    : r.apps
                        .map(
                          (a) =>
                            `${a.application.code}${a.version ? ` ${a.version.versionLabel}` : ''}`,
                        )
                        .join(', ')}
                </Row>
                <Row label="Apps / versions (libre)">{r.appsVersionsFreeText ?? none}</Row>
                <Row label="Note">{r.note ?? none}</Row>
              </dl>
            </Card>
            {user?.role === 'valideur' && r.status === 'pending' && (
              <DecisionPanel reservation={r} />
            )}
            <Card>
              <h2 className="mb-2 text-[15px] font-semibold text-label">Historique</h2>
              <ol className="flex flex-col gap-1.5 text-[13px] text-label">
                <li>
                  Demandée le {dateTime.format(new Date(r.createdAt))} par {r.demandeur.displayName}
                </li>
                {r.decidedAt !== null && r.decidedBy !== null && (
                  <li>
                    {r.status === 'approved' ? 'Approuvée' : 'Rejetée'} le{' '}
                    {dateTime.format(new Date(r.decidedAt))} par {r.decidedBy.displayName}
                    {r.decisionReason !== null && (
                      <span className="block text-label-2">Motif : {r.decisionReason}</span>
                    )}
                  </li>
                )}
                {r.status === 'cancelled' && <li>Annulée par le demandeur</li>}
              </ol>
            </Card>
          </>
        )}
      </div>
    </AppLayout>
  );
}
