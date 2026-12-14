import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { bindActiveBranchOrg } from '../../app/active-branch';
import { bindApiWorkspace } from '../../app/http-client';
import { clearAllIdempotencyKeys } from '../../app/idempotent-mutation';
import { queryKeys } from '../../app/query-keys';
import {
  fetchSession,
  onboardOrganization,
  signInWithEmail,
  signOutSession,
  signUpWithEmail,
  workspaceScope,
  type SessionResponse,
} from './auth.api';

export function resetSessionScopedCache(queryClient: QueryClient, clearSession = false) {
  clearAllIdempotencyKeys();
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== queryKeys.session[0] });

  if (clearSession) {
    queryClient.setQueryData(queryKeys.session, null);
  }

  void queryClient.invalidateQueries({ queryKey: queryKeys.session, refetchType: 'active' });
}

export const sessionOptions = {
  queryKey: queryKeys.session,
  queryFn: async ({ client, signal }: { client: QueryClient; signal: AbortSignal }) => {
    const previous = client.getQueryData<SessionResponse | null>(queryKeys.session);
    const next = await fetchSession(signal);

    signal.throwIfAborted();

    const scope = workspaceScope(next);

    if (previous && (workspaceScope(previous) !== scope || previous.user.id !== next?.user.id)) {
      clearAllIdempotencyKeys();
      client.removeQueries({ predicate: query => query.queryKey[0] !== queryKeys.session[0] });
    }

    bindApiWorkspace(scope, next?.organization?.isolatedDemo === true);
    bindActiveBranchOrg(scope);

    return next;
  },
  retry: false,
  refetchOnReconnect: 'always',
  refetchOnWindowFocus: 'always',
} as const;

export function useSessionQuery() {
  return useQuery(sessionOptions);
}

export function useSignInMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: signInWithEmail,
    onSuccess: () => {
      resetSessionScopedCache(queryClient);
    },
  });
}

export function useSignUpMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: signUpWithEmail,
    onSuccess: () => {
      resetSessionScopedCache(queryClient);
    },
  });
}

export function useOnboardOrgMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: onboardOrganization,
    onSuccess: () => {
      resetSessionScopedCache(queryClient);
    },
  });
}

export function useSignOutMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: signOutSession,
    onSuccess: () => {
      resetSessionScopedCache(queryClient, true);
    },
  });
}
