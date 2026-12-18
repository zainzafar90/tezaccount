import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import type {
  AssignProductBrandInput, SaveProductBrandInput, CreateBusinessUnitInput, CreateCustomerInput, CreateProductInput, CreateSupplierInput, CreateCategoryInput, SplitFlatCategoriesInput,
  UpdateBusinessUnitInput, UpdateCategoryInput, UpdateCustomerInput, UpdateProductInput, UpdateSupplierInput,
} from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { idempotencyHeaders, useIdempotentMutation } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';
import { refreshMastersSync } from './masters-sync-store';
import type { CustomerMasterDto, MastersOverviewDto, ProductMasterDto, SupplierMasterDto } from './masters.types';

export interface MastersOverviewParams {
  limit?: number; offset?: number; q?: string;
  stockFilter?: string; stockFilters?: string[]; status?: 'active' | 'inactive' | 'all';
  categoryId?: string; categoryIds?: string[]; brandId?: string; brandIds?: string[];
  familyId?: string; familyIds?: string[]; businessUnitId?: string; businessUnitIds?: string[];
  minAmount?: string; maxAmount?: string; customerId?: string; supplierId?: string;
  slim?: boolean; entity?: 'customers' | 'suppliers' | 'products';
  sortBy?: string; sortDir?: 'asc' | 'desc';
}

export interface ProductBrand {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  version: number;
  commissionRateBps?: number | null;
  updatedAt?: string;
}

type StatusEntity = 'customers' | 'suppliers' | 'products' | 'business-units';

function overviewQueryString(p: MastersOverviewParams = {}) {
  const qs = new URLSearchParams();
  const csv = (v?: string[]) => (v?.length ? v.join(',') : undefined);
  const pairs: Array<[string, string | number | undefined]> = [
    ['limit', p.limit], ['offset', p.offset || undefined], ['q', p.q?.trim() || undefined],
    ['stockFilter', p.stockFilter !== 'all' ? p.stockFilter || undefined : undefined], ['stockFilters', csv(p.stockFilters)],
    ['status', p.status || undefined], ['brandId', p.brandId || undefined], ['brandIds', csv(p.brandIds)],
    ['familyId', p.familyId || undefined], ['familyIds', csv(p.familyIds)],
    ['categoryId', p.categoryId || undefined], ['categoryIds', csv(p.categoryIds)],
    ['businessUnitId', p.businessUnitId || undefined], ['businessUnitIds', csv(p.businessUnitIds)],
    ['minAmount', p.minAmount], ['maxAmount', p.maxAmount], ['entity', p.entity || undefined],
    ['customerId', p.customerId || undefined], ['supplierId', p.supplierId || undefined], ['slim', p.slim ? '1' : undefined],
    ['sortBy', p.sortBy || undefined], ['sortDir', p.sortBy ? p.sortDir ?? 'asc' : undefined],
  ];

  for (const [key, value] of pairs) {
    if (value !== undefined) {
      qs.set(key, String(value));
    }
  }

  const serialized = qs.toString();

  return serialized ? `?${serialized}` : '';
}

function postMaster<T>(path: string, payload: unknown, idempotencyKey?: string) {
  return requestJson<T>('/api/masters/' + path, { method: 'POST', headers: idempotencyHeaders(idempotencyKey), body: JSON.stringify(payload) });
}

function patchMaster(path: string, payload: unknown) {
  return requestJson<{ ok: boolean }>('/api/masters/' + path, { method: 'PATCH', body: JSON.stringify(payload) });
}

function useMasterInvalidator() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.masters });
    void queryClient.invalidateQueries({ queryKey: queryKeys.priceLists });
    void queryClient.invalidateQueries({ queryKey: ['pos-customer-prices'] });
    refreshMastersSync(['customers', 'suppliers']);
    invalidateLedgerQueries(queryClient);
  };
}

function useCreateMaster<TPayload, TData>(idempotencyScope: string, path: string) {
  return useIdempotentMutation({
    idempotencyScope,
    mutationFn: (payload: TPayload, key: string) => postMaster<TData>(path, payload, key),
    onSuccess: useMasterInvalidator(),
  });
}

