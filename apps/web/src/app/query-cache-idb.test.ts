import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionResponse } from '../features/auth/auth.api';
import {
  attachQueryCachePersistence,
  clearPersistedQueryCache,
  hydratePersistedQueryCache,
  resetHydrationStateForTest,
} from './query-cache-idb';
import { resetCacheDbHandleForTest } from './query-cache-store';
import { buildWorkspaceKey, scopedQueryKey, SESSION_QUERY_KEY } from './workspace-query-key';

function makeSession(overrides: Partial<SessionResponse> = {}): SessionResponse {
  return {
    authenticated: true,
    hasOrganization: true,
    devMode: false,
    user: { id: 'u-1', name: 'Owner', email: 'o@test.pk' },
    organization: {
      id: 'org-1',
      name: 'Alpha Shop',
      slug: 'alpha',
      baseCurrency: 'PKR',
      fiscalMode: 'off',
      businessUnitLabel: 'Branch',
    },
    actorRole: 'owner',
    isOrgAdmin: true,
    canViewCost: true,
    canOverrideWarranty: true,
    ...overrides,
  };
}

function installMemoryIdb(store = new Map<string, unknown>()) {
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    createObjectStore: vi.fn(),
    close: vi.fn(),
    transaction: () => {
      const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void } = {};
      const complete = () => queueMicrotask(() => tx.oncomplete?.());

      return {
        objectStore: () => ({
          getAllKeys: () => {
            complete();

            return { result: [...store.keys()] };
          },
          getAll: () => ({ result: [...store.values()] }),
          put: (val: unknown, key: string) => {
            store.set(key, val);
            complete();
          },
          delete: (key: string) => {
            store.delete(key);
            complete();
          },
          clear: () => {
            store.clear();
            complete();
          },
        }),
        get oncomplete() {
          return tx.oncomplete;
        },
        set oncomplete(fn: (() => void) | undefined) {
          tx.oncomplete = fn;
        },
      };
    },
  };

  vi.stubGlobal('indexedDB', {
    open: () => {
      const req: Record<string, unknown> = { result: fakeDb };

      queueMicrotask(() => (req.onsuccess as (() => void) | undefined)?.());

      return req;
    },
  });

  return store;
}

describe('query-cache-idb', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetCacheDbHandleForTest();
  });

  afterEach(async () => {
    await clearPersistedQueryCache();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('persists scoped queries, hydrates them stale for revalidation, and never overwrites fresher data', async () => {
    const store = installMemoryIdb();
    const session = makeSession();
    const qc1 = new QueryClient();
    const unsub = attachQueryCachePersistence(qc1);
    const ws = buildWorkspaceKey('org-1', null, false);
    const key = scopedQueryKey(['reports-catalog'], ws);

    qc1.setQueryData(SESSION_QUERY_KEY, session);
    qc1.setQueryData(key, { engines: [{ id: 'trial-balance' }] });
    await vi.advanceTimersByTimeAsync(300);
    unsub();

    expect(store.size).toBe(1);

    const qc2 = new QueryClient();

    await hydratePersistedQueryCache(qc2, session);
    expect(qc2.getQueryData(key)).toEqual({ engines: [{ id: 'trial-balance' }] });
    expect(qc2.getQueryState(key)?.dataUpdatedAt).toBe(1);

    const qc3 = new QueryClient();

    resetHydrationStateForTest();
    qc3.setQueryData(key, { engines: [{ id: 'fresh-report' }] });
    await hydratePersistedQueryCache(qc3, session);
    expect(qc3.getQueryData(key)).toEqual({ engines: [{ id: 'fresh-report' }] });
    expect(qc3.getQueryState(key)?.dataUpdatedAt).toBeGreaterThan(1);
  });

  it('wipes persisted entries on logout and rejects cross-user hydration', async () => {
    const store = installMemoryIdb();
    const sessionA = makeSession();
    const sessionB = makeSession({ user: { id: 'u-2', name: 'Cashier', email: 'c@test.pk' } });
    const qc1 = new QueryClient();
    const unsub = attachQueryCachePersistence(qc1);
    const key = scopedQueryKey(['reports-catalog'], buildWorkspaceKey('org-1', null, false));

    qc1.setQueryData(SESSION_QUERY_KEY, sessionA);
    qc1.setQueryData(key, { engines: [] });
    await vi.advanceTimersByTimeAsync(300);
    unsub();
    expect(store.size).toBe(1);

    const qcB = new QueryClient();

    await hydratePersistedQueryCache(qcB, sessionB);
    expect(qcB.getQueryData(key)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(50);
    expect(store.size).toBe(0);

    await clearPersistedQueryCache();
    expect(store.size).toBe(0);
  });
});
