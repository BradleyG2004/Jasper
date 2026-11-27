import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SegmentedControl, type SegmentOption } from '@/components/ui/segmented-control';
import { Tooltip } from '@/components/ui/tooltip';

export type CalendarViewType = 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay';

const VIEW_OPTIONS: readonly SegmentOption<CalendarViewType>[] = [
  { value: 'dayGridMonth', label: 'Mois' },
  { value: 'timeGridWeek', label: 'Semaine' },
  { value: 'timeGridDay', label: 'Jour' },
];

interface CalendarToolbarProps {
  view: CalendarViewType;
  onViewChange: (view: CalendarViewType) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}

/** Replaces FullCalendar's built-in toolbar (Calendar.app layout). */
export function CalendarToolbar({
  view,
  onViewChange,
  onPrev,
  onNext,
  onToday,
}: CalendarToolbarProps) {
  return (
    <>
      <div className="flex items-center gap-0.5">
        <Tooltip label="Précédent">
          <Button variant="ghost" size="icon" onClick={onPrev} aria-label="Période précédente">
            <ChevronLeft />
          </Button>
        </Tooltip>
        <Button variant="secondary" size="md" onClick={onToday}>
          Aujourd’hui
        </Button>
        <Tooltip label="Suivant">
          <Button variant="ghost" size="icon" onClick={onNext} aria-label="Période suivante">
            <ChevronRight />
          </Button>
        </Tooltip>
      </div>
      <SegmentedControl
        aria-label="Vue du calendrier"
        value={view}
        onValueChange={onViewChange}
        options={VIEW_OPTIONS}
      />
    </>
  );
}
