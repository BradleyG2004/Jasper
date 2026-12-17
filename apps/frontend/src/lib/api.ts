import type {
  ApiErrorBody,
  Application,
  ApplicationVersion,
  AuditEntityType,
  AuditPage,
  CreateReservationResponse,
  DashboardResponse,
  EnvSuggestion,
  Environment,
  EnvDeployment,
  EnvRelease,
  EnvVacation,
  ImportAnalysis,
  ImportDecisions,
  ImportOutcome,
  Occupation,
  OccupationQuery,
  OccupationType,
  RequestOption,
  ReservationRequest,
  ReservationStatus,
  RolePromotionRequest,
  RolePromotionStatus,
  User,
} from '@eenv/shared';
import type { SignupInput } from '@eenv/shared/auth';
import type {
  ApplicationInput,
  CreateReservationInput,
  EnvironmentInput,
  EnvironmentUpdate,
  OccupationCreateInput,
  OccupationPatch,
  DeploymentInput,
  ReleaseInput,
  RequestOptionInput,
  VacationInput,
  VersionInput,
} from '@eenv/shared/reservations';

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

type Params = Record<string, string | undefined>;

function withParams(path: string, params: Params): URL {
  const url = new URL(path, window.location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, value);
  }
  return url;
}

async function getJson<T>(path: string, params: Params = {}): Promise<T> {
  const res = await fetch(withParams(path, params), { headers: { Accept: 'application/json' } });
  if (!res.ok) throw await toApiError(res);
  // The API contract is the shared DTO types; responses are trusted as such.
  return (await res.json()) as T;
}

