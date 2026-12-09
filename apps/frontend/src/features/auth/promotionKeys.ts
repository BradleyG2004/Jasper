/** react-query keys of the promotion requests; invalidate `PROMOTIONS_KEY` after a change. */
export const PROMOTIONS_KEY = ['role-promotions'] as const;
export const PENDING_PROMOTIONS_KEY = [...PROMOTIONS_KEY, 'pending'] as const;
export const MY_PROMOTION_KEY = [...PROMOTIONS_KEY, 'mine'] as const;
