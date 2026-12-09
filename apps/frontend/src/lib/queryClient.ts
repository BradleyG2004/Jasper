import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

/** Cache key of the signed-in user (null when signed out). */
export const ME_KEY = ['me'] as const;

// A 401 anywhere means the session ended (12 h idle, password reset elsewhere...):
// forgetting the user sends every guarded page back to the login screen.
function signOutOn401(error: Error): void {
  if (error instanceof ApiError && error.status === 401) queryClient.setQueryData(ME_KEY, null);
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: signOutOn401 }),
  mutationCache: new MutationCache({ onError: signOutOn401 }),
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
});
