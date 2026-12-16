import type { Occupation } from '@eenv/shared';
import { Search } from 'pixelarticons/react';
import { useMemo, useState } from 'react';
import { EmptyState } from '@/components/ui/empty-state';
import { formatPeriod } from '@/lib/format';
import { cn } from '@/lib/utils';
import { TypeIcon } from './TypeIcon';

type SortKey = 'start' | 'env' | 'title' | 'type';

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'title', label: 'Campagne' },
  { key: 'env', label: 'Environnement' },
  { key: 'type', label: 'Type' },
  { key: 'start', label: 'Période' },
];

function compare(a: Occupation, b: Occupation, key: SortKey): number {
  switch (key) {
    case 'env':
      return a.environment.code.localeCompare(b.environment.code, 'fr');
    case 'title':
      return a.title.localeCompare(b.title, 'fr');
    case 'type':
      return a.type.label.localeCompare(b.type.label, 'fr');
    case 'start':
      return a.startAt.localeCompare(b.startAt) || a.endAt.localeCompare(b.endAt);
  }
}

/** "En cours", "À venir" or "Terminée", from the dates (the Excel's Statut column is empty). */
function situation(o: Occupation, now: number): { label: string; className: string } {
  if (Date.parse(o.endAt) <= now) return { label: 'Terminée', className: 'text-label-3' };
  if (Date.parse(o.startAt) > now) return { label: 'À venir', className: 'text-pending' };
  return { label: 'En cours', className: 'text-approved' };
}

/** Sortable table of the occupations of the window, same filters as the grid. */
export function ListView({
  occupations,
  onOccupationClick,
}: {
  occupations: readonly Occupation[];
  onOccupationClick: (occupation: Occupation) => void;
}) {
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'start', asc: true });
  const rows = useMemo(
    () => [...occupations].sort((a, b) => (sort.asc ? 1 : -1) * compare(a, b, sort.key)),
    [occupations, sort],
  );
  // Fixed at mount: "En cours / À venir" need not tick while the page stays open.
  const [now] = useState(() => Date.now());

  return (
    <div className="max-h-[calc(100dvh-15rem)] min-h-64 overflow-auto rounded-control">
      <table className="w-full text-left text-[13px]">
        <thead className="sticky top-0 z-10 bg-surface text-xs text-label-2 shadow-[0_1px_0_var(--sep)]">
          <tr>
            {COLUMNS.map((column) => {
              const active = sort.key === column.key;
              return (
                <th
                  key={column.key}
                  className="px-3 py-2.5 font-medium"
                  aria-sort={active ? (sort.asc ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    className={cn(
                      'flex items-center gap-1 hover:text-label',
                      active && 'text-label',
                    )}
                    onClick={() => {
                      setSort({ key: column.key, asc: active ? !sort.asc : true });
                    }}
                  >
                    {column.label}
                    <span aria-hidden className="text-[10px]">
                      {active ? (sort.asc ? '▲' : '▼') : ''}
                    </span>
                  </button>
                </th>
              );
            })}
            <th className="px-3 py-2.5 font-medium">Interlocuteur</th>
            <th className="px-3 py-2.5 font-medium">Situation</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-separator">
          {rows.map((o) => {
            const state = situation(o, now);
            return (
              <tr
                key={o.id}
                tabIndex={0}
                className="cursor-pointer transition-colors hover:bg-fill focus-visible:bg-fill focus-visible:outline-none"
                onClick={() => {
                  onOccupationClick(o);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOccupationClick(o);
                  }
                }}
              >
                <td className="max-w-[22rem] px-3 py-2">
                  <p className="truncate font-medium text-label">{o.title}</p>
                  {o.description !== null && (
                    <p className="truncate text-xs text-label-2">{o.description}</p>
                  )}
                </td>
                <td className="px-3 py-2 font-semibold text-label">{o.environment.code}</td>
                <td className="px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className="grid size-5 place-items-center rounded-[5px] text-white"
                      style={{ background: o.type.colorHex }}
                      aria-hidden
                    >
                      <TypeIcon code={o.type.code} className="size-3" />
                    </span>
                    {o.type.label}
                  </span>
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-label-2">{formatPeriod(o)}</td>
                <td className="max-w-[12rem] truncate px-3 py-2 text-label-2">
                  {o.requesterLabel ?? o.requesterUpn ?? '—'}
                </td>
                <td className={cn('px-3 py-2 text-xs font-semibold', state.className)}>
                  {state.label}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && (
        <EmptyState icon={Search} seed={7}>
          Aucune campagne sur cette période avec ces filtres.
        </EmptyState>
      )}
    </div>
  );
}
