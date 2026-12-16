import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Close, Plus } from 'pixelarticons/react';
import { useEffect, useId, useState } from 'react';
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
import { useAuth } from '@/features/auth/useAuth';
import { APPLICATIONS_KEY, REQUEST_OPTIONS_KEY, versionsKey } from '@/features/catalog/catalogKeys';
import { useEnvironments, useOccupations, useOccupationTypes } from '@/hooks/useCalendarData';
import { api } from '@/lib/api';
import { formatPeriod } from '@/lib/format';
import { EnvSuggestionBadge } from './EnvSuggestionBadge';
import {
  busyEnvCodes,
  draftKey,
  EMPTY_DRAFT,
  isEmptyDraft,
  mepWarning,
  parseDraft,
  type AppRow,
  type RequestDraft,
} from './requestForm';
import { RESERVATIONS_KEY } from './reservationKeys';

const selectClass =
  'h-9 w-full rounded-control bg-fill px-2.5 text-[13px] text-label ring-1 ring-separator ring-inset outline-none focus:ring-4 focus:ring-ring aria-invalid:ring-danger';

const DAY_MS = 86_400_000;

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

/**
 * The demandeur's request, at /reservations/new: always an utilisation, for a test. The
 * draft is kept per account until sent, so leaving the page loses nothing.
 */
