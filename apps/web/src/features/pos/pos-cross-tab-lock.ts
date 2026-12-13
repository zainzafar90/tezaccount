export type PosLockKind = 'sync' | 'review' | 'discard' | 'enqueue';

interface StoredLockRecord {
  ownerId: string;
  token: string;
  kind: PosLockKind;
  acquiredAt: number;
  heartbeatAt: number;
}

const HEARTBEAT_MS = 5_000;
const ASYNC_STALE_MS = 30_000;
const REVIEW_STALE_MS = 60_000;
/* Per-document in-memory ID so duplicated tabs never share ownership */
const DOCUMENT_INSTANCE_ID = crypto.randomUUID();
const activeInTabLocks = new Set<string>();

export interface CrossTabLockOptions {
  kind?: PosLockKind;
  confirmStaleTakeover?: () => boolean;
}

export function posOrderLockName(orgId: string, userId: string, clientOfflineId: string): string {
  return `pos-order:${orgId}:${userId}:${clientOfflineId}`;
}

export function getDocumentPosOwnerId(): string {
  return DOCUMENT_INSTANCE_ID;
}

function parseLockRecord(raw: string | null): StoredLockRecord | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<StoredLockRecord> | null;

    if (parsed && typeof parsed.ownerId === 'string' && typeof parsed.token === 'string') {
      const kind: PosLockKind = parsed.kind === 'review' || parsed.kind === 'discard' || parsed.kind === 'enqueue'
        ? parsed.kind
        : 'sync';

      return {
        ownerId: parsed.ownerId,
        token: parsed.token,
        kind,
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
  ownerId?: string,
  options?: CrossTabLockOptions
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

  const kind: PosLockKind = options?.kind ?? 'review';
  const owner = ownerId ?? DOCUMENT_INSTANCE_ID;
  const inTabKey = `${lockName}::${owner}`;

  if (activeInTabLocks.has(inTabKey)) {
    return { acquired: false };
  }

  const key = `tezaccount_lock:${lockName}`;
  const now = Date.now();
  const existing = parseLockRecord(storage.getItem(key));

  if (existing && existing.ownerId !== owner) {
    const ageMs = now - existing.heartbeatAt;

    if (existing.kind !== 'review') {
      if (ageMs <= ASYNC_STALE_MS) {
        return { acquired: false };
      }
    } else if (ageMs <= REVIEW_STALE_MS || !options?.confirmStaleTakeover?.()) {
      return { acquired: false };
    }
  }

  const token = crypto.randomUUID();
  const serialize = (heartbeatAt: number) => JSON.stringify({ ownerId: owner, token, kind, acquiredAt: now, heartbeatAt });
  const initial = serialize(now);

  storage.setItem(key, initial);

  if (storage.getItem(key) !== initial) {
    return { acquired: false };
  }

  activeInTabLocks.add(inTabKey);

  const release = () => {
    try {
      const live = parseLockRecord(storage.getItem(key));

      if (live?.token === token) {
        storage.removeItem(key);
      }
    } catch {
      /* Storage unavailable during unload */
    }
  };

  const timer = typeof globalThis.setInterval === 'function'
    ? globalThis.setInterval(() => {
      try {
        const live = parseLockRecord(storage.getItem(key));

        if (live?.token === token) {
          storage.setItem(key, serialize(Date.now()));
        }
      } catch {
        /* Best-effort heartbeat renewal */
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
