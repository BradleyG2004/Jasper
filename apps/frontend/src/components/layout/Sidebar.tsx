import type { Role } from '@eenv/shared';
import { motion } from 'framer-motion';
import type { ComponentType, SVGProps } from 'react';
import {
  ArrowBarLeft,
  ArrowBarRight,
  Blocks,
  CalendarWeeks,
  ChartBarBig,
  Clipboard,
  Clock,
  ClipboardNote,
  FileText,
  Inbox,
  Server,
  Sparkles,
  User as UserIcon,
} from 'pixelarticons/react';
import { NavLink } from 'react-router';
import logoUrl from '@/assets/mh-logo-placeholder.svg';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { useAuth } from '@/features/auth/useAuth';
import { useStoredFlag } from '@/hooks/useStoredFlag';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { NEON_KEY } from './NeonBackground';
import { ThemeToggle } from './ThemeToggle';

interface NavItem {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  to: string;
  /** Shown to this role only. */
  only?: Role;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Tableau de bord', icon: ChartBarBig, to: '/dashboard' },
  { label: 'Calendrier', icon: CalendarWeeks, to: '/' },
  { label: 'Environnements', icon: Server, to: '/environments' },
  // A valideur books directly (occupations), so has no requests of their own.
  { label: 'Mes demandes', icon: Clipboard, to: '/reservations/mine', only: 'demandeur' },
  {
    label: 'Demandes à traiter',
    icon: ClipboardNote,
    to: '/reservations/inbox',
    only: 'valideur',
  },
  { label: 'Historique', icon: Clock, to: '/history', only: 'valideur' },
  { label: 'Promotions', icon: Inbox, to: '/promotions', only: 'valideur' },
  { label: 'Catalogue', icon: Blocks, to: '/catalog', only: 'valideur' },
  { label: 'Import / export', icon: FileText, to: '/admin/csv-import', only: 'valideur' },
  { label: 'Profil', icon: UserIcon, to: '/profile' },
];

/** Tooltip only when the label is hidden. */
function MaybeTooltip({
  show,
  label,
  children,
}: {
  show: boolean;
  label: string;
  children: React.ReactElement;
}) {
  return show ? (
    <Tooltip label={label} side="right">
      {children}
    </Tooltip>
  ) : (
    children
  );
}

export function Sidebar() {
  const { user } = useAuth();
  const [collapsed, setCollapsed] = useStoredFlag('sidebar_collapsed', false);
  const [neon, setNeon] = useStoredFlag(NEON_KEY, true);
  const items = NAV_ITEMS.filter((item) => !item.only || item.only === user?.role);
  const ToggleIcon = collapsed ? ArrowBarRight : ArrowBarLeft;
  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 56 : 240 }}
      transition={spring}
      className="hidden shrink-0 flex-col overflow-hidden border-r border-separator bg-sidebar px-2 py-4 md:flex"
    >
      <div className={cn('flex items-center gap-2.5 pb-6', collapsed ? 'flex-col px-0' : 'px-2')}>
        <img src={logoUrl} alt="" className="size-8 shrink-0" />
        {!collapsed && (
          <div className="min-w-0 flex-1 leading-tight">
            <p className="font-display text-[15px] font-semibold text-label">État env</p>
            <p className="text-xs text-label-2">Malakoff Humanis</p>
          </div>
        )}
        <MaybeTooltip show={collapsed} label="Déplier le menu">
          <Button
            variant="ghost"
            size="icon"
            aria-label={collapsed ? 'Déplier le menu' : 'Replier le menu'}
            aria-expanded={!collapsed}
            onClick={() => {
              setCollapsed(!collapsed);
            }}
          >
            <ToggleIcon aria-hidden />
          </Button>
        </MaybeTooltip>
      </div>

      <nav aria-label="Navigation principale" className="flex flex-col gap-0.5">
        {items.map(({ label, icon: Icon, to }) => (
          <MaybeTooltip key={label} show={collapsed} label={label}>
            <NavLink
              to={to}
              end
              aria-label={collapsed ? label : undefined}
              className={({ isActive }) =>
                cn(
                  'flex h-8 items-center gap-2.5 rounded-control px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors',
                  collapsed && 'justify-center px-0',
                  isActive ? 'bg-brand-soft text-brand-text' : 'text-label hover:bg-fill',
                )
              }
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              {!collapsed && label}
            </NavLink>
          </MaybeTooltip>
        ))}
      </nav>

      <div className={cn('mt-auto flex flex-col gap-2', collapsed ? 'items-center' : 'px-1')}>
        {!collapsed && (
          <p className="px-1 text-[11px] font-medium tracking-wide text-label-3 uppercase">
            Apparence
          </p>
        )}
        <ThemeToggle compact={collapsed} />
        {collapsed ? (
          <Tooltip label={neon ? 'Fond animé : activé' : 'Fond animé : désactivé'} side="right">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Fond animé"
              aria-pressed={neon}
              onClick={() => {
                setNeon(!neon);
              }}
            >
              <Sparkles aria-hidden className={neon ? 'text-humanis' : undefined} />
            </Button>
          </Tooltip>
        ) : (
          <label className="flex items-center gap-2 px-1 text-[13px] text-label">
            <input
              type="checkbox"
              checked={neon}
              onChange={(event) => {
                setNeon(event.target.checked);
              }}
            />
            Fond animé
          </label>
        )}
      </div>
    </motion.aside>
  );
}
