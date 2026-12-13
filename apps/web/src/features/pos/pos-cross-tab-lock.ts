interface StoredLockRecord {
  ownerTabId: string;
  token: string;
  acquiredAt: number;
  heartbeatAt: number;
}

const TAB_ID_STORAGE_KEY = 'tezaccount_pos_tab_id';
const HEARTBEAT_MS = 15_000;
const FALLBACK_TAB_ID = crypto.randomUUID();
const activeInTabLocks = new Set<string>();

export function posOrderLockName(orgId: string, userId: string, clientOfflineId: string): string {
  return `pos-order:${orgId}:${userId}:${clientOfflineId}`;
}

export function getOrCreatePosTabId(): string {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) {
      return FALLBACK_TAB_ID;
    }

    const existing = window.sessionStorage.getItem(TAB_ID_STORAGE_KEY);

    if (existing) {
      return existing;
    }

    const created = crypto.randomUUID();

    window.sessionStorage.setItem(TAB_ID_STORAGE_KEY, created);

    return created;
  } catch {
    return FALLBACK_TAB_ID;
  }
}

function parseLockRecord(raw: string | null): StoredLockRecord | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<StoredLockRecord> | null;

    if (parsed && typeof parsed.ownerTabId === 'string' && typeof parsed.token === 'string') {
      return {
        ownerTabId: parsed.ownerTabId,
        token: parsed.token,
        acquiredAt: typeof parsed.acquiredAt === 'number' ? parsed.acquiredAt : 0,
        heartbeatAt: typeof parsed.heartbeatAt === 'number' ? parsed.heartbeatAt : 0,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export async function withCrossTabReviewLock<T>(
  lockName: string,
  fn: () => Promise<T>,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = typeof window !== 'undefined' ? window.localStorage : null,
  ownerTabId?: string
): Promise<{ acquired: boolean; value?: T }> {
  const locksApi = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;

  if (locksApi && typeof locksApi.request === 'function') {
    let acquired = false;
    let value: T | undefined;

    await locksApi.request(lockName, { ifAvailable: true }, async (lock) => {
      if (!lock) {
        return;
      }

      acquired = true;
      value = await fn();
    });

    return { acquired, value };
  }

  if (!storage) {
    return { acquired: true, value: await fn() };
  }

  const owner = ownerTabId ?? getOrCreatePosTabId();
  const inTabKey = `${lockName}::${owner}`;

  if (activeInTabLocks.has(inTabKey)) {
    return { acquired: false };
  }

  const key = `tezaccount_lock:${lockName}`;
  const existing = parseLockRecord(storage.getItem(key));

  /* Never steal another tab's active fallback lock */
  if (existing && existing.ownerTabId !== owner) {
    return { acquired: false };
  }

  const token = crypto.randomUUID();
  const acquiredAt = Date.now();
  const serialize = (heartbeatAt: number) => JSON.stringify({ ownerTabId: owner, token, acquiredAt, heartbeatAt });
  const initial = serialize(acquiredAt);

  storage.setItem(key, initial);

  if (storage.getItem(key) !== initial) {
    return { acquired: false };
  }

  activeInTabLocks.add(inTabKey);

  const release = () => {
    const live = parseLockRecord(storage.getItem(key));

    if (live?.token === token) {
      storage.removeItem(key);
    }
  };

  const timer = typeof globalThis.setInterval === 'function'
    ? globalThis.setInterval(() => {
      const live = parseLockRecord(storage.getItem(key));

      if (live?.token === token) {
        try {
          storage.setItem(key, serialize(Date.now()));
        } catch {
          /* Best-effort heartbeat renewal */
        }
      }
    }, HEARTBEAT_MS)
    : null;

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', release);
    window.addEventListener('beforeunload', release);
  }

  try {
    return { acquired: true, value: await fn() };
  } finally {
    if (timer !== null) {
      globalThis.clearInterval(timer);
    }

    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pagehide', release);
      window.removeEventListener('beforeunload', release);
    }

    activeInTabLocks.delete(inTabKey);
    release();
  }
}
