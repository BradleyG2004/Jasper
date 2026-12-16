import type { CalendarApi } from '@fullcalendar/core';

export type CalendarViewType = 'dayGridMonth' | 'dayGridWeek';

/** FullCalendar view behind the "Mois" / "Semaine" choices. */
export function fullCalendarView(view: 'month' | 'week'): CalendarViewType {
  return view === 'month' ? 'dayGridMonth' : 'dayGridWeek';
}

/** Switches a mounted calendar between month and week. */
export function applyCalendarView(api: CalendarApi, view: 'month' | 'week'): void {
  api.changeView(fullCalendarView(view));
}
