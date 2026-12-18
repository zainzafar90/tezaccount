import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import type { ReverseJournalInput } from '@tezaccount/shared';
import { useIdempotentMutation } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import { fetchAccountingStatements, fetchJournalDetail, fetchJournalRegister, postJournalReversal, postManualJournalVoucher } from './accounting.api';
import type { AccountingBasis, JournalRegisterParams } from './accounting.types';

export function useAccountingStatements(
  basis: AccountingBasis,
  unitFilter: string,
  fromDate?: string,
  toDate?: string,
  nominalPage?: { limit: number; offset: number }
) {
  return useTenantQuery({
    queryKey: [...queryKeys.accounting(basis, unitFilter), fromDate ?? '', toDate ?? '', nominalPage?.offset ?? 0],
    queryFn: ({ signal }) => fetchAccountingStatements(basis, unitFilter || undefined, fromDate || undefined, toDate || undefined, nominalPage, signal),
    placeholderData: keepPreviousData,
  });
}

export function useJournalRegister(params: JournalRegisterParams) {
  return useTenantQuery({
    queryKey: [...queryKeys.accountingJournals, params],
    queryFn: ({ signal }) => fetchJournalRegister(params, signal),
    placeholderData: keepPreviousData,
  });
}

export function useJournalDetail(journalId: string | null) {
  return useTenantQuery({
    queryKey: [...queryKeys.accountingJournals, 'detail', journalId ?? ''],
    queryFn: ({ signal }) => fetchJournalDetail(journalId ?? '', signal),
    enabled: Boolean(journalId),
  });
}

export function useManualJournalMutations() {
  const queryClient = useQueryClient();

  function refresh() {
    invalidateLedgerQueries(queryClient);
    void queryClient.invalidateQueries({ queryKey: queryKeys.projectsBudgetsOverview });
  }

  return {
    postJournal: useIdempotentMutation({ idempotencyScope: 'accounting:post-journal', mutationFn: postManualJournalVoucher, onSuccess: refresh }),
    reverseJournal: useIdempotentMutation({
      idempotencyScope: 'accounting:reverse-journal',
      mutationFn: (args: { journalId: string; payload: ReverseJournalInput }, key: string) =>
        postJournalReversal(args.journalId, args.payload, key),
      onSuccess: refresh,
    }),
  };
}
