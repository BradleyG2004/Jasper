import type {
  ApiErrorBody,
  Environment,
  Occupation,
  OccupationQuery,
  OccupationType,
  RolePromotionRequest,
  RolePromotionStatus,
  User,
} from '@eenv/shared';
import type { SignupInput } from '@eenv/shared/auth';

export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  try {
    const { error } = (await res.json()) as Partial<ApiErrorBody>;
    return new ApiError(res.status, error?.message ?? res.statusText, error?.code, error?.details);
  } catch {
    return new ApiError(res.status, res.statusText || `HTTP ${res.status}`);
  }
}

/** Message of an `ApiErrorBody` response, or the HTTP status text. */
export async function readErrorMessage(res: Response): Promise<string> {
  return (await toApiError(res)).message;
}

/**
 * Double-submit CSRF: the API sets the readable `eenv_csrf` cookie and expects it back in
 * this header on every mutation.
 */
export function csrfHeader(): Record<string, string> {
  const token = document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith('eenv_csrf='))
    ?.slice('eenv_csrf='.length);
  return token ? { 'X-CSRF-Token': token } : {};
}

async function getJson<T>(
  path: string,
  params: Record<string, string | undefined> = {},
): Promise<T> {
  const url = new URL(path, window.location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, value);
  }
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw await toApiError(res);
  // The API contract is the shared DTO types; responses are trusted as such.
  return (await res.json()) as T;
}

/** POST with the CSRF header; resolves to the JSON body, or undefined when empty. */
async function post<T = undefined>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...csrfHeader(),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw await toApiError(res);
  const text = await res.text();
  return (text === '' ? undefined : JSON.parse(text)) as T;
}

export const api = {
  environments: () => getJson<Environment[]>('/api/environments'),
  occupationTypes: () => getJson<OccupationType[]>('/api/occupation-types'),
  occupations: (query: OccupationQuery) => getJson<Occupation[]>('/api/occupations', { ...query }),

  me: () => getJson<User>('/api/auth/me'),
  signup: (input: SignupInput) => post<User>('/api/auth/signup', input),
  verifyEmail: (token: string) => post<User>('/api/auth/verify-email', { token }),
  login: (email: string, password: string) => post<User>('/api/auth/login', { email, password }),
  logout: () => post('/api/auth/logout'),
  requestPasswordReset: (email: string) => post('/api/auth/request-password-reset', { email }),
  resetPassword: (token: string, password: string) =>
    post('/api/auth/reset-password', { token, password }),
  changePassword: (currentPassword: string, newPassword: string) =>
    post('/api/auth/change-password', { currentPassword, newPassword }),

  myPromotion: () => getJson<RolePromotionRequest | null>('/api/role-promotions/mine'),
  promotions: (status?: RolePromotionStatus) =>
    getJson<RolePromotionRequest[]>('/api/role-promotions', { status }),
  requestPromotion: (reason: string) =>
    post<RolePromotionRequest>('/api/role-promotions', { reason }),
  approvePromotion: (id: string) =>
    post<RolePromotionRequest>(`/api/role-promotions/${id}/approve`),
  rejectPromotion: (id: string, reason: string) =>
    post<RolePromotionRequest>(`/api/role-promotions/${id}/reject`, { reason }),
  cancelPromotion: (id: string) => post<RolePromotionRequest>(`/api/role-promotions/${id}/cancel`),
};
