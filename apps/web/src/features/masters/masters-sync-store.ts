import { clearAllSyncSnapshots, readSyncSnapshot, writeSyncSnapshot, type SyncDbOp } from './masters-sync-db';
import { mergeSyncDelta } from './masters-sync-filter';
import {
  CAPPED_COOLDOWN_MS, isSyncAuthError, pullDeltaPages, reportSyncError, shouldSkipSync,
  type SyncEntityType, type SyncEntryMeta, type SyncRecord, type SyncStoreState,
} from './masters-sync-transport';

export type { SyncEntityType, SyncStoreState } from './masters-sync-transport';

const EMPTY_STATE: SyncStoreState<never> = {
  items: [], cursor: null, ready: false, syncing: false, capped: false, lastSyncedAt: 0, lastError: null, lastErrorAt: 0,
};

const entries = new Map<string, SyncStoreState<SyncRecord>>();
const entryMeta = new Map<string, SyncEntryMeta>();
const listeners = new Map<string, Set<() => void>>();
const inFlight = new Map<string, { task: Promise<void>; token: symbol }>();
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

function reportDbError(op: SyncDbOp, error: unknown) {
  reportSyncError(op, error);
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

export function ensureMastersSynced(key: string, type: SyncEntityType, force = false, branchId?: string | null): Promise<void> {
  const prevMeta = entryMeta.get(key);
  const meta: SyncEntryMeta = {
    type,
    branchId: branchId === undefined ? prevMeta?.branchId : branchId,
    authBlocked: prevMeta?.authBlocked,
  };

  entryMeta.set(key, meta);

  const running = inFlight.get(key);

  if (running) {
    if (force) {
      pendingForce.add(key);
    }

    return running.task;
  }

  if (shouldSkipSync(entries.get(key), meta, force, Date.now())) {
    return Promise.resolve();
  }

  const runEpoch = epoch;
  const runToken = Symbol();
  const task = (async () => {
    try {
      let base = entries.get(key) ?? { ...EMPTY_STATE, items: [] };

      if (!hydrated.has(key)) {
        hydrated.add(key);

        const stored = await readSyncSnapshot<SyncRecord>(key, reportDbError);

        if (runEpoch !== epoch) {
          return;
        }

        if (stored?.capped && Date.now() - stored.savedAt < CAPPED_COOLDOWN_MS) {
          setState(key, { ...EMPTY_STATE, items: [], capped: true, lastSyncedAt: stored.savedAt });

          return;
        }

        if (stored?.cursor) {
          base = { ...EMPTY_STATE, items: stored.items, cursor: stored.cursor, ready: true, syncing: true };
          setState(key, base);
        }
      }

      setState(key, { ...base, syncing: true });

      try {
        let pulled = await pullDeltaPages(type, base.cursor, () => runEpoch === epoch, meta.branchId);

        if (pulled?.capped && base.cursor) {
          pulled = await pullDeltaPages(type, null, () => runEpoch === epoch, meta.branchId);
        }

        if (!pulled) {
          return;
        }

        const syncedAt = Date.now();
        const merged = pulled.capped ? [] : mergeSyncDelta(base.items, pulled.collected, pulled.full);
        const next: SyncStoreState<SyncRecord> = {
          items: merged,
          cursor: pulled.capped ? null : pulled.serverTime,
          ready: !pulled.capped,
          syncing: false,
          capped: pulled.capped,
          lastSyncedAt: syncedAt,
          lastError: null,
          lastErrorAt: 0,
        };

        meta.authBlocked = false;
        setState(key, next);
        await writeSyncSnapshot(
          key,
          pulled.capped
            ? { cursor: null, items: [], savedAt: syncedAt, capped: true }
            : { cursor: pulled.serverTime, items: merged, savedAt: syncedAt },
          reportDbError
        );
      } catch (error) {
        reportSyncError('network', error);

        if (runEpoch === epoch) {
          meta.authBlocked = isSyncAuthError(error);
          const message = error instanceof Error ? error.message : 'Masters sync failed';

          setState(key, { ...base, syncing: false, lastError: message, lastErrorAt: Date.now() });
        }
      }
    } finally {
      if (inFlight.get(key)?.token === runToken) {
        inFlight.delete(key);
      }

      if (pendingForce.delete(key) && runEpoch === epoch) {
        void ensureMastersSynced(key, type, true, meta.branchId);
      }
    }
  })();

  inFlight.set(key, { task, token: runToken });

  return task;
}

export function refreshMastersSync(types?: readonly SyncEntityType[]) {
  const filter = types ? new Set(types) : null;

  for (const [key, meta] of entryMeta.entries()) {
    if (!filter || filter.has(meta.type)) {
      void ensureMastersSynced(key, meta.type, true, meta.branchId);
    }
  }
}

export function clearMastersSyncCache() {
  epoch += 1;
  entries.clear();
  entryMeta.clear();
  inFlight.clear();
  hydrated.clear();
  pendingForce.clear();
  void clearAllSyncSnapshots(reportDbError);
}
