import {
  useQuery,
  useQueryClient,
  type DefaultError,
  type QueryKey,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { workspaceScope, type SessionResponse } from '../features/auth/auth.api';
import { getActiveBranchId, subscribeActiveBranch } from './active-branch';
import { useWorkspaceScope } from './review-mode';
import {
  SESSION_QUERY_KEY,
  buildWorkspaceKey,
  isWorkspacePlaceholderAllowed,
  scopedQueryKey,
} from './workspace-query-key';

type PlaceholderOption<TQueryFnData, TError> = UseQueryOptions<TQueryFnData, TError, TQueryFnData, QueryKey>['placeholderData'];

export type TenantPlaceholderFn<TQueryFnData> = (
  previousData: NoInfer<TQueryFnData> | undefined,
  previousQuery: { readonly queryKey: QueryKey } | undefined
) => NoInfer<TQueryFnData> | undefined;

export interface TenantQueryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
> extends Omit<UseQueryOptions<TQueryFnData, TError, TData, QueryKey>, 'placeholderData'> {
  branchScoped?: boolean;
  placeholderData?: TenantPlaceholderFn<TQueryFnData>;
}

export function useTenantWorkspaceKey(branchScoped = true): string {
  const qc = useQueryClient();
  const contextScope = useWorkspaceScope();
  const subscribeSession = useCallback((cb: () => void) => qc.getQueryCache().subscribe(cb), [qc]);
  const getSessionScope = useCallback(
    () => workspaceScope(qc.getQueryData<SessionResponse | null>(SESSION_QUERY_KEY)),
    [qc]
  );
  const sessionScope = useSyncExternalStore(subscribeSession, getSessionScope, () => '');
  const branchId = useSyncExternalStore(subscribeActiveBranch, getActiveBranchId, getActiveBranchId);

  return buildWorkspaceKey(contextScope || sessionScope, branchId, branchScoped);
}

export function useScopedQueryKey<T extends QueryKey>(queryKey: T, branchScoped = true) {
  return scopedQueryKey(queryKey, useTenantWorkspaceKey(branchScoped));
}

export function useTenantQuery<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
>(options: TenantQueryOptions<TQueryFnData, TError, TData>): UseQueryResult<TData, TError> {
  const { branchScoped = true, queryKey, placeholderData, ...rest } = options;
  const workspaceKey = useTenantWorkspaceKey(branchScoped);
  const fullKey = scopedQueryKey(queryKey, workspaceKey);
  let safePlaceholder: PlaceholderOption<TQueryFnData, TError>;

  if (placeholderData) {
    safePlaceholder = ((previousData, previousQuery) => {
      if (!isWorkspacePlaceholderAllowed(previousQuery?.queryKey, workspaceKey)) {
        return undefined;
      }

      return placeholderData(previousData, previousQuery);
    }) as PlaceholderOption<TQueryFnData, TError>;
  }

  return useQuery({
    ...rest,
    queryKey: fullKey,
    placeholderData: safePlaceholder,
  });
}
