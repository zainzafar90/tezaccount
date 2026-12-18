import type { QueryClient, QueryKey } from '@tanstack/react-query';

export const SESSION_QUERY_KEY = ['session'] as const;

export interface WorkspaceKeyToken {
  readonly __ws: string;
}

export function buildWorkspaceKey(orgScope: string, branchId: string | null, branchScoped = true): string {
  return `${orgScope}|${branchScoped ? (branchId ?? '') : 'org'}`;
}

export function scopedQueryKey<T extends QueryKey>(queryKey: T, workspaceKey: string): readonly [...T, WorkspaceKeyToken] {
  return [...queryKey, { __ws: workspaceKey }] as const;
}

export function workspaceKeyOf(queryKey: QueryKey | undefined): string | null {
  if (!queryKey || queryKey.length === 0) {
    return null;
  }

  const last = queryKey[queryKey.length - 1];

  if (last && typeof last === 'object' && '__ws' in last) {
    const token = (last as { __ws?: unknown }).__ws;

    return typeof token === 'string' ? token : null;
  }

  return null;
}

export function isBranchScopedWorkspaceKey(workspaceKey: string | null): boolean {
  return Boolean(workspaceKey && !workspaceKey.endsWith('|org'));
}

export function isWorkspacePlaceholderAllowed(previousQueryKey: QueryKey | undefined, workspaceKey: string): boolean {
  return !previousQueryKey || workspaceKeyOf(previousQueryKey) === workspaceKey;
}

export function invalidateBranchScopedQueries(qc: QueryClient, recoverErroredOrgQueries = false): Promise<void> {
  const branchTask = qc.invalidateQueries({
    predicate: (q) => isBranchScopedWorkspaceKey(workspaceKeyOf(q.queryKey)),
    refetchType: 'none',
  });

  if (!recoverErroredOrgQueries) {
    return branchTask;
  }

  return Promise.all([
    branchTask,
    qc.invalidateQueries({
      predicate: (q) => q.state.status === 'error' && workspaceKeyOf(q.queryKey) !== null,
    }),
  ]).then(() => undefined);
}
