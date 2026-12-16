import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Inbox, Logout, User as UserIcon } from 'pixelarticons/react';
import { DropdownMenu } from 'radix-ui';
import { Link, useNavigate } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { menuItemClass } from '@/components/ui/menu';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { PENDING_PROMOTIONS_KEY } from './promotionKeys';
import { signOut, useAuth } from './useAuth';

/** "Promotions (N)" for valideurs, shown only while requests wait. */
function PendingPromotionsLink() {
  const { data } = useQuery({
    queryKey: PENDING_PROMOTIONS_KEY,
    queryFn: () => api.promotions('pending'),
  });
  const count = data?.length ?? 0;
  if (count === 0) return null;
  return (
    <Button asChild variant="secondary" size="sm">
      <Link to="/promotions">
        <Inbox aria-hidden />
        Promotions ({count})
      </Link>
    </Button>
  );
}

/** Top-bar identity: display name + role, with Profil / Déconnexion. */
export function UserMenu() {
  const { user } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  async function logout() {
    try {
      await signOut();
      void navigate('/login', { replace: true });
    } catch {
      toast('Déconnexion impossible : l’API est-elle lancée ?', 'error');
    }
  }

  return (
    <div className="flex items-center gap-2">
      {user.role === 'valideur' && <PendingPromotionsLink />}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button variant="ghost" className="gap-2 px-2">
            <UserIcon aria-hidden />
            <span className="max-w-40 truncate">{user.displayName}</span>
            {user.isTestAccount && (
              <Badge variant="danger" title="Compte de test, à supprimer avant la production">
                Test
              </Badge>
            )}
            <Badge variant={user.role === 'valideur' ? 'brand' : 'neutral'}>{user.role}</Badge>
            <ChevronDown className="size-3.5 text-label-2" aria-hidden />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="z-50 min-w-48 rounded-control surface-elevated p-1 shadow-float ring-1 ring-separator"
          >
            <DropdownMenu.Label className="truncate px-2 py-1.5 text-xs text-label-2">
              {user.email}
            </DropdownMenu.Label>
            <DropdownMenu.Item className={menuItemClass} onSelect={() => void navigate('/profile')}>
              <UserIcon className="size-4" aria-hidden /> Profil
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="my-1 h-px bg-separator" />
            <DropdownMenu.Item className={menuItemClass} onSelect={() => void logout()}>
              <Logout className="size-4" aria-hidden /> Déconnexion
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
