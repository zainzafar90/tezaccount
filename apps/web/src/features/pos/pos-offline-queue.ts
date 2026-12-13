import type { PosCheckoutPayload } from './pos.api';

export interface PendingPosCashAdjustment {
  kind: 'collect' | 'refund';
  paymentMode: string;
  amountMajor: string;
  priorCollectedMinor: string;
  targetCollectedMinor: string;
}

export interface QueuedPosOrder {
  clientOfflineId: string;
  queuedAt: string;
  revision?: number;
  payload: PosCheckoutPayload;
  summaryTotal: number;
  originalCollectedMinor?: string;
  pendingAdjustment?: PendingPosCashAdjustment;
  branchId?: string | null;
  failedMessage?: string;
  reviewPrices?: boolean;
  stripOverridesOnReview?: boolean;
  stripDiscountOnReview?: boolean;
}

export function orderRevisionFingerprint(order: QueuedPosOrder): string {
  return JSON.stringify({
    id: order.clientOfflineId,
    q: order.queuedAt,
    rev: order.revision ?? 0,
    sum: order.summaryTotal,
    col: order.originalCollectedMinor ?? '',
    adj: order.pendingAdjustment ?? null,
    review: Boolean(order.reviewPrices),
  });
}

export async function withCrossTabReviewLock<T>(
  lockName: string,
  fn: () => Promise<T>,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = typeof window !== 'undefined' ? window.localStorage : null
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

  const key = `tezaccount_lock:${lockName}`;
  const now = Date.now();
  const existing = storage.getItem(key);

  if (existing) {
    const expires = Number(existing.split(':')[1] ?? '0');

    if (Number.isFinite(expires) && expires > now) {
      return { acquired: false };
    }
  }

  const token = `${crypto.randomUUID()}:${now + 60_000}`;

  storage.setItem(key, token);

  if (storage.getItem(key) !== token) {
    return { acquired: false };
  }

  try {
    return { acquired: true, value: await fn() };
  } finally {
    if (storage.getItem(key) === token) {
      storage.removeItem(key);
    }
  }
}

export type PosQueueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export interface PosOfflineQueue {
  enqueue(order: QueuedPosOrder): void;
  list(): QueuedPosOrder[];
  remove(clientOfflineId: string): void;
  markFailed(clientOfflineId: string, message: string, reviewPrices?: boolean, stripOverridesOnReview?: boolean, stripDiscountOnReview?: boolean): void;
}

export function posQueuePrefix(orgId: string, userId: string): string {
  return `tezaccount_pos_offline_v3:${orgId}:${userId}:`;
}

function parseQueuedOrder(raw: string | null): QueuedPosOrder | null {
  try {
    const parsed = JSON.parse(raw ?? 'null') as QueuedPosOrder | null;

    return parsed && typeof parsed.clientOfflineId === 'string' && parsed.payload ? parsed : null;
  } catch {
    return null;
  }
}

function migrateArrayQueue(storage: PosQueueStorage, orgId: string, userId: string, prefix: string): void {
  const arrayKey = `tezaccount_pos_offline_queue_v3:${orgId}:${userId}`;

  try {
    const parsed: unknown = JSON.parse(storage.getItem(arrayKey) ?? 'null');

    if (parsed === null) {
      return;
    }

    for (const item of Array.isArray(parsed) ? parsed : []) {
      const order = parseQueuedOrder(JSON.stringify(item));

      if (order && storage.getItem(`${prefix}${order.clientOfflineId}`) === null) {
        storage.setItem(`${prefix}${order.clientOfflineId}`, JSON.stringify(order));
      }
    }

    storage.removeItem(arrayKey);
  } catch {
    /* Unreadable array stays for later retry */
  }
}

export function createPosOfflineQueue(
  orgId: string,
  userId: string,
  storage: PosQueueStorage = window.localStorage
): PosOfflineQueue {
  const prefix = posQueuePrefix(orgId, userId);
  const keyOf = (id: string) => `${prefix}${id}`;

  migrateArrayQueue(storage, orgId, userId, prefix);

  function list(): QueuedPosOrder[] {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(
      (k): k is string => k !== null && k.startsWith(prefix)
    );
    const orders = keys.map((k) => parseQueuedOrder(storage.getItem(k)));

    return orders
      .filter((o): o is QueuedPosOrder => o !== null)
      .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt) || a.clientOfflineId.localeCompare(b.clientOfflineId));
  }

  return {
    list,
    enqueue: (order) => storage.setItem(keyOf(order.clientOfflineId), JSON.stringify(order)),
    remove: (id) => storage.removeItem(keyOf(id)),
    markFailed: (id, message, reviewPrices, stripOverridesOnReview, stripDiscountOnReview) => {
      const current = parseQueuedOrder(storage.getItem(keyOf(id)));

      if (current) {
        storage.setItem(keyOf(id), JSON.stringify({
          ...current, revision: (current.revision ?? 0) + 1, failedMessage: message, reviewPrices, stripOverridesOnReview, stripDiscountOnReview,
        }));
      }
    },
  };
}
