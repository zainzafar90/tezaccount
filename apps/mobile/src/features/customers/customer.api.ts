import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError } from '../../core/api-error';
import { requestJson } from '../../core/http-client';
import { queryKeys } from '../../core/query-keys';
import { useRequestKey } from '../../core/use-request-key';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { statementQueryParams } from '../../design/statement-period';
import {
  customerDetailSchema, customerDirectorySchema, customerInput, customerKhataSchema,
  customerPath, customerStatementSchema, nextCustomerPage,
} from './customer-register';

const saved = z.object({ ok: z.literal(true), customer: z.object({ id: z.string().uuid() }) });
const validId = z.string().uuid();

export function useCustomers(search: string, khata: boolean) {
  const { scope, session, online } = useWorkspace();
  const access = accessFor(session);
  const q = search.trim();
  const schema = khata ? customerKhataSchema : customerDirectorySchema;

  return useInfiniteQuery({
    queryKey: queryKeys.salesRegister(scope, 'customers', q, khata),
    enabled: online && access.customers && (!khata || access.khata),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => requestJson(customerPath(q, pageParam, khata), schema),
    getNextPageParam: (page, _pages, offset) => nextCustomerPage(page, offset),
  });
}

export function useCustomer(customerId: string, enabled = true) {
  const { scope, session, online } = useWorkspace();
  const access = accessFor(session);

  return useQuery({
    queryKey: queryKeys.salesRegister(scope, 'customer', customerId),
    enabled: enabled && online && access.customers && access.khata && validId.safeParse(customerId).success,
    queryFn: async () => {
      const path = `/api/khata/customers/${validId.parse(customerId)}`;
      const { customer } = await requestJson(path, customerDetailSchema, { timeoutMs: 30_000 });

      return customer;
    },
  });
}

export function useCustomerStatement(customerId: string, range: { fromDate?: string; toDate?: string }, detailed: boolean) {
  const { scope, session, online } = useWorkspace();
  const access = accessFor(session);
  const valid = validId.safeParse(customerId).success;

  return useQuery({
    queryKey: queryKeys.salesRegister(scope, 'customer-statement', customerId, range.fromDate ?? '', range.toDate ?? '', detailed),
    enabled: online && access.customers && access.khata && valid,
    queryFn: () => {
      const qs = statementQueryParams(range, detailed);
      const join = qs ? '&' : '?';

      return requestJson(
        `/api/sales/customers/${validId.parse(customerId)}/statement${qs}${join}includeClaimItems=1`,
        customerStatementSchema,
        { timeoutMs: 30_000 }
      );
    },
  });
}

export function useCustomerForEdit(customerId: string) {
  const { scope, session, online } = useWorkspace();

  return useQuery({
    queryKey: queryKeys.salesRegister(scope, 'customer-edit', customerId),
    enabled: online && accessFor(session).editCustomer && validId.safeParse(customerId).success,
    queryFn: async () => {
      const path = customerPath('', 0, false, validId.parse(customerId));
      const page = await requestJson(path, customerDirectorySchema);
      const match = page.customers.find((row) => row.id === customerId);

      if (!match) {
        throw new ApiError('Customer not found', { status: 404, kind: 'http' });
      }

      return match;
    },
  });
}

export function useSaveCustomer(customerId?: string) {
  const { scope } = useWorkspace();
  const client = useQueryClient();
  const requestKey = useRequestKey();

  return useMutation({
    mutationFn: async ({ name, phone }: { name: string; phone: string }) => {
      const input = customerInput(name, phone, Boolean(customerId));

      if (!input.success) {
        throw new ApiError('Check the business name and phone.', { status: 400, kind: 'http' });
      }

      if (customerId) {
        return requestJson(`/api/masters/customers/${validId.parse(customerId)}`, saved, { method: 'PATCH', body: input.data });
      }

      return requestJson('/api/masters/customers', saved, {
        method: 'POST', body: input.data, headers: { 'Idempotency-Key': requestKey(input.data) },
      });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.sales(scope) });
    },
  });
}
