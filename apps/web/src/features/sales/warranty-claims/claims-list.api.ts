import type { ClaimStatus } from '@tezaccount/shared';
import { requestJson } from '../../../app/http-client';

export const CLAIM_LIST_FILTERS = ['open', 'settled', 'all'] as const;

export type ClaimListFilter = (typeof CLAIM_LIST_FILTERS)[number];

export interface ClaimListItem {
  id: string;
  claimNumber: string;
  claimDate: string;
  status: ClaimStatus;
  bucket: 'open' | 'settled' | 'rejected';
  resolution: string;
  qty: number;
  approvedAmount: number;
  approvedAmountMinor: string;
  customer: { id: string; name: string; accountNo: string } | null;
  invoice: { id: string; number: string } | null;
  product: { id: string; name: string; code: string };
  supplierRma: { exists: boolean; status: string };
  createdAt: string;
}

export interface ClaimListResponse {
  claims: ClaimListItem[];
  total: number;
  counts: { all: number; open: number; settled: number; rejected: number };
}

export interface ClaimListParams {
  status: ClaimListFilter;
  q?: string;
  limit: number;
  offset: number;
}

export function parseClaimListFilter(raw: string): ClaimListFilter {
  return CLAIM_LIST_FILTERS.find((filter) => filter === raw) ?? 'all';
}

export function fetchClaimList(params: ClaimListParams, signal?: AbortSignal): Promise<ClaimListResponse> {
  const qs = new URLSearchParams({ status: params.status, limit: String(params.limit), offset: String(params.offset) });

  if (params.q) {
    qs.set('q', params.q.slice(0, 120));
  }

  return requestJson<ClaimListResponse>(`/api/claims?${qs.toString()}`, { signal });
}
