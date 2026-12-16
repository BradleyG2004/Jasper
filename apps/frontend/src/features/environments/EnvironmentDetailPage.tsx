import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, ChevronDown, ChevronRight, Plus, Trash } from 'pixelarticons/react';
import { useMemo, useState } from 'react';
import type * as React from 'react';
import { Link, useParams } from 'react-router';
import type { EnvDeployment } from '@eenv/shared';
import { deploymentInputSchema } from '@eenv/shared/reservations';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, Input, Select } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from '@/features/auth/formErrors';
import { useAuth } from '@/features/auth/useAuth';
import { APPLICATIONS_KEY, versionsKey } from '@/features/catalog/catalogKeys';
import { todayDay } from '@/features/grid/lib/weeks';
import { useEnvironments } from '@/hooks/useCalendarData';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { deployedApplications, type DeployedApplication } from './deployments';
import { capacityLabel } from './envDisplay';
import { ReleaseChip } from './ReleaseChip';
import { VacationsCard } from './VacationsCard';

const deploymentsKey = (code: string) => ['environments', code, 'deployments'] as const;

function DeploymentModal({
  envCode,
  open,
  onClose,
}: {
  envCode: string;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const empty = { applicationCode: '', versionId: '', deployedOn: todayDay() };
  const [form, setForm] = useState(empty);
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const applications = useQuery({ queryKey: APPLICATIONS_KEY, queryFn: api.applications });
  const versions = useQuery({
    queryKey: versionsKey(form.applicationCode),
    queryFn: () => api.versions(form.applicationCode),
    enabled: form.applicationCode !== '',
  });
  const close = () => {
    setForm(empty);
    setFields({});
    setFormError(undefined);
    onClose();
  };
  const save = useMutation({
    mutationFn: () => api.addDeployment(envCode, form),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: deploymentsKey(envCode) });
      toast(`${saved.applicationLabel} ${saved.versionLabel} enregistrée sur ${envCode}`);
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
    const parsed = deploymentInputSchema.safeParse(form);
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (parsed.success) save.mutate();
  }
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={`Déploiement sur ${envCode}`}
      description="La version la plus récente devient la version actuelle ; les précédentes restent dans l’historique."
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
        <Field label="Application" error={fields.applicationCode}>
          {(control) => (
            <Select
              {...control}
              autoFocus
              value={form.applicationCode}
              onChange={(event) => {
                setForm({ ...form, applicationCode: event.target.value, versionId: '' });
              }}
            >
              <option value="">Choisir…</option>
              {(applications.data ?? [])
                .filter((a) => a.isActive)
                .map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.label}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Version" error={fields.versionId}>
            {(control) => (
              <Select
                {...control}
                disabled={form.applicationCode === ''}
                value={form.versionId}
                onChange={(event) => {
                  setForm({ ...form, versionId: event.target.value });
                }}
              >
                <option value="">Choisir…</option>
                {(versions.data ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.versionLabel}
                    {v.isDeprecated ? ' (dépréciée)' : ''}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Déployée le" error={fields.deployedOn}>
            {(control) => (
              <Input
                {...control}
                type="date"
                value={form.deployedOn}
                onChange={(event) => {
                  setForm({ ...form, deployedOn: event.target.value });
                }}
              />
            )}
          </Field>
        </div>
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

function DeployedRow({
  app,
  isValideur,
  onRemove,
}: {
  app: DeployedApplication;
  isValideur: boolean;
  onRemove: (deployment: EnvDeployment) => void;
}) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  const rows = open ? [app.current, ...app.previous] : [];
  return (
    <li className="px-4 py-2.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={open}
          disabled={app.previous.length === 0}
          onClick={() => {
            setOpen(!open);
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[13px] font-medium text-label disabled:cursor-default"
        >
          <Chevron
            className={app.previous.length === 0 ? 'invisible size-4' : 'size-4'}
            aria-hidden
          />
          <span className="truncate">{app.applicationLabel}</span>
        </button>
        <Badge variant="brand">{app.current.versionLabel}</Badge>
        <span className="w-28 text-right text-xs text-label-2 tabular-nums">
          depuis le {formatDay(app.current.deployedOn)}
        </span>
      </div>
      {open && (
        <ul className="mt-2 ml-6 flex flex-col divide-y divide-separator rounded-control ring-1 ring-separator">
          {rows.map((d) => (
            <li key={d.id} className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
              <span className="w-16 font-medium">{d.versionLabel}</span>
              <span className="flex-1 text-xs text-label-2 tabular-nums">
                {formatDay(d.deployedOn)}
                {d.createdBy !== null && ` · ${d.createdBy}`}
              </span>
              {isValideur && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={`Retirer le déploiement ${d.versionLabel}`}
                  onClick={() => {
                    onRemove(d);
                  }}
                >
                  <Trash aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** One environment: description, P@ release, deployed versions and their history, vacations. */
export function EnvironmentDetailPage() {
  const { code = '' } = useParams();
  const { user } = useAuth();
  const isValideur = user?.role === 'valideur';
  const queryClient = useQueryClient();
  const environments = useEnvironments();
  const environment = environments.data?.find((e) => e.code === code);
  const deployments = useQuery({
    queryKey: deploymentsKey(code),
    queryFn: () => api.deployments(code),
    enabled: code !== '',
  });
  const apps = useMemo(() => deployedApplications(deployments.data ?? []), [deployments.data]);
  const [deploying, setDeploying] = useState(false);
  const remove = useMutation({
    mutationFn: (d: EnvDeployment) => api.deleteDeployment(d.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: deploymentsKey(code) });
      toast('Déploiement retiré de l’historique');
    },
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Suppression impossible', 'error');
    },
  });
  const capacity = environment ? capacityLabel(environment) : null;

  return (
    <AppLayout
      title={environment ? `${environment.code} · ${environment.label}` : code}
      actions={
        <Button variant="secondary" asChild>
          <Link to={`/?view=grid&envs=${encodeURIComponent(code)}`}>
            <Calendar aria-hidden /> Voir le calendrier de {code}
          </Link>
        </Button>
      }
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-5">
        <Link to="/environments" className="text-[13px] text-label-2 hover:text-brand-text">
          ← Tous les environnements
        </Link>
        {environments.isSuccess && !environment && (
          <Card role="alert" className="text-[13px] text-danger">
            Environnement {code} introuvable.
          </Card>
        )}
        {environment && (
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-label-2">
                {environment.description ?? 'Pas de description.'}
              </p>
            </div>
            {!environment.isActive && <Badge>Inactif</Badge>}
            {capacity !== null && <Badge variant="brand">{capacity}</Badge>}
            <ReleaseChip release={environment.currentRelease} />
          </Card>
        )}

        <Card className="p-0">
          <header className="flex items-center gap-2 border-b border-separator px-4 py-3">
            <h2 className="flex-1 text-[15px] font-semibold text-label">
              Applications déployées ({apps.length})
            </h2>
            {isValideur && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setDeploying(true);
                }}
              >
                <Plus aria-hidden /> Déploiement
              </Button>
            )}
          </header>
          {deployments.isError && (
            <p role="alert" className="p-4 text-[13px] text-danger">
              Impossible de charger les déploiements : {deployments.error.message}
            </p>
          )}
          {deployments.isSuccess && apps.length === 0 && (
            <EmptyState icon={Calendar} seed={13}>
              Aucune version enregistrée sur {code}.
              {isValideur && ' Ajoute un déploiement pour suivre ses versions.'}
            </EmptyState>
          )}
          <ul className="divide-y divide-separator">
            {apps.map((app) => (
              <DeployedRow
                key={app.applicationCode}
                app={app}
                isValideur={isValideur}
                onRemove={(d) => {
                  if (window.confirm(`Retirer ${d.applicationLabel} ${d.versionLabel} ?`)) {
                    remove.mutate(d);
                  }
                }}
              />
            ))}
          </ul>
          <p className="border-t border-separator px-4 py-2 text-[11px] text-label-2">
            Historique : clique sur une application pour voir ses versions précédentes.
          </p>
        </Card>

        <VacationsCard envCode={code} isValideur={isValideur} />
      </div>
      {isValideur && (
        <DeploymentModal
          envCode={code}
          open={deploying}
          onClose={() => {
            setDeploying(false);
          }}
        />
      )}
    </AppLayout>
  );
}
