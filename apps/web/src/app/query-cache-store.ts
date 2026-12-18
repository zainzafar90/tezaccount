import { QUERY_CACHE_MAX_ENTRIES, type PersistedQueryEntry } from './query-cache-policy';

const DB_NAME = 'tezaccount_query_cache_v1';
const STORE_NAME = 'entries';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;

export function resetCacheDbHandleForTest(): void {
  dbPromise = null;
}

function awaitTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }

  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };

      req.onsuccess = () => {
        const db = req.result;

        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };

      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };

      req.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export interface StoredCacheRow {
  storageKey: string;
  entry: PersistedQueryEntry;
}

export async function readAllCacheEntries(): Promise<StoredCacheRow[]> {
  const db = await openCacheDb();

  if (!db) {
    return [];
  }

  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const keysReq = store.getAllKeys();
    const valsReq = store.getAll();

    await awaitTx(tx);

    const keys = keysReq.result ?? [];
    const vals = valsReq.result ?? [];
    const rows: StoredCacheRow[] = [];

    for (let i = 0; i < keys.length; i += 1) {
      const storageKey = keys[i];
      const entry = vals[i] as PersistedQueryEntry | undefined;

      if (typeof storageKey === 'string' && entry) {
        rows.push({ storageKey, entry });
      }
    }

    return rows;
  } catch {
    return [];
  }
}

export async function writeCacheBatch(
  batch: Array<[string, PersistedQueryEntry]>,
  existing: StoredCacheRow[]
): Promise<void> {
  const db = await openCacheDb();

  if (!db) {
    return;
  }

  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const timestamps = new Map<string, number>();

    for (const row of existing) {
      timestamps.set(row.storageKey, row.entry.savedAt);
    }

    for (const [storageKey, entry] of batch) {
      store.put(entry, storageKey);
      timestamps.set(storageKey, entry.savedAt);
    }

    if (timestamps.size > QUERY_CACHE_MAX_ENTRIES) {
      const oldest = [...timestamps.entries()].sort((a, b) => a[1] - b[1]);
      const excess = oldest.length - QUERY_CACHE_MAX_ENTRIES;

      for (let i = 0; i < excess; i += 1) {
        const key = oldest[i]?.[0];

        if (key) {
          store.delete(key);
        }
      }
    }

    await awaitTx(tx);
  } catch {
    /* ignore storage errors */
  }
}

export async function deleteCacheKeys(keys: readonly string[]): Promise<void> {
  if (keys.length === 0) {
    return;
  }

  const db = await openCacheDb();

  if (!db) {
    return;
  }

  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    for (const key of keys) {
      store.delete(key);
    }

    await awaitTx(tx);
  } catch {
    /* ignore storage errors */
  }
}

export async function clearCacheStore(): Promise<void> {
  const db = await openCacheDb();

  if (!db) {
    return;
  }

  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');

    tx.objectStore(STORE_NAME).clear();
    await awaitTx(tx);
  } catch {
    /* ignore storage errors */
  }
}
