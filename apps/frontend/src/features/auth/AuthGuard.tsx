import { LoaderCircle, ShieldAlert } from 'lucide-react';
import type * as React from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import type { Role } from '@eenv/shared';
import { Button } from '@/components/ui/button';
import { AuthLayout } from './AuthLayout';
import { useAuth } from './useAuth';

interface AuthGuardProps {
  /** When set, other roles see a 403 page instead of `children`. */
  requiredRole?: Role;
  children: React.ReactNode;
}

/** Renders `children` for a signed-in user; otherwise redirects to /login and back. */
export function AuthGuard({ requiredRole, children }: AuthGuardProps) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="grid h-full place-items-center bg-app" role="status">
        <LoaderCircle className="size-6 animate-spin text-label-3" aria-label="Chargement" />
      </div>
    );
  }
  if (!user) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (requiredRole && user.role !== requiredRole) {
    return (
      <AuthLayout title="Accès réservé" icon={ShieldAlert}>
        <p className="text-[13px] text-label-2">
          Cette page est réservée aux {requiredRole}s. Tu peux demander à le devenir depuis ton
          profil.
        </p>
        <div className="mt-5 flex gap-2">
          <Button asChild>
            <Link to="/">Retour au calendrier</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link to="/profile">Mon profil</Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }
  return children;
}
