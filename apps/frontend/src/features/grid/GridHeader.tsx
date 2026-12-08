import { cn } from '@/lib/utils';
import { addDays, DAYS_PER_WEEK, weekLabel, weekRangeLabel } from './lib/weeks';

interface GridHeaderProps {
  /** Mondays of the visible weeks. */
  weeks: readonly string[];
  today: string;
}

/** One week column: "S50", "7-13 déc." and the 7 day graduations (ruler). */
function WeekHeader({ monday, today }: { monday: string; today: string }) {
  const days = Array.from({ length: DAYS_PER_WEEK }, (_, i) => addDays(monday, i));
  const current = days.includes(today);
  return (
    <div
      role="columnheader"
      data-current={current}
      aria-label={`Semaine ${weekLabel(monday).slice(1)}, ${weekRangeLabel(monday)}`}
      className="eenv-grid-week flex flex-col justify-end px-1 pt-1.5"
    >
      <p
        className={cn(
          'flex items-center gap-1 px-1 text-[12px] leading-4',
          current ? 'font-bold text-grid-current' : 'font-semibold text-label',
        )}
      >
        {current && <span className="size-1.5 rounded-full bg-grid-current" aria-hidden />}
        {weekLabel(monday)}
      </p>
      <p
        className={cn(
          'truncate px-1 text-[11px] leading-4',
          current ? 'text-grid-current' : 'text-grid-text-2',
        )}
      >
        {weekRangeLabel(monday)}
      </p>
      <div className="mt-1 grid grid-cols-7" aria-hidden>
        {days.map((day, i) => (
          <span
            key={day}
            className={cn(
              'border-l border-separator pt-0.5 text-center text-[8px] leading-3 tracking-[-0.03em] tabular-nums first:border-l-transparent',
              // Weekend shown by a tint, not by fainter text (keeps AA contrast).
              i >= 5 && 'bg-fill',
              'text-grid-text-2',
              // Standard corail in both themes: white on the dark-mode light corail is 3.3:1.
              day === today && 'rounded-t-[3px] bg-(--mh-corail) font-bold text-white',
            )}
          >
            {Number(day.slice(8, 10))}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Row 1 of the grid: the sticky corner and one header per week. */
export function GridHeader({ weeks, today }: GridHeaderProps) {
  return (
    <div role="row" className="contents">
      <div
        role="columnheader"
        className="eenv-grid-corner flex items-end px-3 pb-2 text-[11px] font-semibold tracking-wide text-grid-text-2 uppercase"
      >
        Environnement
      </div>
      {weeks.map((monday) => (
        <WeekHeader key={monday} monday={monday} today={today} />
      ))}
    </div>
  );
}
