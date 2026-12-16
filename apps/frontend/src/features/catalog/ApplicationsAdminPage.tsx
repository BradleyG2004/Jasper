import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'pixelarticons/react';
import { useState } from 'react';
import type * as React from 'react';
import { Link } from 'react-router';
import type { Application } from '@eenv/shared';
import { applicationInputSchema, applicationUpdateSchema } from '@eenv/shared/reservations';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from '@/features/auth/formErrors';
import { api } from '@/lib/api';
import { RequestOptionsCard } from './RequestOptionsCard';
import { APPLICATIONS_KEY } from './catalogKeys';

const EMPTY = { code: '', label: '', trigram: '', description: '' };

/** Create (no `application`) or edit; an edit sends every field, blanks clear them. */
function ApplicationModal({
  application,
  open,
  onClose,
}: {
  application: Application | null;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [prevKey, setPrevKey] = useState<string | null>(null);
  // Reset the form whenever the modal opens on another application (or on creation).
  const key = open ? (application?.id ?? 'new') : null;
  if (key !== prevKey) {
    setPrevKey(key);
    setForm(
      application
        ? {
            code: application.code,
            label: application.label,
            trigram: application.trigram ?? '',
            description: application.description ?? '',
          }
        : EMPTY,
    );
    setFields({});
    setFormError(undefined);
  }

  const save = useMutation({
    mutationFn: () => {
      if (application) {
        const { code: _code, ...update } = form;
        return api.updateApplication(application.code, applicationUpdateSchema.parse(update));
      }
      return api.createApplication(applicationInputSchema.parse(form));
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: APPLICATIONS_KEY });
      toast(application ? `${saved.code} modifiée` : `${saved.code} ajoutée au catalogue`);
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
    const schema = application ? applicationUpdateSchema : applicationInputSchema;
    const parsed = schema.safeParse(form);
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (parsed.success) save.mutate();
  }

  const set =
    (name: keyof typeof EMPTY) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setForm({ ...form, [name]: event.target.value });
    };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={application ? `Modifier ${application.code}` : 'Nouvelle application'}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
        {!application && (
          <Field label="Code" error={fields.code} hint="Ex. PLEIADE-GD (lettres, chiffres, - ou _)">
            {(control) => <Input {...control} autoFocus value={form.code} onChange={set('code')} />}
          </Field>
        )}
        <Field label="Libellé" error={fields.label}>
          {(control) => <Input {...control} value={form.label} onChange={set('label')} />}
        </Field>
        <Field label="Trigramme (optionnel)" error={fields.trigram}>
          {(control) => (
            <Input {...control} maxLength={3} value={form.trigram} onChange={set('trigram')} />
          )}
        </Field>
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

export function ApplicationsAdminPage() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Application | 'new' | null>(null);
  const applications = useQuery({ queryKey: APPLICATIONS_KEY, queryFn: api.applications });
  const deactivate = useMutation({
    mutationFn: api.deactivateApplication,
    onSuccess: async (app) => {
      await queryClient.invalidateQueries({ queryKey: APPLICATIONS_KEY });
      toast(`${app.code} désactivée : elle n’est plus proposée dans les demandes`);
    },
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Désactivation impossible', 'error');
    },
  });

  return (
    <AppLayout
      title="Catalogue"
      actions={
        <Button
          onClick={() => {
            setEditing('new');
          }}
        >
          <Plus aria-hidden /> Nouvelle application
        </Button>
      }
    >
      <Card className="max-w-4xl overflow-x-auto p-0">
        {applications.isError && (
          <p role="alert" className="p-5 text-[13px] text-danger">
            Impossible de charger le catalogue : {applications.error.message}
          </p>
        )}
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-separator text-xs text-label-2">
            <tr>
              <th className="px-4 py-2.5 font-medium">Code</th>
              <th className="px-4 py-2.5 font-medium">Libellé</th>
              <th className="px-4 py-2.5 font-medium">Trigramme</th>
              <th className="px-4 py-2.5 font-medium">Statut</th>
              <th className="px-4 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {applications.data?.map((app) => (
              <tr key={app.id} className={app.isActive ? '' : 'text-label-2'}>
                <td className="px-4 py-2.5 font-medium">
                  <Link
                    to={`/catalog/${encodeURIComponent(app.code)}`}
                    className="text-brand-text hover:underline"
                  >
                    {app.code}
                  </Link>
                </td>
                <td className="px-4 py-2.5">{app.label}</td>
                <td className="px-4 py-2.5">{app.trigram ?? '—'}</td>
                <td className="px-4 py-2.5">
                  {app.isActive ? (
                    <Badge variant="approved">Active</Badge>
                  ) : (
                    <Badge>Inactive</Badge>
                  )}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex justify-end gap-1">
                    <Button asChild variant="ghost" size="sm">
                      <Link to={`/catalog/${encodeURIComponent(app.code)}`}>Versions</Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditing(app);
                      }}
                    >
                      Modifier
                    </Button>
                    {app.isActive && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={deactivate.isPending}
                        onClick={() => {
                          if (
                            window.confirm(`Désactiver ${app.code} ? Elle ne sera plus proposée.`)
                          ) {
                            deactivate.mutate(app.code);
                          }
                        }}
                      >
                        Désactiver
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="mt-5 grid max-w-4xl gap-5 md:grid-cols-2">
        <RequestOptionsCard kind="test_type" />
        <RequestOptionsCard kind="team" />
      </div>
      <ApplicationModal
        application={editing === 'new' ? null : editing}
        open={editing !== null}
        onClose={() => {
          setEditing(null);
        }}
      />
    </AppLayout>
  );
}
