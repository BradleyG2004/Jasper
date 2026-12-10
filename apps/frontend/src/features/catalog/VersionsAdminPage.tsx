import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'pixelarticons/react';
import { useState } from 'react';
import type * as React from 'react';
import { Link, useParams } from 'react-router';
import type { ApplicationVersion } from '@eenv/shared';
import { versionInputSchema } from '@eenv/shared/reservations';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from '@/features/auth/formErrors';
import { api } from '@/lib/api';
import { APPLICATIONS_KEY, versionsKey } from './catalogKeys';

const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });

function VersionModal({
  appCode,
  version,
  open,
  onClose,
}: {
  appCode: string;
  version: ApplicationVersion | null;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ versionLabel: '', releasedAt: '' });
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [prevKey, setPrevKey] = useState<string | null>(null);
  const key = open ? (version?.id ?? 'new') : null;
  if (key !== prevKey) {
    setPrevKey(key);
    setForm({ versionLabel: version?.versionLabel ?? '', releasedAt: version?.releasedAt ?? '' });
    setFields({});
    setFormError(undefined);
  }

  const save = useMutation({
    mutationFn: () => {
      const input = versionInputSchema.parse(form);
      return version
        ? api.updateVersion(appCode, version.id, input)
        : api.createVersion(appCode, input);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: APPLICATIONS_KEY });
      toast(`Version ${saved.versionLabel} enregistrée`);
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
    const parsed = versionInputSchema.safeParse(form);
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (parsed.success) save.mutate();
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={
        version ? `Modifier la version ${version.versionLabel}` : `Nouvelle version de ${appCode}`
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
        <Field label="Version" error={fields.versionLabel}>
          {(control) => (
            <Input
              {...control}
              autoFocus
              maxLength={60}
              value={form.versionLabel}
              onChange={(e) => {
                setForm({ ...form, versionLabel: e.target.value });
              }}
            />
          )}
        </Field>
        <Field label="Date de sortie (optionnelle)" error={fields.releasedAt}>
          {(control) => (
            <Input
              {...control}
              type="date"
              value={form.releasedAt}
              onChange={(e) => {
                setForm({ ...form, releasedAt: e.target.value });
              }}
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

export function VersionsAdminPage() {
  const { code = '' } = useParams();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ApplicationVersion | 'new' | null>(null);
  const versions = useQuery({ queryKey: versionsKey(code), queryFn: () => api.versions(code) });
  const deprecate = useMutation({
    mutationFn: (id: string) => api.deprecateVersion(code, id),
    onSuccess: async (version) => {
      await queryClient.invalidateQueries({ queryKey: APPLICATIONS_KEY });
      toast(`Version ${version.versionLabel} dépréciée`);
    },
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Dépréciation impossible', 'error');
    },
  });

  return (
    <AppLayout
      title={`Versions de ${code}`}
      actions={
        <Button
          onClick={() => {
            setEditing('new');
          }}
        >
          <Plus aria-hidden /> Nouvelle version
        </Button>
      }
    >
      <div className="flex max-w-3xl flex-col gap-3">
        <Button asChild variant="ghost" size="sm" className="self-start">
          <Link to="/catalog">
            <ArrowLeft aria-hidden /> Catalogue
          </Link>
        </Button>
        <Card className="p-0">
          {versions.isError && (
            <p role="alert" className="p-5 text-[13px] text-humanis">
              {versions.error.message}
            </p>
          )}
          {versions.data?.length === 0 && (
            <p className="p-5 text-[13px] text-label-2">Aucune version pour l’instant.</p>
          )}
          <ul className="divide-y divide-separator">
            {versions.data?.map((version) => (
              <li key={version.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                <span className="min-w-20 font-medium text-label">{version.versionLabel}</span>
                <span className="flex-1 text-label-2">
                  {version.releasedAt
                    ? `Sortie le ${day.format(new Date(version.releasedAt))}`
                    : 'Date de sortie inconnue'}
                </span>
                {version.isDeprecated && <Badge>Dépréciée</Badge>}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditing(version);
                  }}
                >
                  Modifier
                </Button>
                {!version.isDeprecated && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={deprecate.isPending}
                    onClick={() => {
                      deprecate.mutate(version.id);
                    }}
                  >
                    Déprécier
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <VersionModal
        appCode={code}
        version={editing === 'new' ? null : editing}
        open={editing !== null}
        onClose={() => {
          setEditing(null);
        }}
      />
    </AppLayout>
  );
}
