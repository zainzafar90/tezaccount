import { hydrate, type QueryClient } from '@tanstack/react-query';
import { logFailure } from './api-error';
import { encodeSavedQuery, isSignedOutSession, pickRestorable, shouldSaveQuery, type QueryCacheRow } from './query-cache-codec';

export interface QueryCacheStore {
  readAll: () => QueryCacheRow[];
  save: (row: QueryCacheRow) => Promise<void>;
  remove: (hashes: readonly string[]) => Promise<void>;
  clear: () => Promise<void>;
}

function report(action: string) {
  return (error: unknown) => logFailure(action, error);
}

export function restoreQueryCache(client: QueryClient, store: QueryCacheStore, buster: string, now = Date.now()) {
  const { queries, stale } = pickRestorable(store.readAll(), buster, now);

  hydrate(client, { mutations: [], queries });

  if (stale.length > 0) {
    void store.remove(stale).catch(report('query-cache-prune'));
  }

  return queries.length;
}

export function saveQueryCache(client: QueryClient, store: QueryCacheStore, buster: string): () => void {
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') {
      return;
    }

    const { query } = event;
    const { data, dataUpdatedAt } = query.state;

    if (isSignedOutSession(query.queryKey, data)) {
      void store.clear().catch(report('query-cache-clear'));

      return;
    }

    if (data === undefined || !shouldSaveQuery(query.queryKey)) {
      return;
    }

    const body = encodeSavedQuery({ queryKey: query.queryKey, data, dataUpdatedAt, ...(query.queryType ? { queryType: query.queryType } : {}) });

    void store.save({ hash: query.queryHash, buster, body, savedAt: dataUpdatedAt }).catch(report('query-cache-save'));
  });
}
