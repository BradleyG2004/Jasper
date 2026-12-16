import { ChevronLeft, ChevronRight } from 'pixelarticons/react';
import { Button } from '@/components/ui/button';

interface CalendarToolbarProps {
  /** « Février 2027 », « 15 – 21 févr. 2027 »… */
  title: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}

/** Month / week navigation: the arrows frame the period title, so both read together. */
export function CalendarToolbar({ title, onPrev, onNext, onToday }: CalendarToolbarProps) {
  return (
    <nav aria-label="Navigation dans le calendrier" className="flex items-center gap-1">
      <Button variant="ghost" size="icon" onClick={onPrev} aria-label="Période précédente">
        <ChevronLeft />
      </Button>
      <h2
        aria-live="polite"
        className="min-w-36 text-center text-[15px] font-semibold text-label tabular-nums"
      >
        {title}
      </h2>
      <Button variant="ghost" size="icon" onClick={onNext} aria-label="Période suivante">
        <ChevronRight />
      </Button>
      <Button variant="secondary" size="sm" className="ml-1" onClick={onToday}>
        Aujourd’hui
      </Button>
    </nav>
  );
}
