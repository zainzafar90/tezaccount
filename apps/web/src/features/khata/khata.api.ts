import type { CreatePdcInput, DocumentDraftRef } from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import type {
  ClaimResolutionKind, ClaimSurplusMode, CustomerKhataView, KhataOverviewResponse, PartyTimelineResponse, TrancheMode,
} from './khata.types';

export interface KhataOverviewParams {
  limit?: number;
  offset?: number;
  q?: string;
  slim?: boolean;
  customerId?: string;
  showZero?: boolean;
}

export interface PartyTimelineParams {
  fromDate?: string;
  toDate?: string;
  limit?: number;
}

export interface CreateCombinedInvoicePayload {
  customerId: string;
  expectedTotalMinor?: string;
  priceListId?: string | null;
  branchId?: string;
  invoiceDate: string;
  notes?: string;
  overrideCreditLimit?: boolean;
  idempotencyKey?: string;
  lines: Array<{
    productId: string;
    lotId?: string;
    qty: number;
    unitPriceMajor?: string | number;
    taxRatePct: number;
  }>;
}

export interface RecordTranchePayload {
  draft?: DocumentDraftRef;
  customerId: string;
  invoiceId?: string;
  invoiceAllocations?: Array<{ invoiceId: string; amountMajor: string | number }>;
  paymentDate: string;
  amountMajor: string | number;
  whtMajor?: string | number;
  paymentMode: string;
  bankAccountCode?: string;
  allocationMode: TrancheMode;
  businessUnitId?: string;
  manualSplits?: Array<{ businessUnitId: string; amountMajor: string | number }>;
  reference?: string;
  notes?: string;
  holdAsAdvance?: boolean;
  idempotencyKey?: string;
}

export interface LogClaimPayload {
  customerId: string;
  invoiceId: string;
  invoiceLineId: string;
  claimDate: string;
  qty: number;
  resolution: ClaimResolutionKind;
  approvedAmountMajor?: string | number;
  approvedAmountMinor?: string;
  surplusMode: ClaimSurplusMode;
  managerOverrideExpired: boolean;
  reason: string;
  notes?: string;
  idempotencyKey?: string;
}

function withQuery(path: string, entries: Array<[string, string | false | undefined]>): string {
  const qs = new URLSearchParams();

  for (const [key, value] of entries) {
    if (value) {
      qs.set(key, value);
    }
  }

  const search = qs.toString();

  return search ? `${path}?${search}` : path;
}

function postWithKey<T>(path: string, payload: { idempotencyKey?: string }): Promise<T> {
  const { idempotencyKey, ...body } = payload;

  return requestJson(path, {
    method: 'POST',
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    body: JSON.stringify(body),
  });
}

export function fetchKhataOverview(params?: KhataOverviewParams, signal?: AbortSignal): Promise<KhataOverviewResponse> {
  const query = withQuery('/api/khata/overview', [
    ['limit', params?.limit !== undefined && String(params.limit)],
    ['offset', (params?.offset ?? 0) > 0 && String(params?.offset)],
    ['q', params?.q?.trim()],
    ['slim', params?.slim && '1'],
    ['customerId', params?.customerId],
    ['showZero', params?.showZero && '1'],
  ]);

  return requestJson<KhataOverviewResponse>(query, { signal });
}

export function fetchKhataCustomerDetail(customerId: string, signal?: AbortSignal): Promise<{ customer: CustomerKhataView }> {
  return requestJson<{ customer: CustomerKhataView }>(`/api/khata/customers/${encodeURIComponent(customerId)}`, { signal });
}

export function fetchPartyTimeline(
  customerId: string,
  params?: PartyTimelineParams,
  signal?: AbortSignal
): Promise<PartyTimelineResponse> {
  const query = withQuery(`/api/khata/customers/${encodeURIComponent(customerId)}/timeline`, [
    ['fromDate', params?.fromDate],
    ['toDate', params?.toDate],
    ['limit', params?.limit ? String(params.limit) : undefined],
  ]);

  return requestJson<PartyTimelineResponse>(query, { signal });
}

export function postCombinedInvoice(
  payload: CreateCombinedInvoicePayload
): Promise<{ ok: boolean; invoiceNumber: string; invoiceId: string }> {
  return postWithKey('/api/sales/invoices', payload);
}

export function postTranchePayment(
  payload: RecordTranchePayload
): Promise<{ ok: boolean; voucherNo: string; receiptId: string }> {
  return postWithKey('/api/sales/tranches', payload);
}

export function postReceivePdc(
  payload: CreatePdcInput & { draft?: DocumentDraftRef },
  idempotencyKey: string
): Promise<{ ok: boolean; pdc: { chequeNumber: string } }> {
  return postWithKey('/api/banking/pdcs', { ...payload, idempotencyKey });
}

export function postAllocateReceiptAdvance(
  receiptId: string,
  payload: {
    allocationDate: string;
    allocationMode: 'pro_rata' | 'priority_waterfall';
    invoiceAllocations?: Array<{ invoiceId: string; amountMajor: string | number }>;
    idempotencyKey?: string;
  }
): Promise<{ ok: boolean; allocation: { appliedAmount: number; remainingAdvance: number } }> {
  return postWithKey(`/api/sales/receipts/${encodeURIComponent(receiptId)}/allocate`, payload);
}

export function postOffsetSalesCredit(
  creditId: string,
  payload: { offsetDate: string; targetInvoiceId: string; amountMajor?: string | number; idempotencyKey?: string }
): Promise<{ ok: boolean; offset: { appliedAmount: number; invoiceBalanceDue: number; remainingCredit: number } }> {
  return postWithKey(`/api/sales/credits/${encodeURIComponent(creditId)}/offset`, payload);
}

export function postWarrantyClaim(
  payload: LogClaimPayload
): Promise<{ ok: boolean; claimNumber: string; eligibilityStatus: string }> {
  return postWithKey('/api/claims', payload);
}
