import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  return useQuery({
    queryKey: queryKeys.banking,
    queryFn: ({ signal }) => fetchBankingOverview(signal),
  });
}

export function useBankActivity() {
  return useQuery({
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
  return useQuery({
    queryKey: [...queryKeys.banking, 'ledger', bankAccountId, fromDate ?? '', toDate ?? '', page?.offset ?? 0],
    queryFn: ({ signal }) => fetchBankAccountLedger(bankAccountId ?? '', fromDate, toDate, page, signal),
    enabled: Boolean(bankAccountId),
    placeholderData: keepPreviousData,
  });
}

export function useBankReconciliation(bankAccountId: string | null, asOfDate: string) {
  return useQuery({
    queryKey: [...queryKeys.banking, 'reconciliation', bankAccountId, asOfDate ?? ''],
    queryFn: ({ signal }) => fetchBankReconciliation(bankAccountId ?? '', asOfDate, signal),
    enabled: Boolean(bankAccountId && asOfDate),
  });
}

export function useBankingMutations() {
  const queryClient = useQueryClient();

  function refreshAll() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.banking });
    void queryClient.invalidateQueries({ queryKey: queryKeys.purchases });
    invalidateLedgerQueries(queryClient);
  }

  return {
    createPdc: useIdempotentMutation({ idempotencyScope: 'banking:create-pdc', mutationFn: postCreatePdc, onSuccess: refreshAll }),
    transitionPdc: useIdempotentMutation({
      idempotencyScope: 'banking:transition-pdc',
      mutationFn: (args: { pdcId: string; payload: TransitionPdcInput }, key: string) =>
        postTransitionPdc(args.pdcId, args.payload, key),
      onSuccess: refreshAll,
    }),
    transfer: useIdempotentMutation({ idempotencyScope: 'banking:transfer', mutationFn: postBankTransfer, onSuccess: refreshAll }),
    voucher: useIdempotentMutation({ idempotencyScope: 'banking:voucher', mutationFn: postCashVoucher, onSuccess: refreshAll }),
    contra: useIdempotentMutation({ idempotencyScope: 'banking:contra', mutationFn: postContraPayment, onSuccess: refreshAll }),
    saveReconciliation: useIdempotentMutation({ idempotencyScope: 'banking:reconciliation', mutationFn: postBankReconciliation, onSuccess: refreshAll }),
  };
}

export function useExpenseForm() {
  return useQuery({ queryKey: [...queryKeys.banking, 'expense-form'], queryFn: ({ signal }) => fetchExpenseForm(signal) });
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
