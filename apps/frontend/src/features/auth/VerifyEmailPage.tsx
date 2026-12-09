import { useMutation } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { AuthLayout } from './AuthLayout';
import { FormAlert } from './FormAlert';
import { describeApiError } from './formErrors';

/** Landing page of the verification link: consumes the token, then sends to /login. */
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const verify = useMutation({
    mutationFn: api.verifyEmail,
    onSuccess: () => {
      toast('Email vérifié, connecte-toi');
      void navigate('/login', { replace: true });
    },
  });
  const { mutate } = verify;
  // The token is single-use: StrictMode's second effect run must not post it again.
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    mutate(token);
  }, [mutate, token]);

  return (
    <AuthLayout title="Vérification de l’email">
      {verify.isError ? (
        <div className="flex flex-col gap-4">
          <FormAlert>
            {describeApiError(verify.error).message ?? 'Lien invalide ou incomplet.'}
          </FormAlert>
          <p className="text-[13px] text-label-2">
            Si ton compte est déjà vérifié, connecte-toi. Sinon, « Mot de passe oublié » vérifie
            aussi ton adresse.
          </p>
          <Button asChild className="h-9">
            <Link to="/login">Aller à la connexion</Link>
          </Button>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-[13px] text-label-2" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> Vérification en cours…
        </p>
      )}
    </AuthLayout>
  );
}
