import { ChevronLeft, ChevronRight, LocateFixed } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';

interface CalendarToolbarProps {
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}

/** Period navigation in the top bar; the period itself is chosen in the filter banner. */
export function CalendarToolbar({ onPrev, onNext, onToday }: CalendarToolbarProps) {
  return (
    <div className="flex items-center gap-0.5">
      <Tooltip label="Précédent">
        <Button variant="ghost" size="icon" onClick={onPrev} aria-label="Période précédente">
          <ChevronLeft />
        </Button>
      </Tooltip>
      <Tooltip label="Revenir à aujourd’hui">
        <Button variant="ghost" size="icon" onClick={onToday} aria-label="Revenir à aujourd’hui">
          <LocateFixed />
        </Button>
      </Tooltip>
      <Tooltip label="Suivant">
        <Button variant="ghost" size="icon" onClick={onNext} aria-label="Période suivante">
          <ChevronRight />
        </Button>
      </Tooltip>
    </div>
  );
}
