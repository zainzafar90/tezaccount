import type { QueryClient } from '@tanstack/react-query';
import type { SessionResponse } from '../features/auth/auth.api';
import {
  isCacheEntryFresh,
  isPayloadWithinBudget,
  isPersistableQueryKey,
  QUERY_CACHE_VERSION,
  resolveQueryCacheScope,
  stableQueryKeyHash,
  type PersistedQueryEntry,
} from './query-cache-policy';
import { clearCacheStore, deleteCacheKeys, readAllCacheEntries, writeCacheBatch } from './query-cache-store';
import { SESSION_QUERY_KEY } from './workspace-query-key';

const WRITE_DEBOUNCE_MS = 250;
const HYDRATE_BUDGET_MS = 60;

let epoch = 0;
let lastHydratedPartition = '';
const pendingWrites = new Map<string, PersistedQueryEntry>();
let flushTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

export function resetHydrationStateForTest(): void {
  lastHydratedPartition = '';
}

async function flushPendingWrites(runEpoch: number): Promise<void> {
  if (runEpoch !== epoch || pendingWrites.size === 0) {
    return;
  }

  const batch = [...pendingWrites.entries()];

  pendingWrites.clear();

  const existing = await readAllCacheEntries();

  if (runEpoch !== epoch) {
    return;
  }

  await writeCacheBatch(batch, existing);
}

function scheduleFlush(): void {
  if (flushTimer !== null) {
    return;
  }

  const runEpoch = epoch;

  flushTimer = globalThis.setTimeout(() => {
    flushTimer = null;
    void flushPendingWrites(runEpoch);
  }, WRITE_DEBOUNCE_MS);
}

export async function clearPersistedQueryCache(): Promise<void> {
  epoch += 1;
  lastHydratedPartition = '';
  pendingWrites.clear();

  if (flushTimer !== null) {
    globalThis.clearTimeout(flushTimer);
    flushTimer = null;
  }

  await clearCacheStore();
}

async function runHydration(queryClient: QueryClient, session: SessionResponse | null | undefined): Promise<void> {
  const scope = resolveQueryCacheScope(session);

  if (!scope.persistable) {
    await clearPersistedQueryCache();

    return;
  }

  if (lastHydratedPartition === scope.partition) {
    return;
  }

  const runEpoch = epoch;
  const rows = await readAllCacheEntries();

  if (runEpoch !== epoch) {
    return;
  }

  lastHydratedPartition = scope.partition;

  const now = Date.now();
  const staleKeys: string[] = [];

  for (const { storageKey, entry } of rows) {
    if (!isCacheEntryFresh(entry, scope.partition, now) || !isPersistableQueryKey(entry.queryKey, scope.orgScope)) {
      staleKeys.push(storageKey);
      continue;
    }

    const existing = queryClient.getQueryState(entry.queryKey);

    if (!existing || existing.dataUpdatedAt === 0) {
      /* updatedAt 1 triggers immediate background revalidation */
      queryClient.setQueryData(entry.queryKey, entry.data, { updatedAt: 1 });
    }
  }

  if (staleKeys.length > 0 && runEpoch === epoch) {
    void deleteCacheKeys(staleKeys);
  }
}

export async function hydratePersistedQueryCache(
  queryClient: QueryClient,
  session: SessionResponse | null | undefined
): Promise<void> {
  let timer: ReturnType<typeof globalThis.setTimeout> | null = null;
  const timeout = new Promise<void>((resolve) => {
    timer = globalThis.setTimeout(resolve, HYDRATE_BUDGET_MS);
  });

  await Promise.race([
    runHydration(queryClient, session).finally(() => {
      if (timer !== null) {
        globalThis.clearTimeout(timer);
      }
    }),
    timeout,
  ]);
}

export function attachQueryCachePersistence(queryClient: QueryClient): () => void {
  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') {
      return;
    }

    const { query } = event;

    if (query.queryKey[0] === SESSION_QUERY_KEY[0] || query.state.dataUpdatedAt <= 1) {
      return;
    }

    const session = queryClient.getQueryData<SessionResponse | null>(SESSION_QUERY_KEY);
    const scope = resolveQueryCacheScope(session);

    if (!scope.persistable) {
      return;
    }

    if (!isPersistableQueryKey(query.queryKey, scope.orgScope) || !isPayloadWithinBudget(query.state.data)) {
      return;
    }

    const keyHash = stableQueryKeyHash(query.queryKey);
    const storageKey = `${scope.partition}::${keyHash}`;

    pendingWrites.set(storageKey, {
      version: QUERY_CACHE_VERSION,
      partition: scope.partition,
      keyHash,
      queryKey: query.queryKey,
      data: query.state.data,
      savedAt: Date.now(),
    });
    scheduleFlush();
  });
}
