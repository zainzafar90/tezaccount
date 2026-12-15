import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../core/query-keys';
import { createOrganization, loadSession, signInWithEmail, signOut } from './auth.api';
import type { SessionState } from './session.types';

export function useSessionQuery() {
  return useQuery({ queryKey: queryKeys.session, queryFn: loadSession, staleTime: 5 * 60_000, retry: false });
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
