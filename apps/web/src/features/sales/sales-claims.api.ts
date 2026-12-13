import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { requestJson } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';

export type ClaimStatusFilter = 'all' | 'open' | 'settled' | 'rejected';

export function parseClaimStatusFilter(raw: string): ClaimStatusFilter {
  return raw === 'open' || raw === 'settled' || raw === 'rejected' ? raw : 'all';
}

export function resolveClaimsEmptyKey(params: {
  isPending: boolean;
  hasData: boolean;
  isStaleQuery: boolean;
  rowCount: number;
  isFiltered: boolean;
}): 'returnsPage.claims.loading' | 'returnsPage.claims.noMatches' | 'returnsPage.claims.empty' | null {
  if ((params.isPending && !params.hasData) || params.isStaleQuery) {
    return 'returnsPage.claims.loading';
  }

  if (params.rowCount === 0) {
    return params.isFiltered ? 'returnsPage.claims.noMatches' : 'returnsPage.claims.empty';
  }

  return null;
}

export const CLAIM_RESOLUTION_KEYS: Record<string, 'quickReturn.resolutions.invoice_credit' | 'quickReturn.resolutions.direct_swap' | 'quickReturn.resolutions.partial_allowance'> = {
  invoice_credit: 'quickReturn.resolutions.invoice_credit',
  direct_swap: 'quickReturn.resolutions.direct_swap',
  partial_allowance: 'quickReturn.resolutions.partial_allowance',
};

export const CLAIM_RMA_STATUS_BADGE: Record<string, string> = {
  open_with_supplier: 'pending',
  supplier_replacement: 'settled',
  supplier_credit: 'settled',
  written_off: 'voided',
  not_required: 'settled',
  needs_review: 'pending',
  unrecoverable: 'voided',
  customer_logged: 'open',
};

export interface ClaimRegisterRow {
  id: string;
  claimNumber: string;
  claimDate: string;
  createdAt: string;
  customerId: string | null;
  customerName: string | null;
  sourceInvoiceId: string | null;
  sourceInvoiceNumber: string | null;
  productId: string;
  productName: string;
  businessUnitName: string;
  qty: number;
  serialNumber: string | null;
  resolution: string;
  approvedAmountMinor: string;
  approvedAmountMajor: string;
  eligibilityStatus: string;
  claimStatus: string;
  supplierId: string | null;
  supplierName: string | null;
  supplierRmaStatus: string;
  reason: string;
  notes: string | null;
}

export interface ClaimsListResponse {
  claims: ClaimRegisterRow[];
  totalClaims: number;
  allClaimsCount: number;
  openClaimsCount: number;
  filteredApprovedTotalMinor: string;
  filteredApprovedTotalMajor: string;
  baseCurrency?: string;
  baseDigits?: number;
}

export interface ClaimsListParams {
  limit?: number;
  offset?: number;
  q?: string;
  claimNumber?: string;
  status?: ClaimStatusFilter;
  customerId?: string;
}

export function fetchWarrantyClaims(params: ClaimsListParams = {}, signal?: AbortSignal) {
  const qs = new URLSearchParams();

  if (params.limit !== undefined) {
    qs.set('limit', String(params.limit));
  }

  if (params.offset !== undefined && params.offset > 0) {
    qs.set('offset', String(params.offset));
  }

  if (params.q?.trim()) {
    qs.set('q', params.q.trim().slice(0, 120));
  }

  if (params.claimNumber?.trim()) {
    qs.set('claimNumber', params.claimNumber.trim().slice(0, 80));
  }

  if (params.status && params.status !== 'all') {
    qs.set('status', params.status);
  }

  if (params.customerId) {
    qs.set('customerId', params.customerId);
  }

  const query = qs.toString();

  return requestJson<ClaimsListResponse>(query ? `/api/claims?${query}` : '/api/claims', { signal });
}

export function useWarrantyClaims(params: ClaimsListParams = {}, enabled = true) {
  return useQuery({
    queryKey: [
      ...queryKeys.claims,
      params.limit ?? 50,
      params.offset ?? 0,
      params.q ?? '',
      params.claimNumber ?? '',
      params.status ?? 'all',
      params.customerId ?? '',
    ],
    queryFn: ({ signal }) => fetchWarrantyClaims(params, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}
