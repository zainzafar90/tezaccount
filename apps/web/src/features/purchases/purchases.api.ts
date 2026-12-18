import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { currentMonthPeriod } from '../../app/format-date';
import { useTenantPrefetch, useTenantQuery } from '../../app/use-tenant-query';
import type { DocumentDraftRef, CreateSupplierBillInput, ListRanges, RecordSupplierPaymentInput } from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { clearIdempotencyScope, idempotencyHeaders, useIdempotentMutation } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import type { PurchasesOverviewDto, SupplierBillDetailDto } from './purchases.types';

export interface PurchasesOverviewParams extends ListRanges {
  registerOnly?: boolean;
  filter?: string;
  filters?: string[];
  bankAccountId?: string;
  bankAccountIds?: string[];
  limit?: number;
  offset?: number;
  slim?: boolean;
  tab?: 'bills' | 'orders' | 'payments';
  q?: string;
  supplierId?: string;
  supplierIds?: string[];
  statusFilter?: 'all' | 'open' | 'paid';
  statusFilters?: string[];
  paymentMode?: string;
  paymentModes?: string[];
  dateFrom?: string;
  dateTo?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

const RANGE_KEYS = ['bankAccountId', 'docNo', 'numberFrom', 'numberTo', 'minAmount', 'maxAmount', 'minBalance', 'maxBalance'] as const;

export function fetchPurchasesOverview(params: PurchasesOverviewParams = {}, signal?: AbortSignal): Promise<PurchasesOverviewDto> {
  const { tab, statusFilter, paymentMode, sortBy } = params;
  const entries: Array<readonly [string, string | false | undefined]> = [
    ['limit', params.limit === undefined ? undefined : String(params.limit)],
    ['offset', params.offset ? String(params.offset) : undefined],
    ['slim', params.slim && '1'],
    ['registerOnly', params.registerOnly && '1'],
    ...RANGE_KEYS.map((key) => [key, params[key]] as const),
    ['bankAccountIds', params.bankAccountIds?.length ? params.bankAccountIds.join(',') : undefined],
    [tab === 'bills' ? 'billType' : 'purchaseStatus', params.filters?.length ? params.filters.join(',') : params.filter],
    ['tab', tab],
    ['q', params.q?.trim()],
    ['supplierId', params.supplierId],
    ['supplierIds', params.supplierIds?.length ? params.supplierIds.join(',') : undefined],
    ['statusFilter', statusFilter !== 'all' && statusFilter],
    ['statusFilters', params.statusFilters?.length ? params.statusFilters.join(',') : undefined],
    ['paymentMode', paymentMode !== 'all' && paymentMode],
    ['paymentModes', params.paymentModes?.length ? params.paymentModes.join(',') : undefined],
    ['dateFrom', params.dateFrom],
    ['dateTo', params.dateTo],
    ['sortBy', sortBy],
    ['sortDir', sortBy && (params.sortDir ?? 'desc')],
  ];
  const qs = new URLSearchParams(entries.flatMap(([key, value]) => (value ? [[key, value]] : [])));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  return requestJson<PurchasesOverviewDto>(`/api/purchases/overview${suffix}`, { signal });
}

export function postSupplierBill(
  payload: CreateSupplierBillInput & { idempotencyKey?: string; draft?: DocumentDraftRef },
  fallbackKey?: string
) {
  const { idempotencyKey, ...body } = payload;

  return requestJson<{ ok: boolean; bill: { id: string; billNumber: string; totalMinor: string } }>('/api/purchases/bills', {
    method: 'POST',
    headers: idempotencyHeaders(idempotencyKey ?? fallbackKey),
    body: JSON.stringify(body),
  });
}

export function postSupplierPayment(payload: RecordSupplierPaymentInput & { draft?: DocumentDraftRef }, idempotencyKey?: string) {
  return requestJson<{ ok: boolean; payment: { voucherNo: string } }>('/api/purchases/payments', {
    method: 'POST',
    headers: idempotencyHeaders(idempotencyKey),
    body: JSON.stringify(payload),
  });
}

export function usePurchasesOverview(params?: PurchasesOverviewParams, enabled = true) {
  return useTenantQuery({
    queryKey: params ? [...queryKeys.purchases, params] : queryKeys.purchases,
    queryFn: ({ signal }) => fetchPurchasesOverview(params, signal),
    enabled,
    placeholderData: (prev) => prev,
  });
}

export function useSupplierBillDetail(billId: string | null) {
  return useTenantQuery({
    queryKey: [...queryKeys.purchases, 'bill-detail', billId],
    queryFn: ({ signal }) => requestJson<SupplierBillDetailDto>(`/api/purchases/bills/${encodeURIComponent(billId ?? '')}/detail`, { signal }),
    enabled: Boolean(billId),
  });
}

export function usePrefetchSupplierStatement() {
  const prefetch = useTenantPrefetch();

  return useCallback(
    (supplierId: string) => {
      const { from, to } = currentMonthPeriod();
      const qs = new URLSearchParams({ fromDate: from, toDate: to, detailed: '1' }).toString();

      prefetch({
        queryKey: ['supplier-statement', supplierId, from, to, true] as const,
        queryFn: ({ signal }) => requestJson(`/api/purchases/suppliers/${encodeURIComponent(supplierId)}/statement?${qs}`, { signal }),
      });
    },
    [prefetch]
  );
}

function usePurchasesPostMutation<TInput, TResult>(scope: string, mutationFn: (input: TInput, key?: string) => Promise<TResult>) {
  const queryClient = useQueryClient();

  return useIdempotentMutation({
    idempotencyScope: scope,
    mutationFn,
    onSuccess: () => {
      clearIdempotencyScope('fixed-assets:depreciation');
      void invalidateLedgerQueries(queryClient);
    },
  });
}

export function useCreateSupplierBillMutation() {
  return usePurchasesPostMutation('purchases:supplier-bill', postSupplierBill);
}

export function useRecordSupplierPaymentMutation() {
  return usePurchasesPostMutation('purchases:supplier-payment', postSupplierPayment);
}
