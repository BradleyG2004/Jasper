import { CalendarSearch, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { addDays, DAYS_PER_WEEK, isDay, startOfWeek, todayDay } from './lib/weeks';

interface WeekNavigatorProps {
  /** Monday of the first visible week. */
  weekStart: string;
  onChange: (weekStart: string) => void;
}

/** Shifts the grid window one week at a time, back to this week, or to a chosen date. */
export function WeekNavigator({ weekStart, onChange }: WeekNavigatorProps) {
  const thisWeek = startOfWeek(todayDay());
  return (
    <nav aria-label="Navigation par semaine" className="flex flex-wrap items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          onChange(addDays(weekStart, -DAYS_PER_WEEK));
        }}
        aria-label="Semaine précédente"
      >
        <ChevronLeft />
        <span className="hidden sm:inline">Semaine préc.</span>
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={weekStart === thisWeek}
        onClick={() => {
          onChange(thisWeek);
        }}
      >
        Aujourd’hui
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          onChange(addDays(weekStart, DAYS_PER_WEEK));
        }}
        aria-label="Semaine suivante"
      >
        <span className="hidden sm:inline">Semaine suiv.</span>
        <ChevronRight />
      </Button>
      <label className="ml-1 flex h-7 items-center gap-1.5 rounded-control bg-fill pr-1 pl-2 text-[13px] text-label-2 focus-within:ring-4 focus-within:ring-ring">
        <CalendarSearch className="size-3.5" aria-hidden />
        <span className="hidden md:inline">Aller à</span>
        <input
          type="date"
          aria-label="Aller à une date : sa semaine devient la première colonne"
          value={weekStart}
          onChange={(event) => {
            const day = event.target.value;
            if (isDay(day)) onChange(startOfWeek(day));
          }}
          className="h-6 bg-transparent text-[13px] text-label outline-none"
        />
      </label>
    </nav>
  );
}
