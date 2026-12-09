import type { ReservationRequest } from '@eenv/shared';

export interface ReservationFilters {
  env: string;
  demandeur: string;
  /** `YYYY-MM-DD`, both inclusive; requests overlapping [from, to] are kept. */
  from: string;
  to: string;
}

/** `endAt` is exclusive (00:00Z the day after the last day), ISO strings compare as text. */
export function matchesFilters(
  r: Pick<ReservationRequest, 'demandeur' | 'environment' | 'startAt' | 'endAt'>,
  f: ReservationFilters,
): boolean {
  const who = `${r.demandeur.displayName} ${r.demandeur.email}`.toLocaleLowerCase('fr-FR');
  const query = f.demandeur.trim().toLocaleLowerCase('fr-FR');
  return (
    (f.env === '' || r.environment.code === f.env) &&
    (query === '' || who.includes(query)) &&
    (f.from === '' || r.endAt > `${f.from}T00:00:00.000Z`) &&
    (f.to === '' || r.startAt <= `${f.to}T00:00:00.000Z`)
  );
}
