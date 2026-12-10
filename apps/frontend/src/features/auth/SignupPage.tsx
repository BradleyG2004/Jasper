import { useMutation } from '@tanstack/react-query';
import type * as React from 'react';
import { MailOpen } from 'pixelarticons/react';
import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { ALLOWED_EMAIL_DOMAIN, signupSchema, type SignupInput } from '@eenv/shared/auth';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { api } from '@/lib/api';
import { AuthLayout } from './AuthLayout';
import { FormAlert } from './FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from './formErrors';
import { PasswordRules } from './PasswordRules';
import { useAuth } from './useAuth';

const loginLink = (
  <Link to="/login" className="font-medium text-brand-text hover:underline">
    Se connecter
  </Link>
);

export function SignupPage() {
  const { user } = useAuth();
  const [form, setForm] = useState({ email: '', displayName: '', password: '', confirm: '' });
  const [fields, setFields] = useState<FieldErrors>({});
  const signup = useMutation({
    mutationFn: (input: SignupInput) => api.signup(input),
    onError: (err) => {
      setFields(describeApiError(err).fields);
    },
  });

  if (user) return <Navigate to="/" replace />;

  if (signup.isSuccess) {
    return (
      <AuthLayout title="Vérifie ta boîte mail" icon={MailOpen} footer={loginLink}>
        <p className="text-[13px] text-label-2">
          Un email de vérification t’a été envoyé à <strong>{signup.data.email}</strong>. Ouvre le
          lien (valable 24 h) pour activer ton compte, puis connecte-toi.
        </p>
      </AuthLayout>
    );
  }

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [key]: e.target.value });
  };

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = signupSchema.safeParse(form);
    const errors = parsed.success ? {} : fieldErrorsOf(parsed.error.issues);
    if (form.confirm !== form.password) errors.confirm = 'Les mots de passe diffèrent';
    setFields(errors);
    if (parsed.success && errors.confirm === undefined) signup.mutate(parsed.data);
  }

  const formError = signup.error ? describeApiError(signup.error).message : undefined;

  return (
    <AuthLayout
      title="Créer un compte"
      description={`Avec ton adresse @${ALLOWED_EMAIL_DOMAIN}. Tu pourras consulter le calendrier et demander à devenir valideur.`}
      footer={<p>Déjà un compte ? {loginLink}</p>}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
        <Field label="Email professionnel" error={fields.email}>
          {(control) => (
            <Input
              {...control}
              type="email"
              autoComplete="email"
              autoFocus
              placeholder={`prenom.nom@${ALLOWED_EMAIL_DOMAIN}`}
              value={form.email}
              onChange={set('email')}
            />
          )}
        </Field>
        <Field label="Nom affiché" error={fields.displayName}>
          {(control) => (
            <Input
              {...control}
              autoComplete="name"
              value={form.displayName}
              onChange={set('displayName')}
            />
          )}
        </Field>
        <Field
          label="Mot de passe"
          error={fields.password}
          hint={<PasswordRules password={form.password} />}
        >
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={set('password')}
            />
          )}
        </Field>
        <Field label="Confirmer le mot de passe" error={fields.confirm}>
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
        <Button type="submit" disabled={signup.isPending} className="h-9">
          {signup.isPending ? 'Création…' : 'Créer mon compte'}
        </Button>
      </form>
    </AuthLayout>
  );
}
