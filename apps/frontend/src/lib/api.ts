import type {
  ApiErrorBody,
  Environment,
  Occupation,
  OccupationQuery,
  OccupationType,
} from '@eenv/shared';

export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Message of an `ApiErrorBody` response, or the HTTP status text. */
export async function readErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as Partial<ApiErrorBody>;
    return body.error?.message ?? res.statusText;
  } catch {
    return res.statusText || `HTTP ${res.status}`;
  }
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
  if (!res.ok) throw new ApiError(res.status, await readErrorMessage(res));
  // The API contract is the shared DTO types; responses are trusted as such.
  return (await res.json()) as T;
}

export const api = {
  environments: () => getJson<Environment[]>('/api/environments'),
  occupationTypes: () => getJson<OccupationType[]>('/api/occupation-types'),
  occupations: (query: OccupationQuery) => getJson<Occupation[]>('/api/occupations', { ...query }),
};
