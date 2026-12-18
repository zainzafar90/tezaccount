import { keepPreviousData } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import { requestJson } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';
import type { PurchasesSupplierDto } from '../purchases/purchases.types';

export interface DirectoryParams {
  q?: string;
  limit?: number;
  offset?: number;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  status?: 'active' | 'inactive' | 'all';
  minBalance?: string;
  maxBalance?: string;
}

export interface DirectoryContact {
  status: string;
  phone: string | null;
  mobile: string | null;
  contactName: string | null;
  email: string | null;
}

export interface SupplierDirectory {
  totalSuppliers: number;
  totalPayables: number;
  showBalance: boolean;
  suppliers: Array<PurchasesSupplierDto & DirectoryContact>;
}

export function partyDirectoryQuery(params?: DirectoryParams) {
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== '') {
      query.set(key, String(value));
    }
  }

  const serialized = query.toString();

  return serialized ? '?' + serialized : '';
}

export function useSupplierDirectory(params: DirectoryParams) {
  return useTenantQuery({
    queryKey: [...queryKeys.purchases, 'suppliers', params],
    queryFn: ({ signal }) => requestJson<SupplierDirectory>('/api/purchases/suppliers' + partyDirectoryQuery(params), { signal }),
    placeholderData: keepPreviousData,
  });
}
