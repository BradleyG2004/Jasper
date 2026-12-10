import {
  Boxes,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  Inbox,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { NavLink } from 'react-router';
import logoUrl from '@/assets/mh-logo-placeholder.svg';
import { useAuth } from '@/features/auth/useAuth';
import { cn } from '@/lib/utils';
import { ThemeToggle } from './ThemeToggle';

interface NavItem {
  label: string;
  icon: LucideIcon;
  to: string;
  valideurOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Calendrier', icon: CalendarDays, to: '/' },
  { label: 'Mes demandes', icon: ClipboardList, to: '/reservations/mine' },
  {
    label: 'Demandes à traiter',
    icon: ClipboardCheck,
    to: '/reservations/inbox',
    valideurOnly: true,
  },
  { label: 'Promotions', icon: Inbox, to: '/promotions', valideurOnly: true },
  { label: 'Catalogue', icon: Boxes, to: '/catalog', valideurOnly: true },
  { label: 'Import / export', icon: FileSpreadsheet, to: '/admin/csv-import', valideurOnly: true },
  { label: 'Profil', icon: UserRound, to: '/profile' },
];

export function Sidebar() {
  const { user } = useAuth();
  const items = NAV_ITEMS.filter((item) => !item.valideurOnly || user?.role === 'valideur');
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-separator bg-sidebar px-3 py-4 md:flex">
      <div className="flex items-center gap-2.5 px-2 pb-6">
        <img src={logoUrl} alt="" className="size-8" />
        <div className="leading-tight">
          <p className="text-[15px] font-semibold tracking-tight text-label">État env</p>
          <p className="text-xs text-label-2">Malakoff Humanis</p>
        </div>
      </div>

      <nav aria-label="Navigation principale" className="flex flex-col gap-0.5">
        {items.map(({ label, icon: Icon, to }) => (
          <NavLink
            key={label}
            to={to}
            end
            className={({ isActive }) =>
              cn(
                'flex h-8 items-center gap-2.5 rounded-control px-2.5 text-[13px] font-medium transition-colors',
                isActive ? 'bg-brand-soft text-brand-text' : 'text-label hover:bg-fill',
              )
            }
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto px-1">
        <p className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wide text-label-3">
          Apparence
        </p>
        <ThemeToggle />
      </div>
    </aside>
  );
}
