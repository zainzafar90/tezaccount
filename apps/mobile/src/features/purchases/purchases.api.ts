import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { CreateSupplierInput } from '@tezaccount/shared';
import { z } from 'zod';
import { ApiError, isAccessFailure } from '../../core/api-error';
import { requestJson } from '../../core/http-client';
import { queryKeys } from '../../core/query-keys';
import { useRequestKey } from '../../core/use-request-key';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { purchasePath, type PurchaseFilters } from './purchase-path';
import { billPage, billsSchema, nextPurchasePage, paymentPage, paymentsSchema, supplierPage, suppliersSchema } from './purchase-register';

const savedSupplier = z.object({ ok: z.literal(true) });

export function usePurchaseRegister(filters: PurchaseFilters) {
  const { session, scope, online } = useWorkspace();
  const access = accessFor(session);
  const allowed = access[filters.tab];
  const query = useInfiniteQuery({
    enabled: online && allowed,
    queryKey: queryKeys.register(scope, filters.tab, filters),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const path = purchasePath(filters, pageParam);

      switch (filters.tab) {
        case 'suppliers':
          return supplierPage(await requestJson(path, suppliersSchema), access.cost);
        case 'bills':
          return billPage(await requestJson(path, billsSchema));
        case 'payments':
          return paymentPage(await requestJson(path, paymentsSchema));
      }
    },
    getNextPageParam: (page, _pages, offset) => nextPurchasePage(page, offset),
  });
  const error = allowed ? query.error : new ApiError('Restricted', { kind: 'http', status: 403 });
  const denied = isAccessFailure(error);
  const visible = online && !denied && (!error || query.isFetchNextPageError);
  const pages = visible ? query.data?.pages : undefined;

  return {
    query, error, online, denied,
    rows: pages?.flatMap((page) => page.rows) ?? [],
    first: pages?.[0],
  };
}

export function useNewSupplier() {
  const { scope } = useWorkspace();
  const client = useQueryClient();
  const requestKey = useRequestKey();

  return useMutation({
    mutationFn: (body: CreateSupplierInput) => requestJson('/api/masters/suppliers', savedSupplier, {
      method: 'POST', body, headers: { 'Idempotency-Key': requestKey(body) },
    }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.register(scope, 'suppliers') });
    },
  });
}
