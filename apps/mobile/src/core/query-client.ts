import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { isAccessFailure, isTransientFailure, logFailure } from './api-error';
import { queryKeys } from './query-keys';

function refreshAccess(error: unknown) {
  if (isAccessFailure(error)) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.session });
  }
}

export const queryClient: QueryClient = new QueryClient({
  mutationCache: new MutationCache({ onError: refreshAccess }),
  queryCache: new QueryCache({
    onError: (error, query) => {
      const [area, , register] = query.queryKey;

      logFailure(String(register ?? area), error);

      if (area !== queryKeys.session[0]) {
        refreshAccess(error);
      }
    },
  }),
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => failureCount < 2 && isTransientFailure(error),
      staleTime: 30_000,
      gcTime: 24 * 60 * 60_000,
      networkMode: 'always',
    },
  },
});
