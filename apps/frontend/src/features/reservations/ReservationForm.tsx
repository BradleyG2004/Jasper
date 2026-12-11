import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Close, Plus } from 'pixelarticons/react';
import { useId, useState } from 'react';
import type * as React from 'react';
import { useNavigate } from 'react-router';
import type { Application } from '@eenv/shared';
import {
  createReservationSchema,
  PROD_ENV_CODE,
  type CreateReservationInput,
} from '@eenv/shared/reservations';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from '@/features/auth/formErrors';
import { APPLICATIONS_KEY, versionsKey } from '@/features/catalog/catalogKeys';
import { useEnvironments } from '@/hooks/useCalendarData';
import { api } from '@/lib/api';
import { formatPeriod } from '@/lib/format';
import { EnvSuggestionBadge } from './EnvSuggestionBadge';
import { RESERVATIONS_KEY } from './reservationKeys';

const selectClass =
  'h-9 w-full rounded-control bg-fill px-2.5 text-[13px] text-label ring-1 ring-separator ring-inset outline-none focus:ring-4 focus:ring-ring aria-invalid:ring-humanis';

interface AppRow {
  appCode: string;
  versionId: string;
}

const EMPTY_FORM = {
  projectName: '',
  teamName: '',
  envCode: '',
  startDate: '',
  endDate: '',
  mepDate: '',
  appsVersionsFreeText: '',
  note: '',
};

/** One "application + version" line; versions load once the code matches the catalog. */
function AppVersionRow({
  row,
  applications,
  listId,
  onChange,
  onRemove,
}: {
  row: AppRow;
  applications: Application[];
  listId: string;
  onChange: (row: AppRow) => void;
  onRemove: () => void;
}) {
  const code = row.appCode.trim().toUpperCase();
  const known = applications.some((app) => app.code === code);
  const versions = useQuery({
    queryKey: versionsKey(code),
    queryFn: () => api.versions(code),
    enabled: known,
  });
  return (
    <div className="grid grid-cols-[1fr_9rem_auto] items-center gap-2">
      <Input
        list={listId}
        aria-label="Application"
        placeholder="Code application"
        value={row.appCode}
        onChange={(e) => {
          onChange({ appCode: e.target.value, versionId: '' });
        }}
      />
      <select
        aria-label="Version"
        className={selectClass}
        disabled={!known}
        value={row.versionId}
        onChange={(e) => {
          onChange({ ...row, versionId: e.target.value });
        }}
      >
        <option value="">Version inconnue</option>
        {versions.data
          ?.filter((v) => !v.isDeprecated)
          .map((v) => (
            <option key={v.id} value={v.id}>
              {v.versionLabel}
            </option>
          ))}
      </select>
      <Button type="button" variant="ghost" size="icon" aria-label="Retirer" onClick={onRemove}>
        <Close />
      </Button>
    </div>
  );
}

