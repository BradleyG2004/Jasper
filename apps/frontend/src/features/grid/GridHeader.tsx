import { cn } from '@/lib/utils';
import { labelForPeriod, periodContains, type GridScale, type PeriodColumn } from './lib/scales';
import { addDays, DAYS_PER_WEEK } from './lib/weeks';

interface GridHeaderProps {
  columns: readonly PeriodColumn[];
  scale: GridScale;
  today: string;
}

/** Day graduations of a week column (ruler); the weekend is tinted, today is filled. */
function DayRuler({ monday, today }: { monday: string; today: string }) {
  const days = Array.from({ length: DAYS_PER_WEEK }, (_, i) => addDays(monday, i));
  return (
    <div className="mt-1 grid grid-cols-7" aria-hidden>
      {days.map((day, i) => (
        <span
          key={day}
          className={cn(
            'border-l border-separator pt-0.5 text-center text-[8px] leading-3 tracking-[-0.03em] tabular-nums first:border-l-transparent',
            // Weekend shown by a tint, not by fainter text (keeps AA contrast).
            i >= 5 && 'bg-fill',
            'text-grid-text-2',
            day === today && 'rounded-t-[3px] bg-brand font-bold text-brand-fg',
          )}
        >
          {Number(day.slice(8, 10))}
        </span>
      ))}
    </div>
  );
}

/** One column: "S50" / "7-13 déc.", "Déc. 2026", "T4 2026" / "oct-déc"...; days for weeks. */
function PeriodHeader({
  column,
  scale,
  today,
}: {
  column: PeriodColumn;
  scale: GridScale;
  today: string;
}) {
  const current = periodContains(column.start, scale, today);
  const { title, subtitle } = labelForPeriod(column.start, scale);
  return (
    <div
      role="columnheader"
      data-current={current}
      aria-label={subtitle === '' ? title : `${title}, ${subtitle}`}
      className="eenv-grid-week flex flex-col justify-end px-1 pt-1.5 pb-1"
    >
      <p
        className={cn(
          'flex items-center gap-1 px-1 text-[12px] leading-4',
          current ? 'font-bold text-grid-current' : 'font-semibold text-label',
        )}
      >
        {current && <span className="size-1.5 rounded-full bg-grid-current" aria-hidden />}
        {title}
      </p>
      {subtitle !== '' && (
        <p
          className={cn(
            'truncate px-1 text-[11px] leading-4',
            current ? 'text-grid-current' : 'text-grid-text-2',
          )}
        >
          {subtitle}
        </p>
      )}
      {scale === 'week' && <DayRuler monday={column.start} today={today} />}
    </div>
  );
}

/** Row 1 of the grid: the sticky corner and one header per column. */
export function GridHeader({ columns, scale, today }: GridHeaderProps) {
  return (
    <div role="row" className="contents">
      <div
        role="columnheader"
        className="eenv-grid-corner flex items-end px-3 pb-2 text-[11px] font-semibold tracking-wide text-grid-text-2 uppercase"
      >
        Environnement
      </div>
      {columns.map((column) => (
        <PeriodHeader key={column.start} column={column} scale={scale} today={today} />
      ))}
    </div>
  );
}
