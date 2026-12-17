import type { ClaimStatus } from '@tezaccount/shared';
import { requestJson } from '../../../app/http-client';

export const CLAIM_LIST_FILTERS = ['open', 'settled', 'rejected', 'all'] as const;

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
  updatedAt?: string;
}

export interface ClaimListResponse {
  claims: ClaimListItem[];
  total: number;
  baseCurrency: string;
  baseDigits: number;
  counts: { all: number; open: number; settled: number; rejected: number };
}

export interface ClaimListParams {
  status?: ClaimListFilter;
  statuses?: ClaimListFilter[];
  customerIds?: string[];
  q?: string;
  limit: number;
  offset: number;
}

interface ApiClaimRow {
  id: string;
  claimNumber: string;
  claimDate: string;
  createdAt: string;
  updatedAt?: string;
  customerId: string | null;
  customerName: string | null;
  customerAccountNo?: string | null;
  sourceInvoiceId: string | null;
  sourceInvoiceNumber: string | null;
  productId: string;
  productName: string;
  productCode?: string;
  qty: number;
  resolution: string;
  approvedAmountMinor: string;
  approvedAmountMajor: string;
  claimStatus: ClaimStatus;
  supplierRmaStatus: string;
}

interface ApiClaimsResponse {
  claims: ApiClaimRow[];
  totalClaims: number;
  allClaimsCount: number;
  openClaimsCount: number;
  settledClaimsCount?: number;
  rejectedClaimsCount?: number;
  baseCurrency: string;
  baseDigits: number;
}

export function parseClaimListFilter(raw: string): ClaimListFilter {
  return CLAIM_LIST_FILTERS.find((filter) => filter === raw) ?? 'all';
}

function claimBucket(status: ClaimStatus): 'open' | 'settled' | 'rejected' {
  if (status === 'settled') {
    return 'settled';
  }

  if (status === 'rejected') {
    return 'rejected';
  }

  return 'open';
}

export async function fetchClaimList(params: ClaimListParams, signal?: AbortSignal): Promise<ClaimListResponse> {
  const qs = new URLSearchParams({ limit: String(params.limit), offset: String(params.offset) });

  if (params.statuses && params.statuses.length > 0) {
    qs.set('statuses', params.statuses.join(','));
  } else if (params.status && params.status !== 'all') {
    qs.set('status', params.status);
  }

  if (params.customerIds && params.customerIds.length > 0) {
    qs.set('customerIds', params.customerIds.join(','));
  }

  if (params.q) {
    qs.set('q', params.q.slice(0, 120));
  }

  const raw = await requestJson<ApiClaimsResponse>(`/api/claims?${qs.toString()}`, { signal });

  return {
    claims: raw.claims.map((row) => ({
      id: row.id,
      claimNumber: row.claimNumber,
      claimDate: row.claimDate,
      status: row.claimStatus,
      bucket: claimBucket(row.claimStatus),
      resolution: row.resolution,
      qty: row.qty,
      approvedAmount: Number(row.approvedAmountMajor) || 0,
      approvedAmountMinor: row.approvedAmountMinor,
      customer: row.customerId && row.customerName
        ? { id: row.customerId, name: row.customerName, accountNo: row.customerAccountNo ?? '' }
        : null,
      invoice: row.sourceInvoiceId && row.sourceInvoiceNumber
        ? { id: row.sourceInvoiceId, number: row.sourceInvoiceNumber }
        : null,
      product: { id: row.productId, name: row.productName, code: row.productCode ?? '' },
      supplierRma: { exists: row.supplierRmaStatus !== 'not_required', status: row.supplierRmaStatus },
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
    total: raw.totalClaims,
    baseCurrency: raw.baseCurrency,
    baseDigits: raw.baseDigits,
    counts: {
      all: raw.allClaimsCount,
      open: raw.openClaimsCount,
      settled: raw.settledClaimsCount ?? 0,
      rejected: raw.rejectedClaimsCount ?? 0,
    },
  };
}
