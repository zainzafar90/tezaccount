const DB_NAME = 'tezaccount_masters_sync_v1';
const STORE_NAME = 'snapshots';
const DB_VERSION = 1;

export type SyncDbOp = 'open' | 'read' | 'write' | 'clear';
export type SyncDbErrorHandler = (op: SyncDbOp, error: unknown) => void;

export interface SyncedSnapshot<T> {
  cursor: string | null;
  items: T[];
  savedAt: number;
  capped?: boolean;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function asError(error: unknown, fallback: string): Error {
  return error instanceof Error ? error : new Error(fallback);
}

function openSyncDb(onError?: SyncDbErrorHandler): Promise<IDBDatabase | null> {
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
        const db = req.result;

        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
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
        onError?.('open', asError(req.error, 'IndexedDB open failed'));
        resolve(null);
      };

      req.onblocked = () => {
        dbPromise = null;
        onError?.('open', new Error('IndexedDB open blocked by another tab'));
        resolve(null);
      };
    } catch (error) {
      dbPromise = null;
      onError?.('open', asError(error, 'IndexedDB open threw'));
      resolve(null);
    }
  });

  return dbPromise;
}

export async function readSyncSnapshot<T>(key: string, onError?: SyncDbErrorHandler): Promise<SyncedSnapshot<T> | null> {
  const db = await openSyncDb(onError);

  if (!db) {
    return null;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);

      req.onsuccess = () => resolve((req.result as SyncedSnapshot<T> | undefined) ?? null);
      req.onerror = () => {
        onError?.('read', asError(req.error ?? tx.error, 'IndexedDB read failed'));
        resolve(null);
      };
      tx.onabort = () => {
        onError?.('read', asError(tx.error, 'IndexedDB read aborted'));
        resolve(null);
      };
    } catch (error) {
      onError?.('read', asError(error, 'IndexedDB read threw'));
      resolve(null);
    }
  });
}

export async function writeSyncSnapshot<T>(key: string, snapshot: SyncedSnapshot<T>, onError?: SyncDbErrorHandler): Promise<void> {
  const db = await openSyncDb(onError);

  if (!db) {
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');

      tx.objectStore(STORE_NAME).put(snapshot, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        onError?.('write', asError(tx.error, 'IndexedDB write failed'));
        resolve();
      };
      tx.onabort = () => {
        onError?.('write', asError(tx.error, 'IndexedDB write aborted'));
        resolve();
      };
    } catch (error) {
      onError?.('write', asError(error, 'IndexedDB write threw'));
      resolve();
    }
  });
}

export async function clearAllSyncSnapshots(onError?: SyncDbErrorHandler): Promise<void> {
  const db = await openSyncDb(onError);

  if (!db) {
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');

      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        onError?.('clear', asError(tx.error, 'IndexedDB clear failed'));
        resolve();
      };
      tx.onabort = () => {
        onError?.('clear', asError(tx.error, 'IndexedDB clear aborted'));
        resolve();
      };
    } catch (error) {
      onError?.('clear', asError(error, 'IndexedDB clear threw'));
      resolve();
    }
  });
}

export function resetSyncDbHandleForTest(): void {
  dbPromise = null;
}
