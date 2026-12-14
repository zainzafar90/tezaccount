import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clearIdempotencyScope, useIdempotentMutation } from '../../app/idempotent-mutation';
import { queryKeys } from '../../app/query-keys';
import { fixedAssetsApi } from './fixed-assets.api';

export const DEPRECIATION_SCOPE = 'fixed-assets:depreciation';

export function useFixedAssetsOverview() {
  return useQuery({
    queryKey: queryKeys.fixedAssetsOverview,
    queryFn: ({ signal }) => fixedAssetsApi.getOverview(signal),
  });
}

export function useFixedAssetsMutations() {
  const qc = useQueryClient();
  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.fixedAssetsOverview }),
      qc.invalidateQueries({ queryKey: queryKeys.accountingRoot }),
    ]);
  };
  const onRegistered = async () => {
    clearIdempotencyScope(DEPRECIATION_SCOPE);
    await invalidate();
  };

  return {
    register: useIdempotentMutation({ idempotencyScope: 'fixed-assets:register', mutationFn: fixedAssetsApi.register, onSuccess: onRegistered }),
    runDepreciation: useIdempotentMutation({
      idempotencyScope: DEPRECIATION_SCOPE,
      mutationFn: fixedAssetsApi.runDepreciation,
      onSuccess: invalidate,
    }),
    dispose: useIdempotentMutation({
      idempotencyScope: 'fixed-assets:dispose',
      mutationFn: (p: { id: string; body: Record<string, unknown> }, key: string) => fixedAssetsApi.dispose(p.id, p.body, key),
      onSuccess: invalidate,
    }),
  };
}
