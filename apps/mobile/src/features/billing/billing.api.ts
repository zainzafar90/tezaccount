import { skipToken, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { CreateCombinedInvoiceInput, PreviewSalesInvoiceInput, RecordTranchePaymentInput } from '@tezaccount/shared';
import { requestJson } from '../../core/http-client';
import { queryKeys } from '../../core/query-keys';
import { useWorkspace } from '../auth/workspace-context';
import {
  customerChoicePath, customerChoicesSchema, nextChoiceOffset, previewResponseFor, postedInvoiceSchema, postedPaymentSchema, receiptBanksSchema,
} from './billing-responses';

export function useCustomerChoices(search: string, id?: string, enabled = true) {
  const { scope, online } = useWorkspace();
  const q = search.trim();

  return useInfiniteQuery({
    queryKey: queryKeys.salesRegister(scope, 'invoice-customers', q, id),
    enabled: online && enabled,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => requestJson(customerChoicePath(q, pageParam, id), customerChoicesSchema),
    getNextPageParam: (page, _pages, offset) => nextChoiceOffset(page, offset),
  });
}

export function useInvoicePreview(draft: PreviewSalesInvoiceInput | null) {
  const { scope, online } = useWorkspace();

  return useQuery({
    queryKey: queryKeys.salesRegister(scope, 'invoice-preview', draft),
    enabled: online && draft !== null,
    queryFn: draft ? () => requestJson('/api/sales/invoices/preview', previewResponseFor(draft), { method: 'POST', body: draft }) : skipToken,
  });
}

export function useReceiptBanks(enabled: boolean) {
  const { scope, online } = useWorkspace();

  return useQuery({
    queryKey: queryKeys.register(scope, 'receipt-banks'),
    enabled: online && enabled,
    queryFn: () => requestJson('/api/banking/accounts', receiptBanksSchema),
  });
}

export async function postInvoice(body: CreateCombinedInvoiceInput, key: string) {
  const result = await requestJson('/api/sales/invoices', postedInvoiceSchema, {
    method: 'POST', headers: { 'Idempotency-Key': key }, body, timeoutMs: 30_000,
  });

  return `Sales Invoice ${result.invoiceNumber} posted`;
}

export async function postPayment(body: RecordTranchePaymentInput, key: string) {
  const result = await requestJson('/api/sales/tranches', postedPaymentSchema, {
    method: 'POST', headers: { 'Idempotency-Key': key }, body, timeoutMs: 30_000,
  });

  return `Receipt ${result.voucherNo} saved`;
}