export function ReservationForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const listId = useId();
  const { user } = useAuth();
  const storageKey = draftKey(user?.id ?? 'anonymous');
  const [restored] = useState(() => parseDraft(localStorage.getItem(storageKey)));
  const [draft, setDraft] = useState<RequestDraft>(restored ?? EMPTY_DRAFT);
  const { form, apps, needsPerformance } = draft;
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [serverFields, setServerFields] = useState<FieldErrors>({});

  // Saved on every change, dropped once sent; closing the tab with a draft asks first.
  useEffect(() => {
    if (isEmptyDraft(draft)) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify(draft));
  }, [draft, storageKey]);
  const dirty = !isEmptyDraft(draft);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);

  const environments = useEnvironments();
  const types = useOccupationTypes();
  const catalog = useQuery({ queryKey: APPLICATIONS_KEY, queryFn: api.applications });
  const options = useQuery({ queryKey: REQUEST_OPTIONS_KEY, queryFn: api.requestOptions });
  const activeOptions = (kind: 'team' | 'test_type') =>
    (options.data ?? []).filter((o) => o.kind === kind && o.isActive);
  const activeApps = (catalog.data ?? []).filter((app) => app.isActive);
  const datesReady = form.startDate !== '' && form.endDate !== '' && form.endDate >= form.startDate;
  const suggestion = useQuery({
    queryKey: ['env-suggestion', form.startDate, form.endDate],
    queryFn: () => api.suggestEnv(form.startDate, form.endDate),
    enabled: datesReady,
  });
  const periodOccupations = useOccupations(
    datesReady
      ? {
          from: `${form.startDate}T00:00:00.000Z`,
          to: new Date(Date.parse(`${form.endDate}T00:00:00Z`) + DAY_MS).toISOString(),
        }
      : null,
    [],
  );
  const busy = datesReady
    ? busyEnvCodes(periodOccupations.data ?? [], types.data ?? [])
    : new Set<string>();

  const input: CreateReservationInput = {
    teamName: form.teamName,
    testType: form.testType,
    needsPerformance,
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
      setDraft(EMPTY_DRAFT);
      localStorage.removeItem(storageKey);
      await queryClient.invalidateQueries({ queryKey: RESERVATIONS_KEY });
      toast('Demande envoyée aux valideurs');
      void navigate(`/reservations/${reservation.id}`);
    },
    onError: (err) => {
      setConfirming(false);
      setServerFields(describeApiError(err).fields);
    },
  });

  const setField = (name: keyof RequestDraft['form'], value: string) => {
    setDraft({ ...draft, form: { ...form, [name]: value } });
  };
  const set =
    (name: keyof RequestDraft['form']) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setField(name, event.target.value);
    };
  const setApps = (next: AppRow[]) => {
    setDraft({ ...draft, apps: next });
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
        ? `${suggestion.data.suggested} (suggestion, modifiable par le valideur)`
        : 'au choix du valideur';
  const formError = create.error ? describeApiError(create.error).message : undefined;
  const mep = mepWarning(form.startDate, form.mepDate);
  const bookable = (environments.data ?? []).filter(
    (env) => env.isActive && env.code !== PROD_ENV_CODE,
  );
  const freeCount = bookable.filter((env) => !busy.has(env.code)).length;

  return (
    <AppLayout title="Nouvelle demande">
      <Card className="max-w-2xl">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {restored !== null && (
            <p className="flex items-center gap-2 rounded-control bg-pending/10 px-3 py-2 text-[13px] text-label">
              <span className="flex-1">Brouillon repris là où tu l’avais laissé.</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDraft(EMPTY_DRAFT);
                }}
              >
                Repartir de zéro
              </Button>
            </p>
          )}
          {formError !== undefined && <FormAlert>{formError}</FormAlert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type de test" error={errors.testType}>
              {(control) => (
                <select
                  {...control}
                  autoFocus
                  className={selectClass}
                  value={form.testType}
                  onChange={set('testType')}
                >
                  <option value="">Choisir…</option>
                  {activeOptions('test_type').map((o) => (
                    <option key={o.id} value={o.label}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field
              label="Équipe"
              error={errors.teamName}
              hint={
                options.isSuccess && activeOptions('team').length === 0
                  ? 'Aucune équipe proposée : un valideur les ajoute dans le Catalogue.'
                  : undefined
              }
            >
              {(control) => (
                <select
                  {...control}
                  className={selectClass}
                  value={form.teamName}
                  onChange={set('teamName')}
                >
                  <option value="">Choisir…</option>
                  {activeOptions('team').map((o) => (
                    <option key={o.id} value={o.label}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <label className="flex items-center gap-2 text-[13px] text-label">
            <input
              type="checkbox"
              className="size-4 accent-(--brand)"
              checked={needsPerformance}
              onChange={(event) => {
                setDraft({ ...draft, needsPerformance: event.target.checked });
              }}
            />
            Besoin de performances (tir de charge, volumétrie)
          </label>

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
            label="Date de MEP (optionnelle)"
            error={errors.mepDate}
            hint={
              mep === undefined ? (
                'Utile si les versions ne sont pas encore connues.'
              ) : (
                <span role="status" className="font-medium text-pending">
                  {mep}
                </span>
              )
            }
          >
            {(control) => (
              <Input {...control} type="date" value={form.mepDate} onChange={set('mepDate')} />
            )}
          </Field>

          <Field
            label="Environnement (optionnel)"
            error={errors.envCode}
            hint={
              !datesReady ? (
                'Indique la période pour voir les environnements libres.'
              ) : form.envCode === '' && suggestion.data ? (
                <EnvSuggestionBadge
                  suggestion={suggestion.data}
                  onPick={(envCode) => {
                    setField('envCode', envCode);
                  }}
                />
              ) : (
                `${String(freeCount)} environnement(s) libre(s) sur la période.`
              )
            }
          >
            {(control) => (
              <select
                {...control}
                className={selectClass}
                value={form.envCode}
                onChange={set('envCode')}
              >
                <option value="">Sans préférence : suggestion, le valideur tranche</option>
                {bookable.map((env) => (
                  <option key={env.id} value={env.code}>
                    {env.code === env.label ? env.code : `${env.code} — ${env.label}`}
                    {datesReady && (busy.has(env.code) ? ' · occupé' : ' · libre')}
                  </option>
                ))}
              </select>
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
              <p role="alert" className="text-xs text-danger">
                {errors.apps}
              </p>
            )}
            <Field
              label="Version inconnue ou hors liste : en texte libre"
              error={errors.appsVersionsFreeText}
              hint="Ex. « PLD 4.44 », « Selligent 25.4 »."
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

          <Field label="Commentaire (optionnel)" error={errors.note}>
            {(control) => (
              <Textarea {...control} maxLength={2000} value={form.note} onChange={set('note')} />
            )}
          </Field>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              title="Le brouillon reste enregistré"
              onClick={() => {
                void navigate(-1);
              }}
            >
              Plus tard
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
          <dt className="text-label-2">Type de test</dt>
          <dd>
            {form.testType}
            {needsPerformance && ' · besoin de performances'}
          </dd>
          <dt className="text-label-2">Équipe</dt>
          <dd>{form.teamName}</dd>
          <dt className="text-label-2">Environnement</dt>
          <dd>{envLabel}</dd>
          <dt className="text-label-2">Période</dt>
          <dd>
            {datesReady &&
              formatPeriod({
                startAt: `${form.startDate}T00:00:00Z`,
                endAt: new Date(Date.parse(`${form.endDate}T00:00:00Z`) + DAY_MS).toISOString(),
                allDay: true,
              })}
          </dd>
          {mep !== undefined && (
            <>
              <dt className="text-label-2">Attention</dt>
              <dd className="text-pending">{mep}</dd>
            </>
          )}
        </dl>
      </Modal>
    </AppLayout>
  );
}
