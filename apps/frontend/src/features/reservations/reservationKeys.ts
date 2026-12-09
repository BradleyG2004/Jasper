/** react-query keys of the reservation requests; invalidate `RESERVATIONS_KEY` after a change. */
export const RESERVATIONS_KEY = ['reservation-requests'] as const;
export const reservationKey = (id: string) => [...RESERVATIONS_KEY, 'one', id] as const;
export const reservationListKey = (query: object) => [...RESERVATIONS_KEY, 'list', query] as const;
