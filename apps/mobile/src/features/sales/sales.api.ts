import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { requestJson } from '../../core/http-client';
import { queryKeys } from '../../core/query-keys';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import {
  invoiceDetailSchema, invoicesSchema, nextSalesOffset,
  receiptsSchema, salesPath, type SalesFilters,
} from './sales-register';
import { receiptDetailSchema } from './receipt-detail';

export function useSalesRegister(filters: SalesFilters) {
  const { session, scope, online } = useWorkspace();
  const access = accessFor(session);
  const schema = filters.kind === 'invoices' ? invoicesSchema : receiptsSchema;

  return useInfiniteQuery({
    queryKey: queryKeys.salesRegister(scope, filters.kind, filters),
    enabled: online && access[filters.kind],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => requestJson(salesPath(filters, pageParam), schema),
    getNextPageParam: (page, _pages, offset) => nextSalesOffset(page, offset),
  });
}

export function useInvoiceDetail(invoiceId: string, enabled = true) {
  const { session, scope, online } = useWorkspace();
  const validId = z.string().uuid().safeParse(invoiceId).success;

  const access = accessFor(session);

  return useQuery({
    queryKey: queryKeys.salesRegister(scope, 'invoice', invoiceId),
    enabled: enabled && online && validId && (access.invoices || access.salesCredits),
    queryFn: () => requestJson(`/api/sales/invoices/${encodeURIComponent(invoiceId)}/detail`, invoiceDetailSchema),
  });
}

export function useReceiptDetail(receiptId: string) {
  const { session, scope, online } = useWorkspace();
  const validId = z.string().uuid().safeParse(receiptId).success;

  return useQuery({
    queryKey: queryKeys.salesRegister(scope, 'receipt', receiptId),
    enabled: online && validId && accessFor(session).receipts,
    queryFn: () => requestJson(`/api/sales/receipts/${encodeURIComponent(receiptId)}/detail`, receiptDetailSchema),
  });
}