/** Mutation with the CSRF header; resolves to the JSON body, or undefined when empty. */
async function send<T>(
  method: 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(path, {
    method,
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

/** Where each import posts its file (raw body, no multipart) and how it declares it. */
export const IMPORTS = {
  planning: { path: '/api/env-releases/import', type: 'application/octet-stream' },
  campaigns: { path: '/api/csv/import/campaigns', type: 'application/octet-stream' },
  occupations: { path: '/api/csv/import/occupations', type: 'text/csv' },
  'reservation-requests': { path: '/api/csv/import/reservation-requests', type: 'text/csv' },
} as const;
export type ImportKind = keyof typeof IMPORTS;

/** Step 1 without `decisions` (the analysis), step 2 with them (the outcome). */
async function uploadImport<T>(
  kind: ImportKind,
  file: Blob,
  decisions?: ImportDecisions,
): Promise<T> {
  const { path, type } = IMPORTS[kind];
  const query = decisions ? `?decisions=${encodeURIComponent(JSON.stringify(decisions))}` : '';
  const res = await fetch(path + query, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': type, ...csrfHeader() },
    body: file,
  });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

/** Saves a CSV export under the name the API gives in Content-Disposition. */
export async function downloadCsv(path: string, params: Params = {}): Promise<void> {
  const res = await fetch(withParams(path, params));
  if (!res.ok) throw await toApiError(res);
  const disposition = res.headers.get('content-disposition') ?? '';
  // Express quotes the name only when it must: `filename=x.csv` or `filename="x y.csv"`.
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'export.csv';
  const href = URL.createObjectURL(await res.blob());
  const link = Object.assign(document.createElement('a'), { href, download: name });
  link.click();
  URL.revokeObjectURL(href);
}

const post = <T = undefined>(path: string, body?: unknown) => send<T>('POST', path, body);
const patch = <T>(path: string, body: unknown) => send<T>('PATCH', path, body);

const appPath = (code: string) => `/api/applications/${encodeURIComponent(code)}`;
const envPath = (code: string) => `/api/environments/${encodeURIComponent(code)}`;

export const api = {
  environments: () => getJson<Environment[]>('/api/environments'),
  createEnvironment: (input: EnvironmentInput) => post<Environment>('/api/environments', input),
  updateEnvironment: (code: string, input: EnvironmentUpdate) =>
    patch<Environment>(envPath(code), input),
  setEnvironmentActive: (code: string, active: boolean) =>
    post<Environment>(`${envPath(code)}/${active ? 'reactivate' : 'deactivate'}`),
  releases: () => getJson<EnvRelease[]>('/api/env-releases'),
  addRelease: (code: string, input: ReleaseInput) =>
    post<EnvRelease>(`${envPath(code)}/releases`, input),
  deleteRelease: (id: string) => send<undefined>('DELETE', `/api/env-releases/${id}`),
  deployments: (code: string) => getJson<EnvDeployment[]>(`${envPath(code)}/deployments`),
  addDeployment: (code: string, input: DeploymentInput) =>
    post<EnvDeployment>(`${envPath(code)}/deployments`, input),
  deleteDeployment: (id: string) => send<undefined>('DELETE', `/api/env-deployments/${id}`),
  /** Vacations of every environment touching [from, to] (`YYYY-MM-DD`, inclusive). */
  vacations: (range: { from: string; to: string }) =>
    getJson<EnvVacation[]>('/api/env-vacations', range),
  envVacations: (code: string) => getJson<EnvVacation[]>(`${envPath(code)}/vacations`),
  addVacation: (code: string, input: VacationInput) =>
    post<EnvVacation>(`${envPath(code)}/vacations`, input),
  deleteVacation: (id: string) => send<undefined>('DELETE', `/api/env-vacations/${id}`),
  dashboard: (days: number) => getJson<DashboardResponse>('/api/dashboard', { days: String(days) }),
  audit: (query: { entity?: AuditEntityType; q?: string; before?: string }) =>
    getJson<AuditPage>('/api/audit', { ...query, limit: '50' }),
  occupationTypes: () => getJson<OccupationType[]>('/api/occupation-types'),
  occupations: (query: OccupationQuery) => getJson<Occupation[]>('/api/occupations', { ...query }),
  createOccupation: (input: OccupationCreateInput) => post<Occupation>('/api/occupations', input),
  updateOccupation: (id: string, change: OccupationPatch) =>
    patch<Occupation>(`/api/occupations/${id}`, change),
  analyseImport: (kind: ImportKind, file: Blob) => uploadImport<ImportAnalysis>(kind, file),
  applyImport: (kind: ImportKind, file: Blob, decisions: ImportDecisions) =>
    uploadImport<ImportOutcome>(kind, file, decisions),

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

  applications: () => getJson<Application[]>('/api/applications'),
  createApplication: (input: ApplicationInput) => post<Application>('/api/applications', input),
  updateApplication: (code: string, input: Omit<ApplicationInput, 'code'>) =>
    patch<Application>(appPath(code), input),
  deactivateApplication: (code: string) => post<Application>(`${appPath(code)}/deactivate`),
  versions: (code: string) => getJson<ApplicationVersion[]>(`${appPath(code)}/versions`),
  createVersion: (code: string, input: VersionInput) =>
    post<ApplicationVersion>(`${appPath(code)}/versions`, input),
  updateVersion: (code: string, id: string, input: VersionInput) =>
    patch<ApplicationVersion>(`${appPath(code)}/versions/${id}`, input),
  deprecateVersion: (code: string, id: string) =>
    post<ApplicationVersion>(`${appPath(code)}/versions/${id}/deprecate`),

  reservations: (query: { status?: ReservationStatus; mine?: boolean } = {}) =>
    getJson<ReservationRequest[]>('/api/reservation-requests', {
      status: query.status,
      mine: query.mine ? 'true' : undefined,
    }),
  reservation: (id: string) => getJson<ReservationRequest>(`/api/reservation-requests/${id}`),
  suggestEnv: (start: string, end: string) =>
    getJson<EnvSuggestion>('/api/reservation-requests/suggest-env', { start, end }),
  createReservation: (input: CreateReservationInput) =>
    post<CreateReservationResponse>('/api/reservation-requests', input),
  cancelReservation: (id: string) =>
    post<ReservationRequest>(`/api/reservation-requests/${id}/cancel`),
  requestOptions: () => getJson<RequestOption[]>('/api/request-options'),
  addRequestOption: (input: RequestOptionInput) =>
    post<RequestOption>('/api/request-options', input),
  setRequestOptionActive: (id: string, isActive: boolean) =>
    patch<undefined>(`/api/request-options/${id}`, { isActive }),
  approveReservation: (id: string, input: { reason?: string; force?: boolean; envCode?: string }) =>
    post<ReservationRequest>(`/api/reservation-requests/${id}/approve`, input),
  rejectReservation: (id: string, reason: string) =>
    post<ReservationRequest>(`/api/reservation-requests/${id}/reject`, { reason }),
};
