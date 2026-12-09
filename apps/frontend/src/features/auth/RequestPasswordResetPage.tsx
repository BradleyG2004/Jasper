import { useMutation } from '@tanstack/react-query';
import type * as React from 'react';
import { useState } from 'react';
import { Link } from 'react-router';
import { requestPasswordResetSchema } from '@eenv/shared/auth';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { api } from '@/lib/api';
import { AuthLayout } from './AuthLayout';
import { FormAlert } from './FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from './formErrors';

export function RequestPasswordResetPage() {
  const [email, setEmail] = useState('');
  const [fields, setFields] = useState<FieldErrors>({});
  const request = useMutation({ mutationFn: api.requestPasswordReset });

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = requestPasswordResetSchema.safeParse({ email });
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (parsed.success) request.mutate(parsed.data.email);
  }

  return (
    <AuthLayout
      title="Mot de passe oublié"
      description="Reçois un lien pour choisir un nouveau mot de passe."
      footer={
        <Link to="/login" className="font-medium text-brand-text hover:underline">
          Retour à la connexion
        </Link>
      }
    >
      {request.isSuccess ? (
        <FormAlert tone="info">
          Si cet email existe, un lien de réinitialisation a été envoyé. Il est valable 1 h.
        </FormAlert>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {request.isError && <FormAlert>{describeApiError(request.error).message}</FormAlert>}
          <Field label="Email" error={fields.email}>
            {(control) => (
              <Input
                {...control}
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                }}
              />
            )}
          </Field>
          <Button type="submit" disabled={request.isPending} className="h-9">
            {request.isPending ? 'Envoi…' : 'Envoyer le lien'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
