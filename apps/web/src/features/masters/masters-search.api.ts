import { useSyncExternalStore } from 'react';
import { useTenantQuery } from '../../app/use-tenant-query';
import { getActiveBranchId, subscribeActiveBranch } from '../../app/active-branch';
import { requestJson } from '../../app/http-client';

export interface SearchProductHit {
  id: string;
  code: string;
  sku: string | null;
  barcode?: string | null;
  name: string;
  productType: string;
  categoryId?: string | null;
  familyId?: string | null;
  familyName?: string | null;
  optionValues?: Record<string, string> | null;
  defaultBusinessUnitId: string | null;
  salePrice: number;
  salePriceMinor?: string;
  itemDiscountBps?: number;
  purchaseCost: number;
  lowStockThreshold: number;
  stockOnHand: number;
  lots: Array<{ id: string; lotCode: string; serialNumber?: string | null; qtyRemaining: number; supplierWarrantyUntil: string | null }>;
  status: string;
}

export interface SearchPartyHit {
  id: string;
  accountNumber: string;
  businessName: string;
  phone: string;
  termDays: number;
  creditLimit?: number;
  creditLimitMinor?: string;
  defaultDiscountPct?: number;
  priceListId?: string | null;
  priceListName?: string | null;
  status: string;
}

export interface MastersSearchResponse<T> {
  type: 'products' | 'customers' | 'suppliers';
  query: string;
  total: number;
  limit: number;
  offset: number;
  items: T[];
}

export interface MastersSearchExtraOpts {
  inStock?: boolean;
  posSellable?: boolean;
  inStockFirst?: boolean;
  ids?: string[];
  categoryIds?: string[];
}

export function fetchMastersSearch<T>(
  type: 'products' | 'customers' | 'suppliers',
  q: string,
  limit = 40,
  offset = 0,
  opts?: MastersSearchExtraOpts,
  signal?: AbortSignal
): Promise<MastersSearchResponse<T>> {
  const qs = new URLSearchParams({ type, q, limit: String(limit), offset: String(offset) });
  const extras: Array<[string, string | undefined]> = [
    ['inStock', opts?.inStock ? '1' : undefined], ['posSellable', opts?.posSellable ? '1' : undefined],
    ['inStockFirst', opts?.inStockFirst ? '1' : undefined],
    ['ids', opts?.ids?.length ? opts.ids.join(',') : undefined],
    ['categoryId', opts?.categoryIds?.length ? opts.categoryIds.join(',') : undefined],
  ];

  for (const [key, value] of extras) {
    if (value !== undefined) {
      qs.set(key, value);
    }
  }

  return requestJson<MastersSearchResponse<T>>(`/api/masters/search?${qs.toString()}`, { signal });
}

export function useMastersSearch<T = SearchProductHit>(
  type: 'products' | 'customers' | 'suppliers',
  q: string,
  enabled = true,
  limit = 40,
  opts?: MastersSearchExtraOpts,
  offset = 0
) {
  const idsKey = opts?.ids?.join(',') ?? '';
  const branchKey = useSyncExternalStore(subscribeActiveBranch, getActiveBranchId, getActiveBranchId) ?? '';

  return useTenantQuery({
    queryKey: ['masters-search', type, branchKey, q.trim(), limit, offset, opts?.inStock ? 1 : 0, opts?.posSellable ? 1 : 0, opts?.inStockFirst ? 1 : 0, idsKey, opts?.categoryIds?.join(',') ?? ''],
    queryFn: ({ signal }) => fetchMastersSearch<T>(type, q.trim(), limit, offset, opts, signal),
    enabled,
    staleTime: 20_000,
    placeholderData: (prev) => prev,
  });
}
