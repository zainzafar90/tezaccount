import { keepPreviousData, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import type { PostCashVoucherInput, TransitionPdcInput } from '@tezaccount/shared';
import { useIdempotentMutation } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import {
  fetchBankAccountLedger,
  fetchBankActivity,
  fetchBankReconciliation,
  fetchBankingOverview,
  fetchExpenseForm,
  postBankReconciliation,
  postBankTransfer,
  postCashVoucher,
  postContraPayment,
  postCreatePdc,
  postTransitionPdc,
} from './banking.api';

export function useBankingOverview() {
  return useTenantQuery({
    queryKey: queryKeys.banking,
    queryFn: ({ signal }) => fetchBankingOverview(signal),
    branchScoped: false,
  });
}

export function useBankActivity() {
  return useTenantQuery({
    queryKey: [...queryKeys.banking, 'activity'],
    queryFn: ({ signal }) => fetchBankActivity(signal),
  });
}

export function useBankAccountLedger(
  bankAccountId: string | null,
  fromDate?: string,
  toDate?: string,
  page?: { limit: number; offset: number }
) {
  return useTenantQuery({
    queryKey: [...queryKeys.banking, 'ledger', bankAccountId, fromDate ?? '', toDate ?? '', page?.offset ?? 0],
    queryFn: ({ signal }) => fetchBankAccountLedger(bankAccountId ?? '', fromDate, toDate, page, signal),
    enabled: Boolean(bankAccountId),
    placeholderData: keepPreviousData,
  });
}

export function useBankReconciliation(bankAccountId: string | null, asOfDate: string) {
  return useTenantQuery({
    queryKey: [...queryKeys.banking, 'reconciliation', bankAccountId, asOfDate],
    queryFn: ({ signal }) => fetchBankReconciliation(bankAccountId ?? '', asOfDate, signal),
    branchScoped: false,
    enabled: Boolean(bankAccountId && asOfDate),
  });
}

function useRefreshingMutation<TArgs, TResult>(scope: string, mutationFn: (args: TArgs, key: string) => Promise<TResult>) {
  const queryClient = useQueryClient();

  return useIdempotentMutation({
    idempotencyScope: scope,
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.banking });
      void queryClient.invalidateQueries({ queryKey: queryKeys.purchases });
      invalidateLedgerQueries(queryClient);
    },
  });
}

export function useBankingMutations() {
  return {
    createPdc: useRefreshingMutation('banking:create-pdc', postCreatePdc),
    transitionPdc: useRefreshingMutation('banking:transition-pdc', (args: { pdcId: string; payload: TransitionPdcInput }, key) =>
      postTransitionPdc(args.pdcId, args.payload, key)
    ),
    transfer: useRefreshingMutation('banking:transfer', postBankTransfer),
    voucher: useRefreshingMutation('banking:voucher', postCashVoucher),
    contra: useRefreshingMutation('banking:contra', postContraPayment),
    saveReconciliation: useRefreshingMutation('banking:reconciliation', postBankReconciliation),
  };
}

export function useExpenseForm() {
  return useTenantQuery({ queryKey: [...queryKeys.banking, 'expense-form'], queryFn: ({ signal }) => fetchExpenseForm(signal) });
}

export function useQuickExpenseMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (vars: { payload: PostCashVoucherInput; idempotencyKey: string }) =>
      postCashVoucher(vars.payload, vars.idempotencyKey),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.banking });
      invalidateLedgerQueries(queryClient);
    },
  });
}