/** The reservation form of the 08/12 mockup, at /reservations/new. */
export function ReservationForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const listId = useId();
  const [form, setForm] = useState(EMPTY_FORM);
  const [apps, setApps] = useState<AppRow[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [serverFields, setServerFields] = useState<FieldErrors>({});

  const environments = useEnvironments();
  const catalog = useQuery({ queryKey: APPLICATIONS_KEY, queryFn: api.applications });
  const activeApps = (catalog.data ?? []).filter((app) => app.isActive);
  const datesReady = form.startDate !== '' && form.endDate !== '' && form.endDate >= form.startDate;
  const suggestion = useQuery({
    queryKey: ['env-suggestion', form.startDate, form.endDate],
    queryFn: () => api.suggestEnv(form.startDate, form.endDate),
    enabled: datesReady,
  });

  const input: CreateReservationInput = {
    projectName: form.projectName,
    teamName: form.teamName,
    startDate: form.startDate,
    endDate: form.endDate,
    appsVersionsFreeText: form.appsVersionsFreeText,
    note: form.note,
    ...(form.envCode !== '' && { envCode: form.envCode }),
    ...(form.mepDate !== '' && { mepDate: form.mepDate }),
    apps: apps
      .filter((row) => row.appCode.trim() !== '')
      .map((row) => ({
        appCode: row.appCode,
        ...(row.versionId !== '' && { versionId: row.versionId }),
      })),
  };
  const parsed = createReservationSchema.safeParse(input);
  const unknownApp = input.apps?.find(
    (app) => !activeApps.some((known) => known.code === app.appCode.trim().toUpperCase()),
  );
  // Live once the user has tried to submit; server errors stay until the next attempt.
  const errors: FieldErrors = {
    ...serverFields,
    ...(submitted && !parsed.success && fieldErrorsOf(parsed.error.issues)),
    ...(submitted &&
      unknownApp && { apps: `Application ${unknownApp.appCode} absente du catalogue` }),
  };

  const create = useMutation({
    mutationFn: api.createReservation,
    onSuccess: async ({ reservation }) => {
      await queryClient.invalidateQueries({ queryKey: RESERVATIONS_KEY });
      toast('Demande envoyée aux valideurs');
      void navigate(`/reservations/${reservation.id}`);
    },
    onError: (err) => {
      setConfirming(false);
      setServerFields(describeApiError(err).fields);
    },
  });

  const set =
    (name: keyof typeof EMPTY_FORM) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setForm({ ...form, [name]: event.target.value });
    };

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setServerFields({});
    if (parsed.success && !unknownApp) setConfirming(true);
  }

  const envLabel =
    form.envCode !== ''
      ? form.envCode
      : suggestion.data?.suggested
        ? `${suggestion.data.suggested} (suggestion)`
        : 'suggestion automatique';
  const formError = create.error ? describeApiError(create.error).message : undefined;

  return (
    <AppLayout title="Nouvelle demande">
      <Card className="max-w-2xl">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {formError !== undefined && <FormAlert>{formError}</FormAlert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Projet" error={errors.projectName}>
              {(control) => (
                <Input
                  {...control}
                  autoFocus
                  maxLength={120}
                  value={form.projectName}
                  onChange={set('projectName')}
                />
              )}
            </Field>
            <Field label="Équipe" error={errors.teamName}>
              {(control) => (
                <Input
                  {...control}
                  maxLength={120}
                  value={form.teamName}
                  onChange={set('teamName')}
                />
              )}
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Début" error={errors.startDate}>
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={form.startDate}
                  onChange={set('startDate')}
                />
              )}
            </Field>
            <Field label="Fin (incluse)" error={errors.endDate}>
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  min={form.startDate || undefined}
                  value={form.endDate}
                  onChange={set('endDate')}
                />
              )}
            </Field>
          </div>

          <Field
            label="Environnement"
            error={errors.envCode}
            hint={
              form.envCode === '' && suggestion.data ? (
                <EnvSuggestionBadge
                  suggestion={suggestion.data}
                  onPick={(envCode) => {
                    setForm({ ...form, envCode });
                  }}
                />
              ) : form.envCode === '' ? (
                'Choisi automatiquement : l’environnement libre le moins chargé.'
              ) : undefined
            }
          >
            {(control) => (
              <select
                {...control}
                className={selectClass}
                value={form.envCode}
                onChange={set('envCode')}
              >
                <option value="">
                  {suggestion.data?.suggested
                    ? `✨ Suggéré : ${suggestion.data.suggested}`
                    : 'Suggestion automatique'}
                </option>
                {environments.data
                  ?.filter((env) => env.isActive && env.code !== PROD_ENV_CODE)
                  .map((env) => (
                    <option key={env.id} value={env.code}>
                      {env.code === env.label ? env.code : `${env.code} — ${env.label}`}
                    </option>
                  ))}
              </select>
            )}
          </Field>

          <Field
            label="Date de MEP (optionnelle)"
            error={errors.mepDate}
            hint="Utile si les versions ne sont pas encore connues."
          >
            {(control) => (
              <Input {...control} type="date" value={form.mepDate} onChange={set('mepDate')} />
            )}
          </Field>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[13px] font-medium text-label">
              Applications / versions requises (si connues)
            </legend>
            <datalist id={listId}>
              {activeApps.map((app) => (
                <option key={app.id} value={app.code}>
                  {app.label}
                </option>
              ))}
            </datalist>
            {apps.map((row, index) => (
              <AppVersionRow
                // Rows have no identity of their own; the index is stable while editing.
                key={index}
                row={row}
                applications={activeApps}
                listId={listId}
                onChange={(next) => {
                  setApps(apps.with(index, next));
                }}
                onRemove={() => {
                  setApps(apps.filter((_, i) => i !== index));
                }}
              />
            ))}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => {
                setApps([...apps, { appCode: '', versionId: '' }]);
              }}
            >
              <Plus aria-hidden /> Ajouter une application
            </Button>
            {errors.apps !== undefined && (
              <p role="alert" className="text-xs text-humanis">
                {errors.apps}
              </p>
            )}
            <Field
              label="Sinon, en texte libre"
              error={errors.appsVersionsFreeText}
              hint="À compléter si les versions sont connues."
            >
              {(control) => (
                <Textarea
                  {...control}
                  className="min-h-16"
                  maxLength={500}
                  value={form.appsVersionsFreeText}
                  onChange={set('appsVersionsFreeText')}
                />
              )}
            </Field>
          </fieldset>

          <Field label="Note (optionnelle)" error={errors.note}>
            {(control) => (
              <Textarea {...control} maxLength={2000} value={form.note} onChange={set('note')} />
            )}
          </Field>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                void navigate(-1);
              }}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={create.isPending}>
              Soumettre la demande
            </Button>
          </div>
        </form>
      </Card>

      <Modal
        open={confirming}
        onOpenChange={setConfirming}
        title="Soumettre la demande ?"
        description="Un valideur l’approuvera ou la rejettera ; tu seras prévenu·e par email."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Revenir au formulaire
            </Button>
            <Button
              disabled={create.isPending}
              onClick={() => {
                if (parsed.success) create.mutate(input);
              }}
            >
              Confirmer
            </Button>
          </>
        }
      >
        <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-[13px]">
          <dt className="text-label-2">Projet</dt>
          <dd>{form.projectName}</dd>
          <dt className="text-label-2">Équipe</dt>
          <dd>{form.teamName}</dd>
          <dt className="text-label-2">Environnement</dt>
          <dd>{envLabel}</dd>
          <dt className="text-label-2">Période</dt>
          <dd>
            {datesReady &&
              formatPeriod({
                startAt: `${form.startDate}T00:00:00Z`,
                endAt: new Date(Date.parse(`${form.endDate}T00:00:00Z`) + 86_400_000).toISOString(),
                allDay: true,
              })}
          </dd>
        </dl>
      </Modal>
    </AppLayout>
  );
}