function useUpdateMaster<TPayload>(path: string) {
  return useMutation({
    mutationFn: (vars: { id: string; payload: TPayload }) => patchMaster(path + '/' + vars.id, vars.payload),
    onSuccess: useMasterInvalidator(),
  });
}

export function useCategoryOptions() {
  return useTenantQuery({
    queryKey: [...queryKeys.masters, 'categories'],
    queryFn: ({ signal }) => requestJson<Pick<MastersOverviewDto, 'categories'>>('/api/masters/categories', { signal }),
  });
}

export function useMastersOverview(params?: MastersOverviewParams, enabled = true) {
  return useTenantQuery({
    queryKey: params ? [...queryKeys.masters, params] : queryKeys.masters,
    queryFn: ({ signal }) => requestJson<MastersOverviewDto>('/api/masters' + overviewQueryString(params), { signal }),
    enabled,
    gcTime: params?.slim ? 0 : undefined,
    placeholderData: params?.slim ? undefined : (prev) => prev,
  });
}

export const useCreateCustomerMutation = () => useCreateMaster<CreateCustomerInput, { ok: boolean; customer: CustomerMasterDto }>('masters:create-customer', 'customers');

export const useUpdateCustomerMutation = () => useUpdateMaster<UpdateCustomerInput>('customers');

export const useCreateSupplierMutation = () => useCreateMaster<CreateSupplierInput, { ok: boolean; supplier: SupplierMasterDto }>('masters:create-supplier', 'suppliers');

export const useUpdateSupplierMutation = () => useUpdateMaster<UpdateSupplierInput>('suppliers');

export const useCreateProductMutation = () => useCreateMaster<CreateProductInput, { ok: boolean; product: ProductMasterDto }>('masters:create-product', 'products');

export const useUpdateProductMutation = () => useUpdateMaster<UpdateProductInput>('products');

export const useCreateBusinessUnitMutation = () => useCreateMaster<CreateBusinessUnitInput, { ok: boolean }>('masters:create-business-unit', 'business-units');

export const useUpdateBusinessUnitMutation = () => useUpdateMaster<UpdateBusinessUnitInput>('business-units');

export function useCreateCategoryMutation() {
  return useMutation({ mutationFn: (payload: CreateCategoryInput) => postMaster<{ ok: boolean }>('categories', payload), onSuccess: useMasterInvalidator() });
}

export const useUpdateCategoryMutation = () => useUpdateMaster<UpdateCategoryInput>('categories');

export function useSplitFlatCategoriesMutation() {
  return useMutation({
    mutationFn: (payload: SplitFlatCategoriesInput) =>
      postMaster<{ ok: boolean; splitCount: number; createdParents: number }>('categories/split-flat', payload),
    onSuccess: useMasterInvalidator(),
  });
}

export function useToggleMasterStatusMutation() {
  return useMutation({
    mutationFn: (args: { entity: StatusEntity; id: string; status: 'active' | 'inactive' }) =>
      patchMaster(args.entity + '/' + args.id, { status: args.status }),
    onSuccess: useMasterInvalidator(),
  });
}

export function useProductBrands(enabled = true) {
  return useTenantQuery({
    queryKey: [...queryKeys.masters, 'brands'],
    queryFn: ({ signal }) => requestJson<{ brands: ProductBrand[]; canManage: boolean; canAssign: boolean }>('/api/masters/brands', { signal }),
    enabled,
  });
}

export function useBrandMutation() {
  const client = useQueryClient();
  const saving = useRef(false);
  const mutation = useIdempotentMutation({
    idempotencyScope: 'masters:brand',
    mutationFn: ({ input, path }: { input: SaveProductBrandInput | AssignProductBrandInput; path: string }, key: string) =>
      requestJson(path, { method: 'POST', headers: idempotencyHeaders(key), body: JSON.stringify(input) }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.masters }),
  });

  async function save(input: SaveProductBrandInput | AssignProductBrandInput) {
    if (saving.current) {
      return false;
    }

    const path = 'codes' in input ? '/api/masters/brands/assign' : '/api/masters/brands';

    saving.current = true;

    try {
      await mutation.mutateAsync({ input, path });

      return true;
    } finally {
      saving.current = false;
    }
  }

  return { isPending: mutation.isPending, save };
}
