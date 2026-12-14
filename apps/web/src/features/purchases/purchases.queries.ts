import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clearIdempotencyScope, useIdempotentMutation } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import {
  fetchPurchasesOverview,
  postSupplierBill,
  postSupplierPayment,
  type PurchasesOverviewParams,
} from './purchases.api';

export function usePurchasesOverview(params?: PurchasesOverviewParams, enabled = true) {
  return useQuery({
    queryKey: params ? [...queryKeys.purchases, params] : queryKeys.purchases,
    queryFn: ({ signal }) => fetchPurchasesOverview(params, signal),
    enabled,
    placeholderData: (prev) => prev,
  });
}

export function useCreateSupplierBillMutation() {
  const queryClient = useQueryClient();

  return useIdempotentMutation({
    idempotencyScope: 'purchases:supplier-bill',
    mutationFn: postSupplierBill,
    onSuccess: () => {
      clearIdempotencyScope('fixed-assets:depreciation');
      void queryClient.invalidateQueries({ queryKey: queryKeys.purchases });
      invalidateLedgerQueries(queryClient);
    },
  });
}

export function useRecordSupplierPaymentMutation() {
  const queryClient = useQueryClient();

  return useIdempotentMutation({
    idempotencyScope: 'purchases:supplier-payment',
    mutationFn: postSupplierPayment,
    onSuccess: () => {
      clearIdempotencyScope('fixed-assets:depreciation');
      void queryClient.invalidateQueries({ queryKey: queryKeys.purchases });
      invalidateLedgerQueries(queryClient);
    },
  });
}
