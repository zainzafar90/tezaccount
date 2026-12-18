import type { BranchOption } from './active-branch';
import { requestJson } from './http-client';
import { queryKeys } from './query-keys';
import { useTenantQuery } from './use-tenant-query';

export interface ShellSummary {
  atRiskLots: number;
  branches?: BranchOption[];
}

export function useShellSummary(enabled: boolean) {
  return useTenantQuery({
    queryKey: [...queryKeys.khata, 'shell-summary'],
    queryFn: () => requestJson<ShellSummary>('/api/shell/summary', { branchId: null }),
    branchScoped: false,
    enabled,
    staleTime: 60_000,
  });
}
