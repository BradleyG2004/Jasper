import type { CalendarApi } from '@fullcalendar/core';
import type { DateRange, Period } from './filterState';

export type CalendarViewType = 'timeGridDay' | 'timeGridWeek' | 'dayGridMonth';

/** View FullCalendar should mount with (a custom range is applied right after mount). */
export function initialViewOf(period: Period): CalendarViewType {
  if (period === 'today') return 'timeGridDay';
  if (period === 'week') return 'timeGridWeek';
  return 'dayGridMonth';
}

function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** Drives the calendar from the period filter. */
export function applyPeriod(api: CalendarApi, period: Period, range: DateRange | null): void {
  if (period === 'custom') {
    // Generic dayGrid view: renders exactly the range (end exclusive for FullCalendar).
    if (range) api.changeView('dayGrid', { start: range.from, end: nextDay(range.to) });
    return;
  }
  if (period === 'today') {
    api.changeView('timeGridDay', new Date());
    return;
  }
  api.changeView(initialViewOf(period));
}
