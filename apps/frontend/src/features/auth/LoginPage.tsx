import { useMutation } from '@tanstack/react-query';
import type * as React from 'react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { LoginLockDetails } from '@eenv/shared';
import { loginSchema } from '@eenv/shared/auth';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { api, ApiError } from '@/lib/api';
import { AuthLayout } from './AuthLayout';
import { FormAlert } from './FormAlert';
import { describeApiError, fieldErrorsOf, type FieldErrors } from './formErrors';
import { safeNext, setCurrentUser, useAuth } from './useAuth';

/** Login lock countdown: minutes left, refreshed every 15 s; 0 once the lock is over. */
function useLockCountdown(): { minutesLeft: number; lockFor: (seconds: number) => void } {
  const [lock, setLock] = useState<{ until: number; now: number } | null>(null);
  const until = lock?.until;
  useEffect(() => {
    if (until === undefined) return;
    const timer = window.setInterval(() => {
      setLock({ until, now: Date.now() });
    }, 15_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [until]);
  return {
    minutesLeft: lock ? Math.max(0, Math.ceil((lock.until - lock.now) / 60_000)) : 0,
    lockFor: (seconds) => {
      const now = Date.now();
      setLock({ until: now + seconds * 1000, now });
    },
  };
}

export function LoginPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const next = safeNext(useLocation().search);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fields, setFields] = useState<FieldErrors>({});
  const { minutesLeft, lockFor } = useLockCountdown();

  const login = useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      api.login(email, password),
    onSuccess: (signedIn) => {
      setCurrentUser(signedIn);
      void navigate(next, { replace: true });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'LOGIN_LOCKED') {
        lockFor((err.details as LoginLockDetails).retryAfterSeconds);
      }
      setFields(describeApiError(err).fields);
    },
  });

  if (user) return <Navigate to={next} replace />;

  const locked = minutesLeft > 0;
  const formError =
    login.error && !(login.error instanceof ApiError && login.error.code === 'LOGIN_LOCKED')
      ? describeApiError(login.error).message
      : undefined;

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = loginSchema.safeParse({ email, password });
    setFields(parsed.success ? {} : fieldErrorsOf(parsed.error.issues));
    if (parsed.success) login.mutate(parsed.data);
  }

  return (
    <AuthLayout
      title="Connexion"
      description="Suivi d’occupation des environnements"
      footer={
        <p>
          Pas encore de compte ?{' '}
          <Link to="/signup" className="font-medium text-brand-text hover:underline">
            Créer un compte
          </Link>
        </p>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {locked && (
          <FormAlert>
            Trop de tentatives. Réessaie dans {minutesLeft} min, ou réinitialise ton mot de passe.
          </FormAlert>
        )}
        {formError !== undefined && <FormAlert>{formError}</FormAlert>}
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
        <Field label="Mot de passe" error={fields.password}>
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
              }}
            />
          )}
        </Field>
        <Link
          to="/auth/forgot-password"
          className="-mt-2 self-end text-xs font-medium text-brand-text hover:underline"
        >
          Mot de passe oublié ?
        </Link>
        <Button type="submit" disabled={login.isPending || locked} className="h-9">
          {login.isPending ? 'Connexion…' : 'Se connecter'}
        </Button>
      </form>
    </AuthLayout>
  );
}
