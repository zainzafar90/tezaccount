import { afterEach, expect, it } from 'vitest';
import { ApiError } from './api-error';
import { queryClient } from './query-client';
import { queryKeys } from './query-keys';

afterEach(() => {
  queryClient.clear();
});

it.each([401, 403])('refreshes session access for failed queries and mutations with HTTP %s', async (status) => {
  const error = new ApiError('Access changed', { kind: 'http', status });
  const reject = async () => {
    throw error;
  };

  queryClient.setQueryData(queryKeys.session, {});
  await expect(queryClient.fetchQuery({ queryKey: queryKeys.sales('test'), queryFn: reject })).rejects.toBe(error);
  expect(queryClient.getQueryState(queryKeys.session)?.isInvalidated).toBe(true);

  queryClient.setQueryData(queryKeys.session, {});
  const mutation = queryClient.getMutationCache().build(queryClient, { mutationFn: reject });

  await expect(mutation.execute(undefined)).rejects.toBe(error);
  expect(queryClient.getQueryState(queryKeys.session)?.isInvalidated).toBe(true);
});

it('keeps the session current after an input error', async () => {
  const error = new ApiError('Check amount', { kind: 'http', status: 400 });

  queryClient.setQueryData(queryKeys.session, {});
  const query = queryClient.fetchQuery({ queryKey: queryKeys.sales('test'), queryFn: () => Promise.reject(error) });

  await expect(query).rejects.toBe(error);
  expect(queryClient.getQueryState(queryKeys.session)?.isInvalidated).toBe(false);
});
