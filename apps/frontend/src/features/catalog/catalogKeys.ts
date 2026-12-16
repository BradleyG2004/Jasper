/** react-query keys of the catalog; invalidate `APPLICATIONS_KEY` to refresh everything. */
export const APPLICATIONS_KEY = ['applications'] as const;
export const versionsKey = (code: string) => [...APPLICATIONS_KEY, code, 'versions'] as const;
export const REQUEST_OPTIONS_KEY = ['request-options'] as const;
