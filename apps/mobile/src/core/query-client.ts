import { QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError, isTransientFailure } from './api-error';
import { queryKeys } from './query-keys';

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.session });
      }
    },
  }),
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => failureCount < 2 && isTransientFailure(error),
      staleTime: 30_000,
      networkMode: 'always',
    },
  },
});
