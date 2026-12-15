import { QueryClient, QueryObserver, hashKey } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodeSavedQuery, type QueryCacheRow } from './query-cache-codec';
import { restoreQueryCache, saveQueryCache, type QueryCacheStore } from './query-cache-sync';
import { queryKeys } from './query-keys';

const BUSTER = 'test';
const INVOICES = queryKeys.salesRegister('scope', 'invoices', {});

function memoryStore(initial: QueryCacheRow[] = []) {
  const rows = new Map(initial.map((entry) => [entry.hash, entry]));
  const store: QueryCacheStore = {
    readAll: () => [...rows.values()],
    save: async (entry) => {
      rows.set(entry.hash, entry);
    },
    remove: async (hashes) => {
      hashes.forEach((hash) => rows.delete(hash));
    },
    clear: async () => {
      rows.clear();
    },
  };

  return { rows, store };
}

function newClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
}

const clients: QueryClient[] = [];

afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

function tracked(client: QueryClient) {
  clients.push(client);

  return client;
}

describe('saving queries', () => {
  it('saves successful register data with bigint money', async () => {
    const client = tracked(newClient());
    const { rows, store } = memoryStore();

    saveQueryCache(client, store, BUSTER);
    await client.fetchQuery({ queryKey: INVOICES, queryFn: async () => ({ amount: 125050n }) });

    expect(rows.get(hashKey(INVOICES))?.body).toContain('"$bigint":"125050"');
    expect(rows.get(hashKey(INVOICES))?.buster).toBe(BUSTER);
  });

  it('never saves the session or product catalog', async () => {
    const client = tracked(newClient());
    const { rows, store } = memoryStore();

    saveQueryCache(client, store, BUSTER);
    await client.fetchQuery({ queryKey: queryKeys.session, queryFn: async () => ({ status: 'ready' }) });
    await client.fetchQuery({ queryKey: queryKeys.catalog('org'), queryFn: async () => ({ products: [] }) });

    expect(rows.size).toBe(0);
  });

  it('wipes saved data when the session signs out', async () => {
    const client = tracked(newClient());
    const { rows, store } = memoryStore();

    saveQueryCache(client, store, BUSTER);
    await client.fetchQuery({ queryKey: INVOICES, queryFn: async () => ({ amount: 1n }) });
    client.setQueryData(queryKeys.session, { status: 'signed_out' });
    await vi.waitFor(() => expect(rows.size).toBe(0));
  });

  it('skips requests that finish after the cache was cleared', async () => {
    const client = tracked(newClient());
    const { rows, store } = memoryStore();
    const answer = Promise.withResolvers<{ amount: bigint }>();

    saveQueryCache(client, store, BUSTER);
    const pending = client.fetchQuery({ queryKey: INVOICES, queryFn: () => answer.promise });

    client.clear();
    answer.resolve({ amount: 1n });
    await pending.catch(() => undefined);

    expect(rows.size).toBe(0);
  });
});

describe('restoring queries', () => {
  it('shows saved data at once and refreshes it in the background', async () => {
    const savedAt = Date.now() - 60_000;
    const body = encodeSavedQuery({ queryKey: INVOICES, data: { amount: 5n }, dataUpdatedAt: savedAt });
    const { store } = memoryStore([{ hash: hashKey(INVOICES), buster: BUSTER, body, savedAt }]);
    const client = tracked(newClient());
    const queryFn = vi.fn(async () => ({ amount: 9n }));

    expect(restoreQueryCache(client, store, BUSTER)).toBe(1);

    const observer = new QueryObserver(client, { queryKey: INVOICES, queryFn });

    expect(observer.getCurrentResult()).toMatchObject({ status: 'success', data: { amount: 5n } });

    const stop = observer.subscribe(() => undefined);

    await vi.waitFor(() => expect(client.getQueryData(INVOICES)).toEqual({ amount: 9n }));
    expect(queryFn).toHaveBeenCalledTimes(1);
    stop();
  });

  it('prunes rows from another build', async () => {
    const body = encodeSavedQuery({ queryKey: INVOICES, data: 1, dataUpdatedAt: Date.now() });
    const { rows, store } = memoryStore([{ hash: hashKey(INVOICES), buster: 'old-build', body, savedAt: Date.now() }]);
    const client = tracked(newClient());

    expect(restoreQueryCache(client, store, BUSTER)).toBe(0);
    await vi.waitFor(() => expect(rows.size).toBe(0));
    expect(client.getQueryData(INVOICES)).toBeUndefined();
  });
});
