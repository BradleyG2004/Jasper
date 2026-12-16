import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Plus, Trash } from 'pixelarticons/react';
import { useState } from 'react';
import type * as React from 'react';
import type { EnvVacation } from '@eenv/shared';
import { vacationInputSchema } from '@eenv/shared/reservations';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from '@/features/auth/formErrors';
import { todayDay } from '@/features/grid/lib/weeks';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/format';

const vacationsKey = (code: string) => ['env-vacations', code] as const;

function VacationModal({
  envCode,
  open,
  onClose,
}: {
  envCode: string;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const empty = { startDate: todayDay(), endDate: todayDay(), reason: '' };
  const [form, setForm] = useState(empty);
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const close = () => {
    setForm(empty);
    setFields({});
    setFormError(undefined);
    onClose();
  };
  const save = useMutation({
    mutationFn: () => api.addVacation(envCode, form),
    onSuccess: async () => {
      // Both the env list and the grid ranges start with this key.
      await queryClient.invalidateQueries({ queryKey: ['env-vacations'] });
      toast(`Vacation enregistrée sur ${envCode}`);
      close();
    },
    onError: (err) => {
      const { fields: serverFields, message } = describeApiError(err);
      setFields(serverFields);
      setFormError(message);
    },
  });
  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = vacationInputSchema.safeParse(form);
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (parsed.success) save.mutate();
  }
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={`Vacation sur ${envCode}`}
      description="Visible sur le calendrier ; l’environnement reste disponible pour les demandes."
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Du" error={fields.startDate}>
            {(control) => (
              <Input
                {...control}
                type="date"
                value={form.startDate}
                onChange={(event) => {
                  setForm({ ...form, startDate: event.target.value });
                }}
              />
            )}
          </Field>
          <Field label="Au (inclus)" error={fields.endDate}>
            {(control) => (
              <Input
                {...control}
                type="date"
                value={form.endDate}
                onChange={(event) => {
                  setForm({ ...form, endDate: event.target.value });
                }}
              />
            )}
          </Field>
        </div>
        <Field label="Motif" error={fields.reason}>
          {(control) => (
            <Textarea
              {...control}
              rows={3}
              maxLength={500}
              placeholder="Vacations batch v-janv27…"
              value={form.reason}
              onChange={(event) => {
                setForm({ ...form, reason: event.target.value });
              }}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close}>
            Annuler
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Vacations of one environment; valideurs add and remove them. */
export function VacationsCard({ envCode, isValideur }: { envCode: string; isValideur: boolean }) {
  const queryClient = useQueryClient();
  const vacations = useQuery({
    queryKey: vacationsKey(envCode),
    queryFn: () => api.envVacations(envCode),
    enabled: envCode !== '',
  });
  const [adding, setAdding] = useState(false);
  const remove = useMutation({
    mutationFn: (v: EnvVacation) => api.deleteVacation(v.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['env-vacations'] });
      toast('Vacation supprimée');
    },
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Suppression impossible', 'error');
    },
  });
  const list = vacations.data ?? [];
  return (
    <Card className="p-0">
      <header className="flex items-center gap-2 border-b border-separator px-4 py-3">
        <h2 className="flex-1 text-[15px] font-semibold text-label">Vacations ({list.length})</h2>
        {isValideur && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setAdding(true);
            }}
          >
            <Plus aria-hidden /> Vacation
          </Button>
        )}
      </header>
      {vacations.isError && (
        <p role="alert" className="p-4 text-[13px] text-danger">
          Impossible de charger les vacations : {vacations.error.message}
        </p>
      )}
      {vacations.isSuccess && list.length === 0 && (
        <EmptyState icon={Clock} seed={21}>
          Aucune vacation sur {envCode}.
        </EmptyState>
      )}
      <ul className="divide-y divide-separator">
        {list.map((v) => (
          <li key={v.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
            <span className="w-44 shrink-0 text-label-2 tabular-nums">
              {formatDay(v.startDate)} → {formatDay(v.endDate)}
            </span>
            <span className="min-w-0 flex-1 truncate text-label" title={v.reason}>
              {v.reason}
            </span>
            {v.createdBy !== null && <span className="text-xs text-label-2">{v.createdBy}</span>}
            {isValideur && (
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={`Supprimer la vacation du ${formatDay(v.startDate)}`}
                onClick={() => {
                  if (window.confirm(`Supprimer la vacation « ${v.reason} » ?`)) remove.mutate(v);
                }}
              >
                <Trash aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="border-t border-separator px-4 py-2 text-[11px] text-label-2">
        Les vacations n’empêchent pas les demandes sur l’environnement.
      </p>
      {isValideur && (
        <VacationModal
          envCode={envCode}
          open={adding}
          onClose={() => {
            setAdding(false);
          }}
        />
      )}
    </Card>
  );
}
