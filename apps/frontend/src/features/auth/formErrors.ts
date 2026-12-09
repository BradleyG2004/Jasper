import { ApiError } from '@/lib/api';

interface Issue {
  path: readonly PropertyKey[];
  message: string;
}

export type FieldErrors = Partial<Record<string, string>>;

/** First message per top-level field, from zod issues (client side). */
export function fieldErrorsOf(issues: readonly Issue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const { path, message } of issues) {
    const key = String(path[0] ?? '');
    errors[key] ??= message;
  }
  return errors;
}

/** Field errors of a 400 VALIDATION_ERROR, or the error message for the whole form. */
export function describeApiError(err: unknown): { fields: FieldErrors; message?: string } {
  if (err instanceof ApiError && err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
    const issues = (err.details as { path: string; message: string }[]).map((d) => ({
      path: d.path.split('.'),
      message: d.message,
    }));
    return { fields: fieldErrorsOf(issues) };
  }
  if (err instanceof ApiError) return { fields: {}, message: err.message };
  return { fields: {}, message: 'API injoignable : réessaie dans un instant.' };
}
