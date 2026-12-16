import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type * as React from 'react';
import type { User } from '@eenv/shared';
import { changePasswordSchema, reasonSchema } from '@eenv/shared/auth';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { RecapDownloadCard } from '@/features/csv/RecapDownloadCard';
import { api } from '@/lib/api';
import { FormAlert } from './FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from './formErrors';
import { PasswordRules } from './PasswordRules';
import { MY_PROMOTION_KEY, PROMOTIONS_KEY } from './promotionKeys';
import { useAuth } from './useAuth';

const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' });

function formatDate(iso: string | null): string {
  return iso === null ? '—' : dateTime.format(new Date(iso));
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[160px_1fr] items-center gap-3 py-2.5 text-[13px]">
      <dt className="text-label-2">{label}</dt>
      <dd className="min-w-0 truncate text-label">{children}</dd>
    </div>
  );
}

function PromotionRequestModal({ open, onOpenChange }: ModalState) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const request = useMutation({
    mutationFn: api.requestPromotion,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PROMOTIONS_KEY });
      toast('Demande envoyée aux valideurs');
      setReason('');
      onOpenChange(false);
    },
    onError: (err) => {
      const { fields, message } = describeApiError(err);
      setError(fields.reason ?? message);
    },
  });

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = reasonSchema.safeParse(reason);
    setError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (parsed.success) request.mutate(parsed.data);
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Devenir valideur"
      description="Les valideurs peuvent créer et modifier les campagnes. Explique ton besoin."
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label="Raison" error={error} hint={`${reason.trim().length} / 500 caractères`}>
          {(control) => (
            <Textarea
              {...control}
              maxLength={500}
              autoFocus
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
              }}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Annuler
          </Button>
          <Button type="submit" disabled={request.isPending}>
            Envoyer la demande
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function PromotionSection({ user }: { user: User }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const mine = useQuery({
    queryKey: MY_PROMOTION_KEY,
    queryFn: api.myPromotion,
    enabled: user.role === 'demandeur',
  });
  const cancel = useMutation({
    mutationFn: api.cancelPromotion,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PROMOTIONS_KEY });
      toast('Demande annulée');
    },
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Annulation impossible', 'error');
    },
  });

  if (user.role === 'valideur') {
    return (
      <p className="text-[13px] text-label-2">
        Tu es valideur : tu peux traiter les demandes de promotion des autres utilisateurs.
      </p>
    );
  }
  if (mine.isPending) return <p className="text-[13px] text-label-2">Chargement…</p>;

  const latest = mine.data;
  if (latest?.status === 'pending') {
    return (
      <div className="flex flex-col gap-3">
        <FormAlert tone="info">
          Ta demande du {formatDate(latest.createdAt)} attend la décision d’un valideur.
        </FormAlert>
        <blockquote className="border-l-2 border-separator pl-3 text-[13px] text-label-2">
          {latest.reason}
        </blockquote>
        <Button
          variant="ghost"
          className="self-start"
          disabled={cancel.isPending}
          onClick={() => {
            cancel.mutate(latest.id);
          }}
        >
          Annuler ma demande
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {latest?.status === 'rejected' && (
        <FormAlert>
          Ta dernière demande a été refusée le {formatDate(latest.decidedAt)}. Motif :{' '}
          {latest.decisionReason}
        </FormAlert>
      )}
      <p className="text-[13px] text-label-2">
        Les demandeurs consultent le calendrier. Pour créer et modifier les campagnes, demande le
        rôle valideur.
      </p>
      <Button
        className="self-start"
        onClick={() => {
          setAsking(true);
        }}
      >
        Demander à devenir valideur
      </Button>
      <PromotionRequestModal open={asking} onOpenChange={setAsking} />
    </div>
  );
}

interface ModalState {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EMPTY_PASSWORDS = { currentPassword: '', newPassword: '', confirm: '' };

function ChangePasswordModal({ open, onOpenChange }: ModalState) {
  const [form, setForm] = useState(EMPTY_PASSWORDS);
  const [fields, setFields] = useState<FieldErrors>({});
  const change = useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      api.changePassword(input.currentPassword, input.newPassword),
    onSuccess: () => {
      toast('Mot de passe modifié. Tes autres sessions sont déconnectées.');
      setForm(EMPTY_PASSWORDS);
      onOpenChange(false);
    },
    onError: (err) => {
      setFields(describeApiError(err).fields);
    },
  });

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [key]: e.target.value });
  };

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = changePasswordSchema.safeParse(form);
    const errors = parsed.success ? {} : fieldErrorsOf(parsed.error.issues);
    if (form.confirm !== form.newPassword) errors.confirm = 'Les mots de passe diffèrent';
    setFields(errors);
    if (parsed.success && errors.confirm === undefined) change.mutate(parsed.data);
  }

  const formError = change.error ? describeApiError(change.error).message : undefined;

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Changer mon mot de passe">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
        <Field label="Mot de passe actuel" error={fields.currentPassword}>
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="current-password"
              autoFocus
              value={form.currentPassword}
              onChange={set('currentPassword')}
            />
          )}
        </Field>
        <Field
          label="Nouveau mot de passe"
          error={fields.newPassword}
          hint={<PasswordRules password={form.newPassword} />}
        >
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="new-password"
              value={form.newPassword}
              onChange={set('newPassword')}
            />
          )}
        </Field>
        <Field label="Confirmer" error={fields.confirm}>
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              onChange={set('confirm')}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Annuler
          </Button>
          <Button type="submit" disabled={change.isPending}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  const [changingPassword, setChangingPassword] = useState(false);
  if (!user) return null; // AuthGuard renders this page only for a signed-in user

  return (
    <AppLayout title="Mon profil">
      <div className="flex max-w-2xl flex-col gap-5">
        <Card>
          <h2 className="mb-2 text-[15px] font-semibold text-label">Compte</h2>
          <dl className="divide-y divide-separator">
            <Row label="Nom affiché">
              <span className="inline-flex items-center gap-2">
                {user.displayName}
                {user.isTestAccount && (
                  <Badge variant="danger" title="Compte de test, à supprimer avant la production">
                    Test
                  </Badge>
                )}
              </span>
            </Row>
            <Row label="Email">{user.email}</Row>
            <Row label="Rôle">
              <Badge variant={user.role === 'valideur' ? 'brand' : 'neutral'}>{user.role}</Badge>
            </Row>
            <Row label="Dernière connexion">{formatDate(user.lastLoginAt)}</Row>
          </dl>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => {
              setChangingPassword(true);
            }}
          >
            Changer mon mot de passe
          </Button>
          <ChangePasswordModal open={changingPassword} onOpenChange={setChangingPassword} />
        </Card>
        <Card>
          <h2 className="mb-3 text-[15px] font-semibold text-label">Rôle valideur</h2>
          <PromotionSection user={user} />
        </Card>
        <RecapDownloadCard />
      </div>
    </AppLayout>
  );
}
