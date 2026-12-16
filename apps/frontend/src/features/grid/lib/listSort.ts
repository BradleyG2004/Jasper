// Sorting of the list view. Pure, so it is tested without a DOM.
import type { Occupation } from '@eenv/shared';

export type SortKey = 'title' | 'env' | 'type' | 'start' | 'requester' | 'situation';

export type Situation = 'current' | 'upcoming' | 'past';

/** "En cours", "À venir" or "Terminée", from the dates (the Excel's Statut column is empty). */
export function situationOf(o: Pick<Occupation, 'startAt' | 'endAt'>, now: number): Situation {
  if (Date.parse(o.endAt) <= now) return 'past';
  if (Date.parse(o.startAt) > now) return 'upcoming';
  return 'current';
}

const SITUATION_ORDER: Record<Situation, number> = { current: 0, upcoming: 1, past: 2 };

export const requesterOf = (o: Pick<Occupation, 'requesterLabel' | 'requesterUpn'>) =>
  o.requesterLabel ?? o.requesterUpn ?? '';

const byStart = (a: Occupation, b: Occupation) =>
  a.startAt.localeCompare(b.startAt) || a.endAt.localeCompare(b.endAt);

/** Order on one column; ties fall back to the period so the list stays stable. */
export function compareOccupations(
  a: Occupation,
  b: Occupation,
  key: SortKey,
  now: number,
): number {
  switch (key) {
    case 'env':
      return a.environment.code.localeCompare(b.environment.code, 'fr') || byStart(a, b);
    case 'title':
      return a.title.localeCompare(b.title, 'fr');
    case 'type':
      return a.type.label.localeCompare(b.type.label, 'fr') || byStart(a, b);
    case 'start':
      return byStart(a, b);
    case 'requester': {
      const [ra, rb] = [requesterOf(a), requesterOf(b)];
      // Without interlocutor last, whatever the direction would put first.
      if (ra === '' || rb === '') return Number(ra === '') - Number(rb === '');
      return ra.localeCompare(rb, 'fr', { sensitivity: 'base' }) || byStart(a, b);
    }
    case 'situation':
      return (
        SITUATION_ORDER[situationOf(a, now)] - SITUATION_ORDER[situationOf(b, now)] || byStart(a, b)
      );
  }
}
