import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DocumentDraftRef } from '@tezaccount/shared';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { requestJson } from '../../app/http-client';
import { idempotencyHeaders, useIdempotentMutation } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import { salesListQuery, type SalesListParams } from './sales-activity.api';

export interface SalesDocLine {
  id: string;
  productId: string;
  productName: string;
  qtyOrdered: number;
  qtyDispatched: number;
  qtyInvoiced: number;
  unitPrice: number;
  discountPct: number;
  taxPct: number;
  lineTotal: number;
}

export interface SalesPipelineDoc {
  id: string;
  docType: string;
  docNumber: string;
  customerId: string;
  customerName: string;
  docDate: string;
  dueDate: string | null;
  total: number;
  status: string;
  notes: string | null;
  actions?: { canDispatch: boolean; canInvoice: boolean };
  lines: SalesDocLine[];
}

export interface SalesPipelineOverview {
  quotes: SalesPipelineDoc[];
  orders: SalesPipelineDoc[];
  dispatches: Array<{ id: string; docNumber: string; docDate: string; customerName: string; status: string; notes: string | null }>;
  invoices: Array<{ id: string; docType: string; invoiceNumber: string; customerName: string; invoiceDate: string; dueDate: string | null; total: number; balanceDue: number; status: string }>;
  customers: Array<{ id: string; name: string; discountPct: number }>;
  products: Array<{ id: string; code: string; name: string; salePrice: number; businessUnitId: string | null }>;
  businessUnits: Array<{ id: string; code: string; name: string; status?: string }>;
  employees: Array<{ id: string; code: string; name: string; commissionEligible: boolean }>;
  warehouses: Array<{ id: string; code: string; name: string }>;
}

export interface SalesOrderRegister {
  totalOrders: number;
  totalMinor: string;
  totalQuotations?: number;
  canCreateOrder: boolean;
  canCreateQuote: boolean;
  warehouses: Array<{ id: string; name: string; branchId: string | null }>;
  orders: Array<Omit<SalesPipelineDoc, 'lines' | 'docType'> & {
    version: number;
    branchId: string | null;
    items: Array<{ id: string; code: string; name: string; qty: string; remaining: string }>;
    accountNumber: string;
    reference: string | null;
    totalMinor: string;
    ordered: string;
    dispatched: string;
    invoiced: string;
    updatedAt?: string;
  }>;
  dispatches: Array<SalesPipelineOverview['dispatches'][number] & {
    canVoid: boolean;
    quantities: Array<{ code: string; name: string; qty: string }>;
    orderId: string;
    orderNumber: string;
    warehouse: string | null;
    invoiceNumber: string | null;
    voidDate: string | null;
  }>;
}

export function fetchSalesOrders(params: SalesListParams, signal?: AbortSignal) {
  return requestJson<SalesOrderRegister>('/api/sales/orders' + salesListQuery(params), { signal });
}

export function createSalesPipelineDocApi(payload: Record<string, unknown>) {
  return requestJson('/api/sales/pipeline', { method: 'POST', body: JSON.stringify(payload) });
}

export function convertQuoteToOrderApi(quoteId: string) {
  return requestJson(`/api/sales/quotes/${quoteId}/convert`, { method: 'POST', body: JSON.stringify({}) });
}

export function dispatchSalesOrderApi({ orderId, idempotencyKey, ...payload }: {
  draft?: DocumentDraftRef;
  lines: Array<{ orderLineId: string; qty: number }>;
  orderId: string; expectedVersion: number; idempotencyKey: string; docDate: string; warehouseId?: string; notes?: string;
}) {
  return requestJson(`/api/sales/orders/${orderId}/dispatch`, {
    method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(payload),
  });
}

export function convertOrderToInvoiceApi(
  { orderId, ...payload }: { orderId: string; dispatchId?: string; expectedVersion: number; invoiceDate: string; dueDate?: string },
  idempotencyKey?: string
) {
  return requestJson(`/api/sales/orders/${orderId}/invoice`, {
    method: 'POST', headers: idempotencyHeaders(idempotencyKey), body: JSON.stringify(payload),
  });
}

export function createSalesCreditApi(payload: Record<string, unknown>) {
  return requestJson('/api/sales/credits', { method: 'POST', body: JSON.stringify(payload) });
}

export function useSalesPipelineMutations(onDone: (msg: string) => void, onErr: (msg: string) => void) {
  const { t } = useTranslation('sales');
  const qc = useQueryClient();
  const handlers = (key: ParseKeys<'sales'>) => ({
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.salesPipeline });
      invalidateLedgerQueries(qc);
      onDone(t(key));
    },
    onError: (e: Error) => onErr(apiErrorMessage(e)),
  });

  return {
    createDoc: useMutation({ mutationFn: createSalesPipelineDocApi, ...handlers('pipeline.toast.docSaved') }),
    convertQuote: useMutation({ mutationFn: convertQuoteToOrderApi, ...handlers('pipeline.toast.quoteConverted') }),
    dispatchOrder: useMutation({ mutationFn: dispatchSalesOrderApi, ...handlers('pipeline.toast.dispatchIssued') }),
    invoiceOrder: useIdempotentMutation({
      idempotencyScope: 'sales:invoice-order', mutationFn: convertOrderToInvoiceApi, ...handlers('pipeline.toast.orderInvoiced'),
    }),
    createCredit: useMutation({ mutationFn: createSalesCreditApi, ...handlers('pipeline.toast.creditPosted') }),
  };
}
