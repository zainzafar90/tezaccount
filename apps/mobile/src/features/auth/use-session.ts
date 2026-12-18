import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../core/query-keys';
import { createOrganization, loadSession, readCachedSession, signInWithEmail, signOut } from './auth.api';
import { registerScope } from './permissions';
import type { SessionState } from './session.types';

export function didSessionScopeChange(previous: SessionState | undefined, next: SessionState): boolean {
  if (previous?.status !== 'ready') {
    return false;
  }

  if (next.status !== 'ready') {
    return true;
  }

  return registerScope(previous.session) !== registerScope(next.session);
}

export async function fetchVerifiedSession(client: QueryClient): Promise<SessionState> {
  const previous = client.getQueryData<SessionState>(queryKeys.session);
  const next = await loadSession();

  if (didSessionScopeChange(previous, next)) {
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== queryKeys.session[0] });
  }

  return next;
}

export function useSessionQuery() {
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: ({ client }) => fetchVerifiedSession(client),
    initialData: readCachedSession,
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useSignIn() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (input: { email: string; password: string }) => signInWithEmail(input.email, input.password),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.session }),
  });
}

export function useCreateOrganization() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: createOrganization,
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.session }),
  });
}

export function useSignOut() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: signOut,
    onSettled: () => {
      client.clear();
      client.setQueryData<SessionState>(queryKeys.session, { status: 'signed_out' });
    },
  });
}
