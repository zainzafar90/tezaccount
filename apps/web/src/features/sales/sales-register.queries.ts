import { keepPreviousData, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { currentMonthPeriod } from '../../app/format-date';
import { useTenantPrefetch, useTenantQuery } from '../../app/use-tenant-query';
import type { DirectoryParams } from '../masters/party-directory.api';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import { refreshInvoicePreviewOnConflict } from './sales-preview.api';
import {
  postAllocateReceiptAdvance,
  postOffsetSalesCredit,
} from '../khata/khata.api';
import {
  fetchCustomerStatement,
  fetchSalesCustomers,
  fetchSalesReceipts,
  type SalesReceiptsQueryParams,
} from './sales-activity.api';
import {
  createBatchSalesInvoices,
  createFullSalesInvoice,
  fetchSalesInvoiceDetail,
  fetchSalesRegister,
  type CreateFullSalesInvoicePayload,
  type SalesRegisterParams,
} from './sales-register.api';

function refreshSalesLedger(qc: QueryClient) {
  void invalidateLedgerQueries(qc);
}

export function useSalesReceipts(params?: SalesReceiptsQueryParams) {
  return useTenantQuery({
    queryKey: params ? [...queryKeys.salesReceipts, params] : queryKeys.salesReceipts,
    queryFn: ({ signal }) => fetchSalesReceipts(params, signal),
    placeholderData: keepPreviousData,
  });
}

export function useSalesCustomers(params?: DirectoryParams) {
  return useTenantQuery({
    queryKey: [...queryKeys.salesCustomers, params] as const,
    queryFn: ({ signal }) => fetchSalesCustomers(params, signal),
    placeholderData: keepPreviousData,
  });
}

export function useCustomerStatement(customerId: string | null, fromDate?: string, toDate?: string, detailed = false) {
  return useTenantQuery({
    queryKey: ['customer-statement', customerId ?? '', fromDate ?? '', toDate ?? '', detailed ? 1 : 0] as const,
    queryFn: ({ signal }) => fetchCustomerStatement(customerId ?? '', fromDate, toDate, detailed, signal),
    enabled: Boolean(customerId),
    placeholderData: keepPreviousData,
  });
}

export function useSalesRegister(params?: SalesRegisterParams, enabled = true) {
  return useTenantQuery({
    queryKey: params ? [...queryKeys.salesRegister, params] : queryKeys.salesRegister,
    queryFn: ({ signal }) => fetchSalesRegister(params, signal),
    enabled,
    placeholderData: params?.customerId ? undefined : (prev) => prev,
  });
}

export function useSalesInvoiceDetail(invoiceId: string | null) {
  return useTenantQuery({
    queryKey: queryKeys.salesInvoiceDetail(invoiceId ?? ''),
    queryFn: ({ signal }) => fetchSalesInvoiceDetail(invoiceId ?? '', signal),
    enabled: Boolean(invoiceId),
  });
}

export function usePrefetchCustomerStatement() {
  const prefetch = useTenantPrefetch();

  return useCallback(
    (customerId: string) => {
      const { from, to } = currentMonthPeriod();

      prefetch({
        queryKey: ['customer-statement', customerId, from, to, 1] as const,
        queryFn: ({ signal }) => fetchCustomerStatement(customerId, from, to, true, signal),
      });
    },
    [prefetch]
  );
}

export function usePrefetchInvoiceDetail() {
  const prefetch = useTenantPrefetch();

  return useCallback(
    (invoiceId: string) => {
      prefetch({
        queryKey: queryKeys.salesInvoiceDetail(invoiceId),
        queryFn: ({ signal }) => fetchSalesInvoiceDetail(invoiceId, signal),
      });
    },
    [prefetch]
  );
}

export function useCreateFullInvoiceMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateFullSalesInvoicePayload) => createFullSalesInvoice(payload),
    onError: (error) => refreshInvoicePreviewOnConflict(qc, error),
    onSuccess: () => refreshSalesLedger(qc),
  });
}

export function useBatchInvoicesMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (payload: Parameters<typeof createBatchSalesInvoices>[0]) => createBatchSalesInvoices(payload),
    onSuccess: () => refreshSalesLedger(qc),
  });
}

export function useAllocateReceiptAdvanceMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (vars: { receiptId: string; payload: Parameters<typeof postAllocateReceiptAdvance>[1] }) =>
      postAllocateReceiptAdvance(vars.receiptId, vars.payload),
    onSuccess: () => refreshSalesLedger(qc),
  });
}

export function useOffsetSalesCreditMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (vars: { creditId: string; payload: Parameters<typeof postOffsetSalesCredit>[1] }) =>
      postOffsetSalesCredit(vars.creditId, vars.payload),
    onSuccess: () => refreshSalesLedger(qc),
  });
}
