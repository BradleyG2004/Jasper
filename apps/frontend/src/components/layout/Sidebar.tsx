import { CalendarDays, type LucideIcon } from 'lucide-react';
import logoUrl from '@/assets/mh-logo-placeholder.svg';
import { cn } from '@/lib/utils';
import { ThemeToggle } from './ThemeToggle';

interface NavItem {
  label: string;
  icon: LucideIcon;
  active: boolean;
}

// Single page in iteration 1.
const NAV_ITEMS: NavItem[] = [{ label: 'Calendrier', icon: CalendarDays, active: true }];

export function Sidebar() {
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
        {NAV_ITEMS.map(({ label, icon: Icon, active }) => (
          <a
            key={label}
            href="/"
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-8 items-center gap-2.5 rounded-control px-2.5 text-[13px] font-medium transition-colors',
              active ? 'bg-brand-soft text-brand-text' : 'text-label hover:bg-fill',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </a>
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
