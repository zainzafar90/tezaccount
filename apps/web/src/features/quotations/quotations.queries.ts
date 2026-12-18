import { keepPreviousData, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import type { BillingAction, BillingPolicy, BillingTerms } from '@tezaccount/shared';
import { ApiHttpError, requestJson } from '../../app/http-client';
import { createIdempotencyTracker, idempotencyHeaders } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import {
  approveQuotationToInvoice,
  createPipelineDocument,
  fetchQuotationDetail,
  fetchQuotations,
  runQuotationStatusAction,
  updateQuotation,
  type QuotationsFilterParams,
} from './quotations.api';

export interface BillingDetails {
  canManage: boolean;
  canRequest: boolean;
  canApprove: boolean;
  canOrder: boolean;
  canInvoice: boolean;
  policy: BillingPolicy;
  quoteVersion: number;
  lines: (BillingTerms & { code: string; product: string })[];
  active: { id: string; state: 'pending' | 'authorized'; reason: string; lines: BillingTerms[]; mine: boolean } | null;
}

interface BillingResult {
  invoice?: { invoiceNumber: string };
  order?: { docNumber: string };
}

function invalidateQuote(qc: QueryClient, quoteId?: string) {
  void qc.invalidateQueries({ queryKey: ['quotations'] });
  void qc.invalidateQueries({ queryKey: ['quotation-detail', quoteId] });
  void qc.invalidateQueries({ queryKey: queryKeys.salesPipeline });
}

export function useQuotationsList(params: QuotationsFilterParams) {
  return useTenantQuery({
    queryKey: ['quotations', params] as const,
    queryFn: ({ signal }) => fetchQuotations(params, signal),
    placeholderData: keepPreviousData,
  });
}

export function useQuotationDetail(quoteId: string | null) {
  return useTenantQuery({
    queryKey: ['quotation-detail', quoteId ?? ''] as const,
    queryFn: ({ signal }) => fetchQuotationDetail(quoteId ?? '', signal),
    enabled: Boolean(quoteId),
  });
}

export function useCreatePipelineDocMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: createPipelineDocument,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['quotations'] });
      void qc.invalidateQueries({ queryKey: queryKeys.salesPipeline });
    },
    onError: (err) => {
      if (err instanceof ApiHttpError && err.status === 412) {
        void qc.invalidateQueries({ queryKey: ['quotation-customer-prices'] });
      }
    },
  });
}

export function useUpdateQuotationMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (vars: { quoteId: string; payload: Parameters<typeof updateQuotation>[1] }) => updateQuotation(vars.quoteId, vars.payload),
    onSuccess: (_, vars) => invalidateQuote(qc, vars.quoteId),
  });
}

export function useApproveQuotationMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (vars: { quoteId: string; payload: Parameters<typeof approveQuotationToInvoice>[1] }) =>
      approveQuotationToInvoice(vars.quoteId, vars.payload),
    onSuccess: (_, vars) => {
      invalidateQuote(qc, vars.quoteId);
      void qc.invalidateQueries({ queryKey: queryKeys.salesRegister });
      void qc.invalidateQueries({ queryKey: ['sales-receipts'] });
      invalidateLedgerQueries(qc);
    },
  });
}

export function useQuotationActionMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (vars: { quoteId: string; action: 'reject' | 'reopen' | 'convert' }) => runQuotationStatusAction(vars.quoteId, vars.action),
    onSuccess: (_, vars) => invalidateQuote(qc, vars.quoteId),
  });
}

export function useQuotationBilling(quoteId?: string) {
  const client = useQueryClient();
  const path = quoteId ? '/api/sales/quotes/' + quoteId + '/billing' : '/api/sales/quotation-policy';

  const query = useTenantQuery({
    queryKey: [...queryKeys.quotationBilling, path],
    queryFn: ({ signal }) => requestJson<BillingDetails>(path, { signal }),
    gcTime: 0,
  });
  const mutation = useMutation({
    mutationFn: (input: BillingAction | BillingPolicy) =>
      createIdempotencyTracker({ scope: 'quotations:billing:' + path }).run(input, (vars, idempotencyKey) =>
        requestJson<BillingResult>(path, { method: 'POST', headers: idempotencyHeaders(idempotencyKey), body: JSON.stringify(vars) })
      ),
    onSuccess: async response => {
      if (response.order || response.invoice) {
        invalidateQuote(client, quoteId);
        void invalidateLedgerQueries(client);

        return;
      }

      void client.invalidateQueries({ queryKey: ['quotations'] });

      if (quoteId) {
        await client.invalidateQueries({ queryKey: queryKeys.quotationBilling });
      }
    },
  });

  return { query, mutation };
}
