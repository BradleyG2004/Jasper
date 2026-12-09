/**
 * The signed-in user lives in the react-query cache (provided at the root by
 * QueryClientProvider), hydrated by GET /api/auth/me: that cache is the auth context.
 */
import { useQuery } from '@tanstack/react-query';
import type { User } from '@eenv/shared';
import { api, ApiError } from '@/lib/api';
import { ME_KEY, queryClient } from '@/lib/queryClient';

async function fetchMe(): Promise<User | null> {
  try {
    return await api.me();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export function useAuth(): { user: User | null; isLoading: boolean } {
  const { data, isPending } = useQuery({
    queryKey: ME_KEY,
    queryFn: fetchMe,
    staleTime: Infinity,
    // A promotion granted meanwhile shows up when the user comes back to the tab.
    refetchOnWindowFocus: 'always',
    retry: false,
  });
  return { user: data ?? null, isLoading: isPending };
}

export function setCurrentUser(user: User): void {
  queryClient.setQueryData(ME_KEY, user);
}

/** Signs out and drops every cached query, so no data outlives the session. */
export async function signOut(): Promise<void> {
  await api.logout();
  queryClient.clear();
  queryClient.setQueryData(ME_KEY, null);
}

/** `next` query parameter, kept only when it is a same-site path (no open redirect). */
export function safeNext(search: string): string {
  const next = new URLSearchParams(search).get('next') ?? '/';
  return next.startsWith('/') && !next.startsWith('//') ? next : '/';
}
