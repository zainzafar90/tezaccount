import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import { queryKeys } from '../../app/query-keys';
import { fetchIrisAnnexH1, fetchIrisAnnexJ, fetchTaxOverview, patchTaxRate, postTaxRate, postWhtRemittance } from './tax.api';

export function useTaxOverview() {
  return useTenantQuery({ queryKey: queryKeys.taxOverview, queryFn: ({ signal }) => fetchTaxOverview(signal) });
}

export function useIrisAnnexH1(month: string) {
  return useTenantQuery({ queryKey: [...queryKeys.taxOverview, 'h1', month], queryFn: ({ signal }) => fetchIrisAnnexH1(month, signal), enabled: Boolean(month) });
}

export function useIrisAnnexJ(month: string) {
  return useTenantQuery({ queryKey: [...queryKeys.taxOverview, 'j', month], queryFn: ({ signal }) => fetchIrisAnnexJ(month, signal), enabled: Boolean(month) });
}

export function useTaxMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    for (const queryKey of [queryKeys.taxOverview, ['accounting'], queryKeys.banking]) {
      void qc.invalidateQueries({ queryKey });
    }
  };

  return {
    createRate: useMutation({ mutationFn: postTaxRate, onSuccess: invalidate }),
    updateRate: useMutation({
      mutationFn: (vars: { id: string; payload: Record<string, unknown> }) => patchTaxRate(vars.id, vars.payload),
      onSuccess: invalidate,
    }),
    remitWht: useMutation({ mutationFn: postWhtRemittance, onSuccess: invalidate }),
  };
}
