import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateAccountInput, UpdateAccountInput } from '@tezaccount/shared';
import { useIdempotentMutation } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import {
  fetchActiveBankAccounts,
  fetchChartOfAccounts,
  patchUpdateAccount,
  postCreateAccount,
} from './accounting.api';

export function useChartOfAccounts() {
  return useQuery({
    queryKey: queryKeys.coaAccounts,
    queryFn: fetchChartOfAccounts,
  });
}

export function useActiveBankAccounts() {
  return useQuery({
    queryKey: queryKeys.bankingAccounts,
    queryFn: fetchActiveBankAccounts,
  });
}

export function useAccountMutations() {
  const queryClient = useQueryClient();

  function refreshAll() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.coaAccounts });
    void queryClient.invalidateQueries({ queryKey: queryKeys.bankingAccounts });
    void queryClient.invalidateQueries({ queryKey: queryKeys.banking });
    void queryClient.invalidateQueries({ queryKey: queryKeys.masters });
    invalidateLedgerQueries(queryClient);
  }

  return {
    createAccount: useIdempotentMutation({
      idempotencyScope: 'accounts:create',
      mutationFn: (payload: CreateAccountInput & { idempotencyKey?: string }, key: string) => postCreateAccount(payload, key),
      onSuccess: refreshAll,
    }),
    updateAccount: useMutation({
      mutationFn: (args: { accountId: string; payload: UpdateAccountInput }) =>
        patchUpdateAccount(args.accountId, args.payload),
      onSuccess: refreshAll,
    }),
  };
}
