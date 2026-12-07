import { CalendarRange } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { SegmentedControl, type SegmentOption } from '@/components/ui/segmented-control';
import type { DateRange, Period } from './filterState';

const OPTIONS: readonly SegmentOption<Period>[] = [
  { value: 'today', label: 'Aujourd’hui' },
  { value: 'week', label: 'Semaine' },
  { value: 'month', label: 'Mois' },
  { value: 'custom', label: 'Personnalisé' },
];

function shortDay(day: string): string {
  const [, month, date] = day.split('-');
  return `${date ?? ''}/${month ?? ''}`;
}

function todayIso(): string {
  return new Date().toLocaleDateString('en-CA');
}

interface PeriodFilterProps {
  period: Period;
  range: DateRange | null;
  onChange: (period: Period, range: DateRange | null) => void;
}

/** Quick periods; "Personnalisé" opens a compact range picker (native date inputs). */
export function PeriodFilter({ period, range, onChange }: PeriodFilterProps) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(range?.from ?? todayIso());
  const [to, setTo] = useState(range?.to ?? todayIso());
  const valid = from !== '' && to !== '' && from <= to;

  const openPicker = () => {
    setFrom(range?.from ?? todayIso());
    setTo(range?.to ?? todayIso());
    setOpen(true);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="flex shrink-0 items-center gap-1.5">
          <SegmentedControl
            aria-label="Période"
            value={period}
            options={OPTIONS}
            onValueChange={(next) => {
              if (next === 'custom') openPicker();
              else onChange(next, null);
            }}
          />
          {period === 'custom' && range && (
            <button
              type="button"
              onClick={openPicker}
              className="inline-flex h-7 items-center gap-1 rounded-chip bg-fill px-2 text-[13px] font-medium text-label tabular-nums outline-none hover:bg-fill-strong focus-visible:ring-4 focus-visible:ring-ring"
              aria-label="Modifier la période personnalisée"
            >
              <CalendarRange className="size-3.5 text-label-2" aria-hidden />
              {shortDay(range.from)} → {shortDay(range.to)}
            </button>
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent className="w-64">
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!valid) return;
            onChange('custom', { from, to });
            setOpen(false);
          }}
        >
          <p className="text-[13px] font-semibold text-label">Période personnalisée</p>
          {(
            [
              ['Du', from, setFrom],
              ['Au', to, setTo],
            ] as const
          ).map(([label, value, set]) => (
            <label key={label} className="flex items-center justify-between gap-3 text-[13px]">
              <span className="text-label-2">{label}</span>
              <input
                type="date"
                required
                value={value}
                onChange={(event) => {
                  set(event.target.value);
                }}
                className="h-8 rounded-control bg-fill px-2 text-label outline-none focus-visible:ring-4 focus-visible:ring-ring"
              />
            </label>
          ))}
          {!valid && <p className="text-xs text-humanis">La fin doit suivre le début.</p>}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setOpen(false);
              }}
            >
              Annuler
            </Button>
            <Button type="submit" size="sm" disabled={!valid}>
              Appliquer
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
