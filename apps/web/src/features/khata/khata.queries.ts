import type { DocumentDraftRef } from '@tezaccount/shared';
import { keepPreviousData, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useTenantPrefetch, useTenantQuery } from '../../app/use-tenant-query';
import { useTranslation } from 'react-i18next';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import { refreshInvoicePreviewOnConflict } from '../sales/sales-preview.api';
import {
  fetchKhataCustomerDetail, fetchKhataOverview, fetchPartyTimeline, postCombinedInvoice, postReceivePdc,
  postTranchePayment, postWarrantyClaim, type KhataOverviewParams, type PartyTimelineParams,
} from './khata.api';
import type { ReceiveRequest } from './receive-payment-request';
import { apiErrorMessage } from '../../app/api-error-message';

export function useKhataOverview(enabled = true, params?: KhataOverviewParams) {
  return useTenantQuery({
    queryKey: params
      ? [...queryKeys.khata, params.limit ?? 0, params.offset ?? 0, params.q ?? '', params.slim ? 1 : 0, params.customerId ?? '', params.showZero ? 1 : 0]
      : queryKeys.khata,
    queryFn: ({ signal }) => fetchKhataOverview(params, signal),
    branchScoped: false,
    enabled,
    placeholderData: params?.customerId ? undefined : (prev) => prev,
  });
}

export function useKhataCustomerDetail(customerId: string | undefined) {
  return useTenantQuery({
    queryKey: [...queryKeys.khata, 'customer', customerId ?? ''],
    queryFn: ({ signal }) => fetchKhataCustomerDetail(customerId ?? '', signal),
    enabled: Boolean(customerId),
  });
}

export function usePrefetchKhataCustomer() {
  const prefetch = useTenantPrefetch();

  return useCallback(
    (customerId: string) => {
      prefetch({
        queryKey: [...queryKeys.khata, 'customer', customerId] as const,
        queryFn: ({ signal }) => fetchKhataCustomerDetail(customerId, signal),
      });
    },
    [prefetch]
  );
}

export function usePartyTimeline(customerId: string | undefined, params?: PartyTimelineParams) {
  return useTenantQuery({
    queryKey: [
      ...queryKeys.khata,
      'timeline',
      customerId ?? '',
      params?.fromDate ?? '',
      params?.toDate ?? '',
      params?.limit ?? 0,
    ],
    queryFn: ({ signal }) => fetchPartyTimeline(customerId ?? '', params, signal),
    enabled: Boolean(customerId),
    placeholderData: keepPreviousData,
  });
}

interface MutationCallbacks {
  onSuccessMessage: (message: string) => void;
  onErrorMessage: (message: string) => void;
}

export function useKhataMutations({ onSuccessMessage, onErrorMessage }: MutationCallbacks) {
  const queryClient = useQueryClient();
  const { t } = useTranslation('ledger');

  const saleMutation = useMutation({
    mutationFn: postCombinedInvoice,
    onSuccess: (res) => {
      onSuccessMessage(t('toast.invoicePosted', { invoiceNumber: res.invoiceNumber }));
      invalidateLedgerQueries(queryClient);
    },
    onError: (err: Error) => {
      onErrorMessage(apiErrorMessage(err));

      return refreshInvoicePreviewOnConflict(queryClient, err);
    },
  });

  const claimMutation = useMutation({
    mutationFn: postWarrantyClaim,
    onSuccess: (res) => {
      onSuccessMessage(t('toast.claimLogged', { claimNumber: res.claimNumber }));
      invalidateLedgerQueries(queryClient);
    },
    onError: (err: Error) => onErrorMessage(apiErrorMessage(err)),
  });

  return { saleMutation, claimMutation };
}

export interface ReceivePaymentResult {
  route: ReceiveRequest['route'];
  reference: string;
}

export function useReceivePaymentMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { request: ReceiveRequest; idempotencyKey: string; draft?: DocumentDraftRef }): Promise<ReceivePaymentResult> => {
      if (input.request.route === 'pdc') {
        const res = await postReceivePdc({ ...input.request.body, draft: input.draft }, input.idempotencyKey);

        return { route: 'pdc', reference: res.pdc.chequeNumber };
      }

      const res = await postTranchePayment({ ...input.request.body, idempotencyKey: input.idempotencyKey, draft: input.draft });

      return { route: 'tranche', reference: res.voucherNo };
    },
    onSuccess: () => {
      void invalidateLedgerQueries(queryClient);
    },
  });
}
