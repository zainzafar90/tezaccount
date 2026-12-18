import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import { useIdempotentMutation } from '../../app/idempotent-mutation';
import { queryKeys } from '../../app/query-keys';
import { manufacturingApi } from './manufacturing.api';

export function useManufacturingOverview() {
  return useTenantQuery({
    queryKey: queryKeys.manufacturingOverview,
    queryFn: ({ signal }) => manufacturingApi.getOverview(signal),
  });
}

export function useManufacturingMutations() {
  const qc = useQueryClient();
  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.manufacturingOverview }),
      qc.invalidateQueries({ queryKey: queryKeys.accountingRoot }),
      qc.invalidateQueries({ queryKey: queryKeys.shelfWarranty }),
    ]);
  };

  return {
    createBom: useIdempotentMutation({ idempotencyScope: 'manufacturing:create-bom', mutationFn: manufacturingApi.createBom, onSuccess: invalidate }),
    runAssembly: useMutation({ mutationFn: manufacturingApi.runAssembly, onSuccess: invalidate }),
    postLandedCost: useMutation({ mutationFn: manufacturingApi.postLandedCost, onSuccess: invalidate }),
    openLc: useIdempotentMutation({ idempotencyScope: 'manufacturing:open-lc', mutationFn: manufacturingApi.openLc, onSuccess: invalidate }),
    settleLc: useIdempotentMutation({
      idempotencyScope: 'manufacturing:settle-lc',
      mutationFn: (p: { id: string; body: Record<string, unknown> }, key: string) => manufacturingApi.settleLc(p.id, p.body, key),
      onSuccess: invalidate,
    }),
  };
}
