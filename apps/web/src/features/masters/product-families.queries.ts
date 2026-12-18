import { useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import type {
  GenerateProductFamilyInput, GroupProductFamilyInput, OptionValuesRecord,
  ProductFamilyActionInput, ProductFamilyOption,
} from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { idempotencyHeaders, useIdempotentMutation } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';

export interface ProductFamilyMemberDto {
  id: string;
  code: string;
  sku: string | null;
  barcode: string | null;
  name: string;
  productType: string;
  categoryId: string | null;
  brandId: string | null;
  defaultBusinessUnitId: string | null;
  baseUomId: string | null;
  salePriceMinor: string;
  salePrice: number;
  purchaseCostMinor: string;
  purchaseCost: number;
  itemDiscountBps: number;
  lowStockThreshold: number;
  trackSerials: boolean;
  stockOnHand: number;
  status: string;
  optionValues: OptionValuesRecord;
}

export interface ProductFamilyDto {
  id: string;
  name: string;
  options: ProductFamilyOption[];
  updatedAt: string;
  memberCount: number;
  activeMemberCount: number;
  baseUomId: string | null;
  categoryIds: string[];
  members: ProductFamilyMemberDto[];
}

export interface ProductFamiliesListResponse {
  families: ProductFamilyDto[];
  canCreate: boolean;
  canManage: boolean;
}

function useFamilyInvalidator() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.masters });
    void queryClient.invalidateQueries({ queryKey: queryKeys.priceLists });
    void queryClient.invalidateQueries({ queryKey: ['pos-customer-prices'] });
    void invalidateLedgerQueries(queryClient);
  };
}

export function useProductFamilies(enabled = true, warehouseId?: string) {
  const qs = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : '';

  return useTenantQuery({
    queryKey: [...queryKeys.masters, 'product-families', warehouseId ?? ''],
    queryFn: ({ signal }) => requestJson<ProductFamiliesListResponse>(`/api/masters/product-families${qs}`, { signal }),
    enabled,
  });
}

export function useGenerateProductFamilyMutation() {
  return useIdempotentMutation({
    idempotencyScope: 'masters:generate-family',
    mutationFn: (payload: GenerateProductFamilyInput, key: string) =>
      requestJson<{ ok: boolean; family: { id: string; name: string }; products: Array<{ id: string }> }>(
        '/api/masters/product-families/generate',
        { method: 'POST', headers: idempotencyHeaders(key), body: JSON.stringify(payload) }
      ),
    onSuccess: useFamilyInvalidator(),
  });
}

export function useGroupProductFamilyMutation() {
  return useIdempotentMutation({
    idempotencyScope: 'masters:group-family',
    mutationFn: (payload: GroupProductFamilyInput, key: string) =>
      requestJson<{ ok: boolean; family: { id: string; name: string }; count: number }>(
        '/api/masters/product-families/group',
        { method: 'POST', headers: idempotencyHeaders(key), body: JSON.stringify(payload) }
      ),
    onSuccess: useFamilyInvalidator(),
  });
}

export function useProductFamilyActionMutation() {
  return useIdempotentMutation({
    idempotencyScope: 'masters:family-action',
    mutationFn: (vars: { familyId: string; input: ProductFamilyActionInput }, key: string) =>
      requestJson<{ ok: boolean; updatedCount?: number; detachedCount?: number }>(
        `/api/masters/product-families/${vars.familyId}/actions`,
        { method: 'POST', headers: idempotencyHeaders(key), body: JSON.stringify(vars.input) }
      ),
    onSuccess: useFamilyInvalidator(),
  });
}
