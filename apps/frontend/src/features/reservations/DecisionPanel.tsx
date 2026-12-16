import { useMutation, useQueryClient } from '@tanstack/react-query';
import { WarningDiamond } from 'pixelarticons/react';
import { useState } from 'react';
import type { ReservationConflictDetails, ReservationRequest } from '@eenv/shared';
import { reasonSchema } from '@eenv/shared/auth';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PROD_ENV_CODE } from '@eenv/shared/reservations';
import { Field, Select, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { describeApiError } from '@/features/auth/formErrors';
import { useEnvironments } from '@/hooks/useCalendarData';
import { ApiError, api } from '@/lib/api';
import { formatPeriod } from '@/lib/format';
import { RESERVATIONS_KEY } from './reservationKeys';

type Conflicts = ReservationConflictDetails['conflicts'];

/** "Décider" box of a pending request, for valideurs. Overlaps need a second confirmation. */
export function DecisionPanel({ reservation }: { reservation: ReservationRequest }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  // The demandeur may have left the environment to the suggestion: the valideur places it.
  const [envCode, setEnvCode] = useState(reservation.environment.code);
  const environments = useEnvironments();
  const [error, setError] = useState<string>();
  const [conflicts, setConflicts] = useState<Conflicts | null>(null);

  const done = async (message: string) => {
    await queryClient.invalidateQueries({ queryKey: RESERVATIONS_KEY });
    await queryClient.invalidateQueries({ queryKey: ['occupations'] });
    setConflicts(null);
    toast(message);
  };

  const approve = useMutation({
    mutationFn: (force: boolean) =>
      api.approveReservation(reservation.id, {
        force,
        ...(envCode !== reservation.environment.code && { envCode }),
        ...(reason.trim() !== '' && { reason: reason.trim() }),
      }),
    onSuccess: () => done('Demande approuvée : la campagne est au calendrier'),
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'RESERVATION_CONFLICTS') {
        setConflicts((err.details as ReservationConflictDetails).conflicts);
      } else {
        setError(describeApiError(err).message);
      }
    },
  });
  const reject = useMutation({
    mutationFn: (validReason: string) => api.rejectReservation(reservation.id, validReason),
    onSuccess: () => done('Demande rejetée'),
    onError: (err) => {
      setError(describeApiError(err).message);
    },
  });

  function rejectWithReason() {
    const parsed = reasonSchema.safeParse(reason);
    setError(
      parsed.success ? undefined : `Motif du rejet : ${parsed.error.issues[0]?.message ?? ''}`,
    );
    if (parsed.success) reject.mutate(parsed.data);
  }

  const busy = approve.isPending || reject.isPending;
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-[15px] font-semibold text-label">Décider</h2>
      <Field label="Environnement" hint="Demandé ou suggéré ; tu peux placer la demande ailleurs.">
        {(control) => (
          <Select
            {...control}
            value={envCode}
            onChange={(e) => {
              setEnvCode(e.target.value);
            }}
          >
            {environments.data
              ?.filter(
                (env) =>
                  (env.isActive && env.code !== PROD_ENV_CODE) ||
                  env.code === reservation.environment.code,
              )
              .map((env) => (
                <option key={env.id} value={env.code}>
                  {env.code === env.label ? env.code : `${env.code} — ${env.label}`}
                </option>
              ))}
          </Select>
        )}
      </Field>
      <Field
        label="Motif (obligatoire pour rejeter)"
        error={error}
        hint="Transmis au demandeur avec la décision."
      >
        {(control) => (
          <Textarea
            {...control}
            className="min-h-16"
            maxLength={500}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
            }}
          />
        )}
      </Field>
      <div className="flex gap-2">
        <Button
          disabled={busy}
          onClick={() => {
            setError(undefined);
            approve.mutate(false);
          }}
        >
          Approuver
        </Button>
        <Button variant="destructive" disabled={busy} onClick={rejectWithReason}>
          Rejeter
        </Button>
      </div>

      <Modal
        open={conflicts !== null}
        onOpenChange={(open) => {
          if (!open) setConflicts(null);
        }}
        title="Conflits sur la période"
        description={`${envCode} est déjà occupé. Tu peux arbitrer et approuver quand même.`}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setConflicts(null);
              }}
            >
              Annuler
            </Button>
            <Button
              disabled={approve.isPending}
              onClick={() => {
                approve.mutate(true);
              }}
            >
              Approuver quand même
            </Button>
          </>
        }
      >
        <ul className="flex flex-col gap-2">
          {conflicts?.map((c) => (
            <li
              key={c.id}
              className="flex items-start gap-2 rounded-control bg-fill px-3 py-2 text-[13px]"
            >
              <WarningDiamond className="mt-0.5 size-4 shrink-0 text-pending" aria-hidden />
              <span>
                <span className="block font-medium text-label">{c.title}</span>
                <span className="text-label-2">
                  {c.type.label} · {formatPeriod(c)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Modal>
    </Card>
  );
}
