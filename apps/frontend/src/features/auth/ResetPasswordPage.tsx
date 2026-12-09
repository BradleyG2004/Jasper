import { useMutation } from '@tanstack/react-query';
import type * as React from 'react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { resetPasswordSchema } from '@eenv/shared/auth';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { AuthLayout } from './AuthLayout';
import { FormAlert } from './FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from './formErrors';
import { PasswordRules } from './PasswordRules';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fields, setFields] = useState<FieldErrors>({});
  const reset = useMutation({
    mutationFn: (input: { token: string; password: string }) =>
      api.resetPassword(input.token, input.password),
    onSuccess: () => {
      toast('Mot de passe modifié, connecte-toi');
      void navigate('/login', { replace: true });
    },
    onError: (err) => {
      setFields(describeApiError(err).fields);
    },
  });

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = resetPasswordSchema.safeParse({ token, password });
    const errors = parsed.success ? {} : fieldErrorsOf(parsed.error.issues);
    if (confirm !== password) errors.confirm = 'Les mots de passe diffèrent';
    setFields(errors);
    if (parsed.success && errors.confirm === undefined) reset.mutate(parsed.data);
  }

  const formError =
    fields.token ?? (reset.error ? describeApiError(reset.error).message : undefined);

  return (
    <AuthLayout
      title="Nouveau mot de passe"
      footer={
        <Link to="/auth/forgot-password" className="font-medium text-brand-text hover:underline">
          Demander un nouveau lien
        </Link>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
        <Field
          label="Nouveau mot de passe"
          error={fields.password}
          hint={<PasswordRules password={password} />}
        >
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="new-password"
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
              }}
            />
          )}
        </Field>
        <Field label="Confirmer" error={fields.confirm}>
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
              }}
            />
          )}
        </Field>
        <Button type="submit" disabled={reset.isPending} className="h-9">
          {reset.isPending ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
      </form>
    </AuthLayout>
  );
}
