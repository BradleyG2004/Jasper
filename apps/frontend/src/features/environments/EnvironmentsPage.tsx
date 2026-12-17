import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash,
  Undo,
  Upload,
} from 'pixelarticons/react';
import { useMemo, useState } from 'react';
import type * as React from 'react';
import { Link } from 'react-router';
import type { Environment, EnvRelease } from '@eenv/shared';
import {
  environmentInputSchema,
  PROD_ENV_CODE,
  environmentUpdateSchema,
  releaseInputSchema,
} from '@eenv/shared/reservations';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/features/auth/useAuth';
import { FormAlert } from '@/features/auth/FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from '@/features/auth/formErrors';
import { useEnvironments, useOccupations } from '@/hooks/useCalendarData';
import { api } from '@/lib/api';
import { todayDay } from '@/features/grid/lib/weeks';
import { formatDay } from '@/lib/format';
import { cn } from '@/lib/utils';
import { capacityLabel, ENVIRONMENTS_KEY, RELEASES_KEY } from './envDisplay';
import { ImportModal } from '@/features/csv/ImportModal';
import { ReleaseChip } from './ReleaseChip';

const DAY_MS = 86_400_000;
interface EnvForm {
  code: string;
  label: string;
  description: string;
  capacityMode: '' | 'shared' | 'exclusive';
  maxConcurrent: string;
}
const EMPTY_FORM: EnvForm = {
  code: '',
  label: '',
  description: '',
  capacityMode: 'shared',
  maxConcurrent: '5',
};

/** Everything shown on this page is derived from these two queries. */
function useInvalidateEnvironments() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ENVIRONMENTS_KEY }),
      queryClient.invalidateQueries({ queryKey: RELEASES_KEY }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };
}

