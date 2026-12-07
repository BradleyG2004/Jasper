import type FullCalendar from '@fullcalendar/react';
import { useEffect, type RefObject } from 'react';
import { useJasper } from './jasperStore';

const PULSE_CLASS = 'eenv-pulse';
const PULSE_MS = 2000;

/**
 * Listens to `highlight_cells` and pulses the matching calendar events for 2 s, through
 * FullCalendar's own API so the class survives its re-renders. Occupations outside the
 * visible range are simply not found. Renders nothing.
 */
export function JasperHighlight({ calendarRef }: { calendarRef: RefObject<FullCalendar | null> }) {
  const { highlight } = useJasper().state;

  useEffect(() => {
    const api = calendarRef.current?.getApi();
    if (!api || !highlight) return;
    const events = highlight.ids.flatMap((id) => api.getEventById(id) ?? []);
    for (const event of events) event.setProp('classNames', [PULSE_CLASS]);
    const timer = setTimeout(() => {
      for (const event of events) event.setProp('classNames', []);
    }, PULSE_MS);
    return () => {
      clearTimeout(timer);
      for (const event of events) event.setProp('classNames', []);
    };
  }, [calendarRef, highlight]);

  return null;
}
