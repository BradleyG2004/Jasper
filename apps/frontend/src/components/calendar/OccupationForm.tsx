import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type * as React from 'react';
import type { Occupation, OccupationCategory, ReservationConflictDetails } from '@eenv/shared';
import { occupationCreateSchema, occupationPatchSchema } from '@eenv/shared/reservations';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from '@/features/auth/formErrors';
import { useEnvironments, useOccupationTypes } from '@/hooks/useCalendarData';
import { ApiError, api } from '@/lib/api';
import { formatPeriod } from '@/lib/format';
import { formOf, patchOf, type OccupationFormValues } from './occupationEdit';

// Interventions (MAJ, montée de version, préparation, refresh, dérogations…) are the
// valideurs' own; every request from a demandeur is an utilisation.
const TYPE_GROUPS: { category: OccupationCategory; label: string }[] = [
  { category: 'utilisation', label: 'Utilisation' },
  { category: 'intervention', label: 'Interventions' },
];

const isConflict = (err: unknown): err is ApiError =>
  err instanceof ApiError && err.code === 'OCCUPATION_CONFLICTS';

/** Edit an occupation, or create one from prefilled values (calendar cell, Jasper draft). */
export type FormTarget =
  | { kind: 'edit'; occupation: Occupation }
  | { kind: 'create'; initial: OccupationFormValues; source: 'ui' | 'jasper' };

interface OccupationFormProps {
  target: FormTarget;
  onDone: () => void;
  onBack: () => void;
}

/** A valideur's occupation form; overlaps are listed and can be overridden. */
export function OccupationForm({ target, onDone, onBack }: OccupationFormProps) {
  const queryClient = useQueryClient();
  const environments = useEnvironments();
  const types = useOccupationTypes();
  const initial = target.kind === 'edit' ? formOf(target.occupation) : target.initial;
  const [form, setForm] = useState<OccupationFormValues>(initial);
  const [fields, setFields] = useState<FieldErrors>({});
  const [conflicts, setConflicts] = useState<ReservationConflictDetails['conflicts']>([]);

  const save = useMutation({
    mutationFn: (body: unknown) =>
      target.kind === 'edit'
        ? api.updateOccupation(target.occupation.id, occupationPatchSchema.parse(body))
        : api.createOccupation(occupationCreateSchema.parse(body)),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['occupations'] });
      toast(
        target.kind === 'create'
          ? 'Campagne créée'
          : saved.status === 'cancelled'
            ? 'Campagne annulée'
            : 'Campagne modifiée',
      );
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
    (key: keyof OccupationFormValues) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setForm({ ...form, [key]: event.target.value });
      setConflicts([]);
    };

  function submit(force: boolean) {
    const body =
      target.kind === 'edit'
        ? { ...patchOf(initial, form), force }
        : { ...form, source: target.source, force };
    const schema = target.kind === 'edit' ? occupationPatchSchema : occupationCreateSchema;
    const parsed = schema.safeParse(body);
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (!parsed.success) return;
    if (target.kind === 'edit' && Object.keys(body).length === 1)
      onBack(); // only `force`: nothing changed
    else save.mutate(body);
  }

  const formError =
    save.error && !isConflict(save.error) ? describeApiError(save.error).message : undefined;
  const control = (key: keyof OccupationFormValues) => ({ value: form[key], onChange: set(key) });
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
              {environments.data
                // A campaign already on a deactivated environment keeps it as an option.
                ?.filter((env) => env.isActive || env.code === initial.envCode)
                .map((env) => (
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
              {TYPE_GROUPS.map(({ category, label }) => (
                <optgroup key={category} label={label}>
                  {types.data
                    ?.filter((type) => type.category === category)
                    .map((type) => (
                      <option key={type.code} value={type.code}>
                        {type.label}
                      </option>
                    ))}
                </optgroup>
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
      <Field label="Interlocuteur (email)" error={fields.requesterUpn}>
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
        {target.kind === 'edit' ? (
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
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onBack}>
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
              {target.kind === 'create' ? 'Créer quand même' : 'Enregistrer quand même'}
            </Button>
          ) : (
            <Button type="submit" disabled={save.isPending}>
              {save.isPending
                ? 'Enregistrement…'
                : target.kind === 'create'
                  ? 'Créer'
                  : 'Enregistrer'}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
