import { keepPreviousData, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import { useIdempotentMutation } from '../../app/idempotent-mutation';
import { queryKeys } from '../../app/query-keys';
import { refreshMastersSync } from '../masters/masters-sync-store';
import {
  fetchInventoryPage,
  fetchStockAdjustmentDetail,
  fetchWarehousesOverview,
  patchWarehouse,
  postProductUom,
  postStockAdjustment,
  postStockTransfer,
  postUom,
  postWarehouse,
  type LabelsPageDto,
  type PageParams,
  type StockAdjustmentsPageDto,
  type TransfersPageDto,
  type WarehousesPageDto,
} from './warehouses.api';

export function useWarehousesOverview() {
  return useTenantQuery({ queryKey: queryKeys.warehousesOverview, queryFn: ({ signal }) => fetchWarehousesOverview(signal) });
}

function usePagedInventoryQuery<T>(kind: string, path: string, params: PageParams) {
  return useTenantQuery({
    queryKey: [...queryKeys.warehousesOverview, kind, params],
    queryFn: ({ signal }) => fetchInventoryPage<T>(path, params, signal),
    placeholderData: keepPreviousData,
  });
}

export function useStockAdjustments(params: PageParams) {
  return usePagedInventoryQuery<StockAdjustmentsPageDto>('adjustments', 'adjustments', params);
}

export function useStockAdjustmentDetail(id: string | null) {
  return useTenantQuery({
    queryKey: [...queryKeys.warehousesOverview, 'adjustment-detail', id],
    queryFn: ({ signal }) => fetchStockAdjustmentDetail(id ?? '', signal),
    enabled: Boolean(id),
  });
}

export function useWarehousesPage(params: PageParams) {
  return usePagedInventoryQuery<WarehousesPageDto>('locations', 'warehouses', params);
}

export function useTransfersPage(params: PageParams) {
  return usePagedInventoryQuery<TransfersPageDto>('transfers', 'transfers', params);
}

export function useLabelsPage(params: PageParams) {
  return usePagedInventoryQuery<LabelsPageDto>('labels', 'labels', params);
}

export function useWarehouseMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.warehousesOverview });
    void qc.invalidateQueries({ queryKey: queryKeys.shelfWarranty });
    void qc.invalidateQueries({ queryKey: queryKeys.shellSummary });
    void qc.invalidateQueries({ queryKey: queryKeys.masters });
    void qc.invalidateQueries({ queryKey: queryKeys.mastersSearchRoot });
    void qc.invalidateQueries({ queryKey: queryKeys.khata });
    refreshMastersSync(['products']);
  };

  return {
    createWarehouse: useMutation({ mutationFn: postWarehouse, onSuccess: invalidate }),
    updateWarehouse: useMutation({
      mutationFn: (vars: { id: string; payload: Record<string, unknown> }) => patchWarehouse(vars.id, vars.payload),
      onSuccess: invalidate,
    }),
    adjustStock: useIdempotentMutation({ idempotencyScope: 'inventory:adjust-stock', mutationFn: postStockAdjustment, onSuccess: invalidate }),
    transferStock: useMutation({ mutationFn: postStockTransfer, onSuccess: invalidate }),
    createUom: useMutation({ mutationFn: postUom, onSuccess: invalidate }),
    upsertProductUom: useMutation({
      mutationFn: (vars: { productId: string; payload: Record<string, unknown> }) =>
        postProductUom(vars.productId, vars.payload),
      onSuccess: invalidate,
    }),
  };
}
