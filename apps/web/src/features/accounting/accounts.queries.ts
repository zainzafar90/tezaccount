import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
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
  return useTenantQuery({
    queryKey: queryKeys.coaAccounts,
    queryFn: fetchChartOfAccounts,
    branchScoped: false,
  });
}

export function useActiveBankAccounts() {
  return useTenantQuery({
    queryKey: queryKeys.bankingAccounts,
    queryFn: fetchActiveBankAccounts,
    branchScoped: false,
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