/** Create (no `environment`) or edit an environment. */
function EnvironmentModal({
  environment,
  open,
  onClose,
}: {
  environment: Environment | null;
  open: boolean;
  onClose: () => void;
}) {
  const invalidate = useInvalidateEnvironments();
  const [form, setForm] = useState<EnvForm>(EMPTY_FORM);
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [prevKey, setPrevKey] = useState<string | null>(null);
  const key = open ? (environment?.id ?? 'new') : null;
  if (key !== prevKey) {
    setPrevKey(key);
    setForm(
      environment
        ? {
            code: environment.code,
            label: environment.label,
            description: environment.description ?? '',
            capacityMode: environment.capacityMode ?? '',
            maxConcurrent:
              environment.maxConcurrent === null ? '' : String(environment.maxConcurrent),
          }
        : EMPTY_FORM,
    );
    setFields({});
    setFormError(undefined);
  }

  const schema = environment ? environmentUpdateSchema : environmentInputSchema;
  const save = useMutation({
    mutationFn: () => {
      if (environment) {
        const { code: _code, ...update } = form;
        return api.updateEnvironment(environment.code, update);
      }
      return api.createEnvironment(form);
    },
    onSuccess: async (saved) => {
      await invalidate();
      toast(environment ? `${saved.code} modifié` : `${saved.code} ajouté`);
      onClose();
    },
    onError: (err) => {
      const { fields: serverFields, message } = describeApiError(err);
      setFields(serverFields);
      setFormError(message);
    },
  });

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = schema.safeParse(form);
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (parsed.success) save.mutate();
  }

  const set =
    (name: keyof EnvForm) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setForm({ ...form, [name]: event.target.value });
    };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={environment ? `Modifier ${environment.code}` : 'Nouvel environnement'}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
        {!environment && (
          <Field label="Code" error={fields.code} hint="Ex. PROJ7 (lettres, chiffres, - ou _)">
            {(control) => <Input {...control} autoFocus value={form.code} onChange={set('code')} />}
          </Field>
        )}
        <Field label="Libellé" error={fields.label}>
          {(control) => <Input {...control} value={form.label} onChange={set('label')} />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Capacité"
            error={fields.capacityMode}
            hint="Non renseignée : aucune alerte de dépassement"
          >
            {(control) => (
              <Select {...control} value={form.capacityMode} onChange={set('capacityMode')}>
                <option value="">Non renseignée</option>
                <option value="shared">Partagé</option>
                <option value="exclusive">Exclusif (une campagne)</option>
              </Select>
            )}
          </Field>
          <Field
            label="Campagnes simultanées max"
            error={fields.maxConcurrent}
            hint="Partagé seulement ; vide = sans limite"
          >
            {(control) => (
              <Input
                {...control}
                type="number"
                min={1}
                max={99}
                inputMode="numeric"
                disabled={form.capacityMode !== 'shared'}
                value={form.capacityMode === 'shared' ? form.maxConcurrent : ''}
                onChange={set('maxConcurrent')}
              />
            )}
          </Field>
        </div>
        <Field label="Description (optionnelle)" error={fields.description}>
          {(control) => (
            <Textarea
              {...control}
              maxLength={2000}
              value={form.description}
              onChange={set('description')}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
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

function ReleaseModal({ envCode, onClose }: { envCode: string | null; onClose: () => void }) {
  const invalidate = useInvalidateEnvironments();
  const [form, setForm] = useState({ releaseLabel: '', installedOn: '' });
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [prevCode, setPrevCode] = useState<string | null>(null);
  if (envCode !== prevCode) {
    setPrevCode(envCode);
    setForm({ releaseLabel: '', installedOn: '' });
    setFields({});
    setFormError(undefined);
  }
  const save = useMutation({
    mutationFn: () => api.addRelease(envCode ?? '', form),
    onSuccess: async (release) => {
      await invalidate();
      toast(`${release.envCode} : ${release.releaseLabel} enregistrée`);
      onClose();
    },
    onError: (err) => {
      const { fields: serverFields, message } = describeApiError(err);
      setFields(serverFields);
      setFormError(message);
    },
  });
  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = releaseInputSchema.safeParse(form);
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (parsed.success) save.mutate();
  }
  return (
    <Modal
      open={envCode !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={`Version P@ sur ${envCode ?? ''}`}
      description="Installée ou prévue : une date future devient la prochaine version."
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Version" error={fields.releaseLabel} hint="Ex. 4.47 ou LIC 4.46.1">
            {(control) => (
              <Input
                {...control}
                autoFocus
                value={form.releaseLabel}
                onChange={(event) => {
                  setForm({ ...form, releaseLabel: event.target.value });
                }}
              />
            )}
          </Field>
          <Field label="Date d’installation" error={fields.installedOn}>
            {(control) => (
              <Input
                {...control}
                type="date"
                value={form.installedOn}
                onChange={(event) => {
                  setForm({ ...form, installedOn: event.target.value });
                }}
              />
            )}
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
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

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-control bg-fill px-2.5 py-1.5">
      <p className="text-[11px] text-label-2">{label}</p>
      <div className="truncate text-[13px] font-semibold text-label tabular-nums">{children}</div>
    </div>
  );
}

function EnvironmentCard({
  environment,
  releases,
  activeCount,
  isValideur,
  onEdit,
  onAddRelease,
}: {
  environment: Environment;
  releases: EnvRelease[];
  activeCount: number;
  isValideur: boolean;
  onEdit: () => void;
  onAddRelease: () => void;
}) {
  const invalidate = useInvalidateEnvironments();
  const [open, setOpen] = useState(false);
  const capacity = capacityLabel(environment);
  const toggleActive = useMutation({
    mutationFn: () => api.setEnvironmentActive(environment.code, !environment.isActive),
    onSuccess: async (saved) => {
      await invalidate();
      toast(
        saved.isActive
          ? `${saved.code} réactivé`
          : `${saved.code} désactivé : il n’apparaît plus au planning`,
      );
    },
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Action impossible', 'error');
    },
  });
  const removeRelease = useMutation({
    mutationFn: (release: EnvRelease) => api.deleteRelease(release.id),
    onSuccess: async () => {
      await invalidate();
      toast('Version retirée');
    },
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Suppression impossible', 'error');
    },
  });
  const ChevronIcon = open ? ChevronDown : ChevronRight;
  const newestFirst = [...releases].reverse();

  return (
    <Card
      className={cn(
        'flex flex-col gap-3 border-t-[3px] border-t-approved p-4',
        !environment.isActive && 'border-t-label-3 opacity-70',
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link
            to={`/environments/${encodeURIComponent(environment.code)}`}
            className="text-[15px] font-semibold text-label hover:text-brand-text"
          >
            {environment.code}
          </Link>
          {environment.label !== environment.code && (
            <p className="truncate text-xs text-label-2">{environment.label}</p>
          )}
        </div>
        {!environment.isActive && <Badge>Inactif</Badge>}
        {capacity ? (
          <Badge variant={environment.capacityMode === 'exclusive' ? 'pending' : 'brand'}>
            {capacity}
          </Badge>
        ) : (
          <Badge title="Capacité non renseignée : pas d’alerte de dépassement">Capacité ?</Badge>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Version">{environment.currentRelease?.releaseLabel ?? '—'}</Stat>
        <Stat label="Prochaine">
          {environment.nextRelease ? (
            <span title={formatDay(environment.nextRelease.installedOn)}>
              {environment.nextRelease.releaseLabel}
            </span>
          ) : (
            '—'
          )}
        </Stat>
        <Stat label="Utilisations en cours">{activeCount}</Stat>
      </div>
      {environment.nextRelease && (
        <p className="-mt-1 text-xs text-label-2">
          {environment.nextRelease.releaseLabel} prévue le{' '}
          {formatDay(environment.nextRelease.installedOn)}
        </p>
      )}
      {environment.description !== null && (
        <p className="text-xs text-label-2">{environment.description}</p>
      )}

      <div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
          className="flex items-center gap-1 text-[13px] font-medium text-label hover:text-brand-text"
        >
          <ChevronIcon className="size-4" aria-hidden />
          Historique des versions ({releases.length})
        </button>
        {open && (
          <ul className="mt-2 flex flex-col divide-y divide-separator rounded-control ring-1 ring-separator">
            {newestFirst.length === 0 && (
              <li className="px-3 py-2 text-xs text-label-2">Aucune version enregistrée.</li>
            )}
            {newestFirst.map((release) => (
              <li key={release.id} className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
                <ReleaseChip
                  release={release}
                  planned={release.id === environment.nextRelease?.id}
                />
                <span className="flex-1 text-xs text-label-2 tabular-nums">
                  {formatDay(release.installedOn)}
                </span>
                {isValideur && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label={`Retirer ${release.releaseLabel}`}
                    disabled={removeRelease.isPending}
                    onClick={() => {
                      if (
                        window.confirm(`Retirer ${release.releaseLabel} de ${environment.code} ?`)
                      )
                        removeRelease.mutate(release);
                    }}
                  >
                    <Trash aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {isValideur && (
        <div className="mt-auto flex flex-wrap gap-1.5 border-t border-separator pt-3">
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <Pencil aria-hidden /> Modifier
          </Button>
          <Button variant="ghost" size="sm" onClick={onAddRelease}>
            <Plus aria-hidden /> Version
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            disabled={toggleActive.isPending}
            onClick={() => {
              void (async () => {
                if (environment.isActive) {
                  const upcoming = await api
                    .occupations({ from: todayDay(), env: environment.code })
                    .catch(() => null);
                  const kept =
                    upcoming === null
                      ? 'Ses campagnes sont conservées'
                      : `Ses ${String(upcoming.length)} campagne(s) en cours ou à venir sont conservées`;
                  const question = `Désactiver ${environment.code} ? ${kept} et restent modifiables ; il disparaît du planning.`;
                  if (!window.confirm(question)) return;
                }
                toggleActive.mutate();
              })();
            }}
          >
            {environment.isActive ? (
              <>
                <Trash aria-hidden /> Désactiver
              </>
            ) : (
              <>
                <Undo aria-hidden /> Réactiver
              </>
            )}
          </Button>
        </div>
      )}
    </Card>
  );
}

export function EnvironmentsPage() {
  const { user } = useAuth();
  const isValideur = user?.role === 'valideur';
  const environments = useEnvironments();
  const releases = useQuery({ queryKey: RELEASES_KEY, queryFn: api.releases });
  const [editing, setEditing] = useState<Environment | 'new' | null>(null);
  const [releaseFor, setReleaseFor] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState('');

  const today = todayDay();
  const range = useMemo(() => {
    const from = `${today}T00:00:00.000Z`;
    return { from, to: new Date(Date.parse(from) + DAY_MS).toISOString() };
  }, [today]);
  const todayOccupations = useOccupations(range, []);
  const activeByEnv = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of todayOccupations.data ?? []) {
      if (o.type.category !== 'utilisation') continue; // interventions are not counted
      counts.set(o.environment.code, (counts.get(o.environment.code) ?? 0) + 1);
    }
    return counts;
  }, [todayOccupations.data]);

  const all = environments.data ?? [];
  const needle = query.trim().toLowerCase();
  const shown = all.filter(
    (e) =>
      (e.isActive || showInactive) &&
      (needle === '' || `${e.code} ${e.label}`.toLowerCase().includes(needle)),
  );
  const inactiveCount = all.filter((e) => !e.isActive).length;
  const prod = all.find((e) => e.code === PROD_ENV_CODE);

  return (
    <AppLayout
      title={`Environnements (${String(all.filter((e) => e.isActive).length)})`}
      actions={
        isValideur && (
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setImporting(true);
              }}
            >
              <Upload aria-hidden /> Importer le planning
            </Button>
            <Button
              onClick={() => {
                setEditing('new');
              }}
            >
              <Plus aria-hidden /> Nouvel environnement
            </Button>
          </div>
        )
      }
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <p className="text-[13px] text-label-2">
          Capacité, version P@ déployée et prochaines installations de chaque environnement. Les
          versions suivent le planning (tableau de l’onglet Param de l’Excel), que les valideurs
          importent ici ; la capacité est à renseigner par les valideurs.
        </p>

        {prod && (prod.currentRelease ?? prod.nextRelease) !== null && (
          <div className="flex flex-wrap items-center gap-x-10 gap-y-3 rounded-card bg-(--mh-ink) px-6 py-4 text-white shadow-soft">
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-white/60 uppercase">
                Production
              </p>
              <p className="text-lg font-semibold">P@ {prod.currentRelease?.releaseLabel ?? '—'}</p>
            </div>
            {prod.nextRelease && (
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-white/60 uppercase">
                  Prochaine MEP
                </p>
                <p className="text-lg font-semibold">
                  P@ {prod.nextRelease.releaseLabel} · {formatDay(prod.nextRelease.installedOn)}
                </p>
              </div>
            )}
          </div>
        )}

        {environments.isError && (
          <p role="alert" className="text-[13px] text-danger">
            Impossible de charger les environnements : {environments.error.message}
          </p>
        )}

        <label className="flex h-9 max-w-sm items-center gap-2 rounded-control bg-fill px-3 text-[13px] text-label-2 ring-1 ring-separator ring-inset focus-within:ring-4 focus-within:ring-ring">
          <Search className="size-4" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            placeholder="Filtrer par code ou libellé (PROJ, CTPM…)"
            aria-label="Filtrer les environnements"
            className="h-full flex-1 bg-transparent text-label outline-none placeholder:text-label-3"
          />
        </label>
        {needle !== '' && shown.length === 0 && (
          <p className="text-[13px] text-label-2">
            Aucun environnement ne correspond à « {query} ».
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((environment) => (
            <EnvironmentCard
              key={environment.id}
              environment={environment}
              releases={(releases.data ?? []).filter((r) => r.envCode === environment.code)}
              activeCount={activeByEnv.get(environment.code) ?? 0}
              isValideur={isValideur}
              onEdit={() => {
                setEditing(environment);
              }}
              onAddRelease={() => {
                setReleaseFor(environment.code);
              }}
            />
          ))}
        </div>

        {isValideur && inactiveCount > 0 && (
          <label className="flex items-center gap-2 text-[13px] text-label">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(event) => {
                setShowInactive(event.target.checked);
              }}
            />
            Afficher les environnements désactivés ({inactiveCount})
          </label>
        )}
      </div>

      <EnvironmentModal
        environment={editing === 'new' ? null : editing}
        open={editing !== null}
        onClose={() => {
          setEditing(null);
        }}
      />
      <ImportModal
        kind="planning"
        open={importing}
        onClose={() => {
          setImporting(false);
        }}
        title="Importer le planning des versions"
        description="Une ligne par version P@, une colonne par environnement, la date d’installation dans la case : le tableau de l’onglet Param de l’Excel."
        help="Le modèle contient le planning actuel : complète-le ou corrige des dates, puis dépose-le tel quel (.xlsx) ou enregistré en « CSV UTF-8 ». L’analyse montre les dates qui changent, les doublons et les versions dans le désordre : tu choisis avant que rien ne soit écrit. Rien n’est jamais supprimé."
        templatePath="/api/env-releases/template"
      />
      <ReleaseModal
        envCode={releaseFor}
        onClose={() => {
          setReleaseFor(null);
        }}
      />
    </AppLayout>
  );
}
