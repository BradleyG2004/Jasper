import type { Occupation } from '@eenv/shared';

const DAY_MS = 86_400_000;

const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** Human period in French; all-day end bounds are exclusive, so the last day is end - 1 day. */
export function formatPeriod(occupation: Pick<Occupation, 'startAt' | 'endAt' | 'allDay'>): string {
  const start = new Date(occupation.startAt);
  const end = new Date(occupation.endAt);
  if (!occupation.allDay) {
    return `${dateTimeFormat.format(start)} → ${dateTimeFormat.format(end)}`;
  }
  const lastDay = new Date(end.getTime() - DAY_MS);
  if (lastDay.getTime() <= start.getTime()) return dayFormat.format(start);
  return `du ${dayFormat.format(start)} au ${dayFormat.format(lastDay)}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('fr-FR') + text.slice(1);
}

const shortDayFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** `2027-01-28` → `28 janv. 2027`. */
export function formatDay(day: string): string {
  return shortDayFormat.format(new Date(`${day}T00:00:00Z`));
}

/** 0.437 → `44 %` (French spacing). */
export function formatPercent(rate: number): string {
  return `${String(Math.round(rate * 100))}\u202F%`;
}
