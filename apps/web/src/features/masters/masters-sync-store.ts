import { requestJson } from '../../app/http-client';
import type { SearchPartyHit, SearchProductHit } from './masters-search.api';
import { clearAllSyncSnapshots, readSyncSnapshot, writeSyncSnapshot } from './masters-sync-db';
import { mergeSyncDelta } from './masters-sync-filter';

export type SyncEntityType = 'customers' | 'suppliers' | 'products';
type SyncRecord = SearchPartyHit | SearchProductHit;

interface SyncPageRes<T> { serverTime: string; full: boolean; hasMore: boolean; nextCursorId: string | null; items: T[]; }
export interface SyncStoreState<T> { items: T[]; cursor: string | null; ready: boolean; syncing: boolean; capped: boolean; lastSyncedAt: number; }

const PASSIVE_TTL_MS = 15_000;
const PAGE_LIMIT = 500;
const MAX_PAGES = 20;
const EMPTY_STATE: SyncStoreState<never> = { items: [], cursor: null, ready: false, syncing: false, capped: false, lastSyncedAt: 0 };

const entries = new Map<string, SyncStoreState<SyncRecord>>();
const entryTypes = new Map<string, SyncEntityType>();
const listeners = new Map<string, Set<() => void>>();
const inFlight = new Map<string, Promise<void>>();
const hydrated = new Set<string>();
const pendingForce = new Set<string>();
let epoch = 0;

function emit(key: string) {
  for (const fn of listeners.get(key) ?? []) {
    fn();
  }
}

function setState(key: string, next: SyncStoreState<SyncRecord>) {
  entries.set(key, next);
  emit(key);
}

export function getMastersSyncSnapshot<T extends SyncRecord>(key: string): SyncStoreState<T> {
  return (entries.get(key) as SyncStoreState<T> | undefined) ?? (EMPTY_STATE as SyncStoreState<T>);
}

export function subscribeMastersSync(key: string, listener: () => void): () => void {
  const subs = listeners.get(key) ?? new Set<() => void>();

  subs.add(listener);
  listeners.set(key, subs);

  return () => {
    subs.delete(listener);

    if (subs.size === 0) {
      listeners.delete(key);
    }
  };
}

async function pullDeltaPages(type: SyncEntityType, since: string | null, runEpoch: number) {
  const collected: SyncRecord[] = [];
  let cursorId: string | null = null;
  let serverTime = since ?? new Date().toISOString();
  let full = !since;
  let capped = false;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const qs = new URLSearchParams({ type, limit: String(PAGE_LIMIT) });

    if (since) {
      qs.set('updatedAfter', since);
    }

    if (cursorId) {
      qs.set('cursorId', cursorId);
    }

    const res = await requestJson<SyncPageRes<SyncRecord>>(`/api/masters/sync?${qs.toString()}`);

    if (runEpoch !== epoch) {
      return null;
    }

    if (page === 0) {
      serverTime = res.serverTime;
      full = res.full;
    }

    collected.push(...res.items);

    if (!res.hasMore || !res.nextCursorId) {
      break;
    }

    cursorId = res.nextCursorId;
    capped = page === MAX_PAGES - 1;
  }

  return { collected, serverTime, full, capped };
}

export function ensureMastersSynced(key: string, type: SyncEntityType, force = false): Promise<void> {
  entryTypes.set(key, type);

  const running = inFlight.get(key);

  if (running) {
    if (force) {
      pendingForce.add(key);
    }

    return running;
  }

  const current = entries.get(key);

  if (!force && current?.ready && Date.now() - current.lastSyncedAt < PASSIVE_TTL_MS) {
    return Promise.resolve();
  }

  const runEpoch = epoch;
  const task = (async () => {
    let base = entries.get(key) ?? { ...EMPTY_STATE, items: [] };

    if (!hydrated.has(key)) {
      hydrated.add(key);

      const stored = await readSyncSnapshot<SyncRecord>(key);

      if (runEpoch !== epoch) {
        return;
      }

      if (stored?.cursor) {
        base = { items: stored.items, cursor: stored.cursor, ready: true, syncing: true, capped: false, lastSyncedAt: 0 };
        setState(key, base);
      }
    }

    setState(key, { ...base, syncing: true });

    try {
      const pulled = await pullDeltaPages(type, base.cursor, runEpoch);

      if (!pulled) {
        return;
      }

      const merged = pulled.capped ? base.items : mergeSyncDelta(base.items, pulled.collected, pulled.full);
      const next: SyncStoreState<SyncRecord> = {
        items: merged, cursor: pulled.capped ? null : pulled.serverTime,
        ready: !pulled.capped, syncing: false, capped: pulled.capped, lastSyncedAt: Date.now(),
      };

      setState(key, next);

      if (!pulled.capped) {
        await writeSyncSnapshot(key, { cursor: pulled.serverTime, items: merged, savedAt: next.lastSyncedAt });
      }
    } catch {
      if (runEpoch === epoch) {
        setState(key, { ...base, syncing: false });
      }
    } finally {
      inFlight.delete(key);

      if (pendingForce.delete(key) && runEpoch === epoch) {
        void ensureMastersSynced(key, type, true);
      }
    }
  })();

  inFlight.set(key, task);

  return task;
}

export function refreshMastersSync(types?: readonly SyncEntityType[]) {
  const filter = types ? new Set(types) : null;

  for (const [key, type] of entryTypes.entries()) {
    if (!filter || filter.has(type)) {
      void ensureMastersSynced(key, type, true);
    }
  }
}

export function clearMastersSyncCache() {
  epoch += 1;
  entries.clear();
  entryTypes.clear();
  inFlight.clear();
  hydrated.clear();
  pendingForce.clear();
  void clearAllSyncSnapshots();

  for (const key of listeners.keys()) {
    emit(key);
  }
}
