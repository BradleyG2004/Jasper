import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type * as React from 'react';
import type { Occupation, ReservationConflictDetails } from '@eenv/shared';
import { occupationPatchSchema, type OccupationPatch } from '@eenv/shared/reservations';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from '@/features/auth/formErrors';
import { useEnvironments, useOccupationTypes } from '@/hooks/useCalendarData';
import { ApiError, api } from '@/lib/api';
import { formatPeriod } from '@/lib/format';
import { formOf, patchOf, type OccupationForm } from './occupationEdit';

const isConflict = (err: unknown): err is ApiError =>
  err instanceof ApiError && err.code === 'OCCUPATION_CONFLICTS';

interface OccupationEditFormProps {
  occupation: Occupation;
  onDone: () => void;
  onCancelEdit: () => void;
}

/** A valideur's edit of an occupation; overlaps are listed and can be overridden. */
export function OccupationEditForm({ occupation, onDone, onCancelEdit }: OccupationEditFormProps) {
  const queryClient = useQueryClient();
  const environments = useEnvironments();
  const types = useOccupationTypes();
  const initial = formOf(occupation);
  const [form, setForm] = useState<OccupationForm>(initial);
  const [fields, setFields] = useState<FieldErrors>({});
  const [conflicts, setConflicts] = useState<ReservationConflictDetails['conflicts']>([]);

  const save = useMutation({
    mutationFn: (change: OccupationPatch) => api.updateOccupation(occupation.id, change),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['occupations'] });
      toast(saved.status === 'cancelled' ? 'Occupation annulée' : 'Occupation modifiée');
      onDone();
    },
    onError: (err) => {
      if (isConflict(err)) {
        setConflicts((err.details as ReservationConflictDetails).conflicts);
        return;
      }
      setFields(describeApiError(err).fields);
    },
  });

  const set =
    (key: keyof OccupationForm) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setForm({ ...form, [key]: event.target.value });
      setConflicts([]);
    };

  function submit(force: boolean) {
    const change = { ...patchOf(initial, form), force };
    const parsed = occupationPatchSchema.safeParse(change);
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (!parsed.success) return;
    if (Object.keys(change).length === 1)
      onCancelEdit(); // only `force`: nothing changed
    else save.mutate(change);
  }

  const formError =
    save.error && !isConflict(save.error) ? describeApiError(save.error).message : undefined;
  const control = (key: keyof OccupationForm) => ({ value: form[key], onChange: set(key) });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(false);
      }}
      className="flex flex-col gap-3"
      noValidate
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Environnement" error={fields.envCode}>
          {(aria) => (
            <Select {...aria} {...control('envCode')}>
              {environments.data?.map((env) => (
                <option key={env.code} value={env.code}>
                  {env.code}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Type" error={fields.typeCode}>
          {(aria) => (
            <Select {...aria} {...control('typeCode')}>
              {types.data?.map((type) => (
                <option key={type.code} value={type.code}>
                  {type.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Du" error={fields.startDate}>
          {(aria) => <Input type="date" {...aria} {...control('startDate')} />}
        </Field>
        <Field label="Au (inclus)" error={fields.endDate}>
          {(aria) => <Input type="date" {...aria} {...control('endDate')} />}
        </Field>
      </div>
      <Field label="Titre" error={fields.title}>
        {(aria) => <Input {...aria} {...control('title')} />}
      </Field>
      <Field label="Demandeur (email)" error={fields.requesterUpn}>
        {(aria) => <Input type="email" {...aria} {...control('requesterUpn')} />}
      </Field>
      <Field label="Description" error={fields.description}>
        {(aria) => <Textarea {...aria} {...control('description')} />}
      </Field>

      {conflicts.length > 0 && (
        <FormAlert>
          La période chevauche :
          <ul className="mt-1 list-disc pl-5">
            {conflicts.map((c) => (
              <li key={c.id}>
                {c.title} ({formatPeriod(c)})
              </li>
            ))}
          </ul>
        </FormAlert>
      )}
      {formError !== undefined && <FormAlert>{formError}</FormAlert>}

      <div className="flex flex-wrap justify-between gap-2 pt-1">
        <Button
          type="button"
          variant="destructive"
          disabled={save.isPending}
          onClick={() => {
            save.mutate({ status: 'cancelled', force: false });
          }}
        >
          Annuler l’occupation
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancelEdit}>
            Retour
          </Button>
          {conflicts.length > 0 ? (
            <Button
              type="button"
              disabled={save.isPending}
              onClick={() => {
                submit(true);
              }}
            >
              Enregistrer quand même
            </Button>
          ) : (
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
