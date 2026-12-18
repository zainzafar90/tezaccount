import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { invalidateLedgerQueries, queryKeys } from './query-keys';
import {
  buildWorkspaceKey,
  invalidateBranchScopedQueries,
  isBranchScopedWorkspaceKey,
  isWorkspacePlaceholderAllowed,
  scopedQueryKey,
  workspaceKeyOf,
} from './workspace-query-key';

describe('workspace query keys', () => {
  it('encodes org scope and branch mode deterministically', () => {
    expect(buildWorkspaceKey('org-1', 'branch-a')).toBe('org-1|branch-a');
    expect(buildWorkspaceKey('org-1', null)).toBe('org-1|');
    expect(buildWorkspaceKey('org-1', 'branch-a', false)).toBe('org-1|org');
    expect(buildWorkspaceKey('org-1:review:2026-12-11', 'branch-a')).toBe('org-1:review:2026-12-11|branch-a');
  });

  it('appends scope token at tail while preserving query prefix for invalidation', () => {
    const key = scopedQueryKey(['sales-register', { page: 1 }], 'org-1|branch-a');

    expect(key[0]).toBe('sales-register');
    expect(key[1]).toEqual({ page: 1 });
    expect(workspaceKeyOf(key)).toBe('org-1|branch-a');
    expect(workspaceKeyOf(['session'])).toBeNull();
  });

  it('distinguishes branch-scoped keys from org-wide keys', () => {
    expect(isBranchScopedWorkspaceKey('org-1|branch-a')).toBe(true);
    expect(isBranchScopedWorkspaceKey('org-1|')).toBe(true);
    expect(isBranchScopedWorkspaceKey('org-1|org')).toBe(false);
    expect(isBranchScopedWorkspaceKey(null)).toBe(false);
  });

  it('allows placeholder data only within the same workspace or on initial undefined previousQuery', () => {
    const branchB = 'org-1|branch-b';

    expect(isWorkspacePlaceholderAllowed(undefined, branchB)).toBe(true);
    expect(isWorkspacePlaceholderAllowed(scopedQueryKey(['dashboard', 'owner'], branchB), branchB)).toBe(true);
    expect(isWorkspacePlaceholderAllowed(scopedQueryKey(['dashboard', 'owner'], 'org-1|branch-a'), branchB)).toBe(false);
    expect(isWorkspacePlaceholderAllowed(scopedQueryKey(['dashboard', 'owner'], 'org-1:review:2026-12-11|branch-b'), branchB)).toBe(false);
  });

  it('marks active branch-scoped observers stale without refetching outgoing branch keys', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: false } } });
    const branchAFetch = vi.fn(async () => ({ branch: 'A' }));
    const orgWideFetch = vi.fn(async () => ({ org: '1' }));
    const keyA = scopedQueryKey(['sales-register', { page: 0 }], 'org-1|branch-a');
    const keyOrg = scopedQueryKey(['khata', 'shell-summary'], 'org-1|org');
    const obsA = new QueryObserver(qc, { queryKey: keyA, queryFn: branchAFetch });
    const obsOrg = new QueryObserver(qc, { queryKey: keyOrg, queryFn: orgWideFetch });
    const unsubA = obsA.subscribe(() => undefined);
    const unsubOrg = obsOrg.subscribe(() => undefined);

    await vi.waitFor(() => expect(branchAFetch).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(orgWideFetch).toHaveBeenCalledTimes(1));
    await invalidateBranchScopedQueries(qc);

    expect(branchAFetch).toHaveBeenCalledTimes(1);
    expect(orgWideFetch).toHaveBeenCalledTimes(1);
    expect(qc.getQueryState(keyA)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(keyOrg)?.isInvalidated).toBe(false);

    unsubA();
    unsubOrg();
    qc.clear();
  });

  it('recovers errored org-wide queries when repairing a stale stored branch', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: false } } });
    const orgFetch = vi.fn()
      .mockRejectedValueOnce(new Error('INVALID_BRANCH'))
      .mockResolvedValueOnce({ ok: true });
    const keyOrg = scopedQueryKey(['smart-settings'], 'org-1|org');
    const obs = new QueryObserver(qc, { queryKey: keyOrg, queryFn: orgFetch });
    const unsub = obs.subscribe(() => undefined);

    await vi.waitFor(() => expect(qc.getQueryState(keyOrg)?.status).toBe('error'));
    await invalidateBranchScopedQueries(qc, true);
    await vi.waitFor(() => expect(qc.getQueryState(keyOrg)?.status).toBe('success'));
    expect(orgFetch).toHaveBeenCalledTimes(2);

    unsub();
    qc.clear();
  });

  it('cancels in-flight speculative hover prefetches when invalidating ledger queries', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: false } } });
    const detailKey = scopedQueryKey(queryKeys.salesInvoiceDetail('inv-1'), 'org-1|branch-a');
    let aborted = false;
    let release: () => void = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });

    const prefetchTask = qc.prefetchQuery({
      queryKey: detailKey,
      queryFn: async ({ signal }) => {
        signal.addEventListener('abort', () => {
          aborted = true;
        });
        await pending;

        return { status: 'approved' };
      },
    });

    await invalidateLedgerQueries(qc);
    release();
    await prefetchTask;

    expect(aborted).toBe(true);
    expect(qc.getQueryData(detailKey)).toBeUndefined();
    qc.clear();
  });
});
