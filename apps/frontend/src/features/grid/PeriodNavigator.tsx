import { Calendar, ChevronLeft, ChevronRight } from 'pixelarticons/react';
import { Button } from '@/components/ui/button';
import { addPeriods, startOfPeriod, type GridScale } from './lib/scales';
import { isDay, todayDay } from './lib/weeks';

/** Step names: « Mois précédent », « Semaine suivante »... */
const STEP: Record<GridScale, { name: string; feminine: boolean }> = {
  week: { name: 'Semaine', feminine: true },
  month: { name: 'Mois', feminine: false },
  quarter: { name: 'Trimestre', feminine: false },
  semester: { name: 'Semestre', feminine: false },
  year: { name: 'Année', feminine: true },
};

interface PeriodNavigatorProps {
  scale: GridScale;
  /** First day of the first visible column. */
  start: string;
  onChange: (start: string) => void;
}

/** Shifts the grid window one period at a time, back to today's, or to a chosen date. */
export function PeriodNavigator({ scale, start, onChange }: PeriodNavigatorProps) {
  const current = startOfPeriod(todayDay(), scale);
  const { name, feminine } = STEP[scale];
  const lower = name.toLowerCase();
  const previous = `${name} ${feminine ? 'précédente' : 'précédent'}`;
  const next = `${name} ${feminine ? 'suivante' : 'suivant'}`;
  // Icon-only arrows keep the toolbar on one line; the name is in the tooltip and aria-label.
  return (
    <nav aria-label={`Navigation par ${lower}`} className="flex flex-wrap items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          onChange(addPeriods(start, scale, -1));
        }}
        aria-label={previous}
        title={previous}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={start === current}
        onClick={() => {
          onChange(current);
        }}
      >
        Aujourd’hui
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          onChange(addPeriods(start, scale, 1));
        }}
        aria-label={next}
        title={next}
      >
        <ChevronRight />
      </Button>
      <label className="ml-1 flex h-7 items-center gap-1.5 rounded-control bg-fill pr-1 pl-2 text-[13px] text-label-2 focus-within:ring-4 focus-within:ring-ring">
        <Calendar className="size-3.5" aria-hidden />
        <span className="hidden 2xl:inline">Aller à</span>
        <input
          type="date"
          aria-label={`Aller à une date : ${feminine ? 'sa' : 'son'} ${lower} devient la première colonne`}
          value={start}
          onChange={(event) => {
            const day = event.target.value;
            if (isDay(day)) onChange(startOfPeriod(day, scale));
          }}
          className="h-6 bg-transparent text-[13px] text-label outline-none"
        />
      </label>
    </nav>
  );
}
