import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { bindActiveBranchOrg } from '../../app/active-branch';
import { bindApiWorkspace } from '../../app/http-client';
import { clearAllIdempotencyKeys } from '../../app/idempotent-mutation';
import { queryKeys } from '../../app/query-keys';
import { clearMastersSyncCache } from '../masters/masters-sync-store';
import { clearBootSession, clearSessionShellHint, writeSessionShellHint } from './session-boot';
import {
  fetchSession,
  onboardOrganization,
  signInWithEmail,
  signOutSession,
  signUpWithEmail,
  workspaceScope,
  type SessionResponse,
} from './auth.api';

function removeScopedQueries(queryClient: QueryClient) {
  clearBootSession();
  clearAllIdempotencyKeys();
  clearMastersSyncCache();
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== queryKeys.session[0] });
}

export function resetSessionScopedCache(queryClient: QueryClient, clearSession = false) {
  removeScopedQueries(queryClient);

  if (clearSession) {
    clearSessionShellHint();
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
      removeScopedQueries(client);
    }

    bindApiWorkspace(scope, next?.organization?.isolatedDemo === true);
    bindActiveBranchOrg(scope);
    writeSessionShellHint(next, scope);

    return next;
  },
  retry: false,
  refetchOnReconnect: 'always',
  refetchOnWindowFocus: 'always',
} as const;

export function useSessionQuery() {
  return useQuery(sessionOptions);
}

function useSessionResetMutation<TData, TVariables = void>(mutationFn: (variables: TVariables) => Promise<TData>, clearSession = false) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      resetSessionScopedCache(queryClient, clearSession);
    },
  });
}

export function useSignInMutation() {
  return useSessionResetMutation(signInWithEmail);
}

export function useSignUpMutation() {
  return useSessionResetMutation(signUpWithEmail);
}

export function useOnboardOrgMutation() {
  return useSessionResetMutation(onboardOrganization);
}

export function useSignOutMutation() {
  return useSessionResetMutation(signOutSession, true);
}
