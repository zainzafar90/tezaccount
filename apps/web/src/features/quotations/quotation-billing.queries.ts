import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BillingAction, BillingPolicy, BillingTerms } from '@tezaccount/shared';
import { useRef } from 'react';
import { requestJson } from '../../app/http-client';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';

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

export function useQuotationBilling(quoteId?: string) {
  const client = useQueryClient();
  const pending = useRef<{ body: string; key: string } | null>(null);
  const path = quoteId ? '/api/sales/quotes/' + quoteId + '/billing' : '/api/sales/quotation-policy';

  const query = useQuery({
    queryKey: [...queryKeys.quotationBilling, path],
    queryFn: ({ signal }) => requestJson<BillingDetails>(path, { signal }),
    gcTime: 0,
  });
  const mutation = useMutation({
    mutationFn: (input: BillingAction | BillingPolicy) => {
      const body = JSON.stringify(input);

      if (pending.current?.body !== body) {
        pending.current = { body, key: crypto.randomUUID() };
      }

      return requestJson<BillingResult>(path, { method: 'POST', headers: { 'Idempotency-Key': pending.current.key }, body });
    },
    onSuccess: async response => {
      pending.current = null;

      void client.invalidateQueries({ queryKey: ['quotations'] });

      if (response.order || response.invoice) {
        void client.invalidateQueries({ queryKey: ['quotation-detail', quoteId] });
        void client.invalidateQueries({ queryKey: queryKeys.salesPipeline });
        void invalidateLedgerQueries(client);

        return;
      }

      if (quoteId) {
        await client.invalidateQueries({ queryKey: queryKeys.quotationBilling });
      }
    },
  });

  return { query, mutation };
}
