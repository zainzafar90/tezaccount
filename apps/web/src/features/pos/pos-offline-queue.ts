import type { PosCheckoutPayload } from './pos.api';

export { getDocumentPosOwnerId, posOrderLockName, withCrossTabReviewLock } from './pos-cross-tab-lock';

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

export type PosQueueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export interface PosOfflineQueue {
  enqueue(order: QueuedPosOrder): void;
  enqueueIfAbsent(order: QueuedPosOrder): boolean;
  get(clientOfflineId: string): QueuedPosOrder | null;
  list(): QueuedPosOrder[];
  remove(clientOfflineId: string): void;
  removeIfMatch(clientOfflineId: string, expectedFingerprint: string): boolean;
  markFailed(
    clientOfflineId: string, message: string, reviewPrices?: boolean,
    stripOverridesOnReview?: boolean, stripDiscountOnReview?: boolean, expectedFingerprint?: string
  ): boolean;
}

export const LEGACY_POS_QUEUE_KEY = 'tezaccount_pos_offline_queue_v2';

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

export function createPosOfflineQueue(orgId: string, userId: string, storage: PosQueueStorage = window.localStorage): PosOfflineQueue {
  const prefix = `tezaccount_pos_offline_v3:${orgId}:${userId}:`;
  const keyOf = (id: string) => `${prefix}${id}`;

  migrateArrayQueue(storage, orgId, userId, prefix);

  function list(): QueuedPosOrder[] {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => k !== null && k.startsWith(prefix));

    return keys
      .map((k) => parseQueuedOrder(storage.getItem(k)))
      .filter((o): o is QueuedPosOrder => o !== null)
      .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt) || a.clientOfflineId.localeCompare(b.clientOfflineId));
  }

  return {
    get: (id) => {
      const found = parseQueuedOrder(storage.getItem(keyOf(id)));

      return found && found.clientOfflineId === id ? found : null;
    },
    list,
    enqueue: (order) => storage.setItem(keyOf(order.clientOfflineId), JSON.stringify(order)),
    enqueueIfAbsent: (order) => {
      if (storage.getItem(keyOf(order.clientOfflineId)) !== null) {
        return false;
      }

      storage.setItem(keyOf(order.clientOfflineId), JSON.stringify(order));

      return true;
    },
    remove: (id) => storage.removeItem(keyOf(id)),
    removeIfMatch: (id, expectedFingerprint) => {
      const current = parseQueuedOrder(storage.getItem(keyOf(id)));

      if (!current || orderRevisionFingerprint(current) !== expectedFingerprint) {
        return false;
      }

      storage.removeItem(keyOf(id));

      return true;
    },
    markFailed: (id, message, reviewPrices, stripOverridesOnReview, stripDiscountOnReview, expectedFingerprint) => {
      const current = parseQueuedOrder(storage.getItem(keyOf(id)));

      if (!current) {
        return false;
      }

      if (expectedFingerprint !== undefined && orderRevisionFingerprint(current) !== expectedFingerprint) {
        return false;
      }

      /* Keep reviewPrices while cash adjustment is pending */
      const nextReviewPrices = current.pendingAdjustment ? true : reviewPrices;

      storage.setItem(keyOf(id), JSON.stringify({
        ...current, revision: (current.revision ?? 0) + 1, failedMessage: message,
        reviewPrices: nextReviewPrices, stripOverridesOnReview, stripDiscountOnReview,
      }));

      return true;
    },
  };
}

function readLegacy(storage: Storage): QueuedPosOrder[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(LEGACY_POS_QUEUE_KEY) ?? '[]');

    return Array.isArray(parsed) ? (parsed as QueuedPosOrder[]).filter((o) => typeof o?.clientOfflineId === 'string' && o.payload) : [];
  } catch {
    return [];
  }
}

export function listLegacyPosOrders(storage: Storage = window.localStorage): QueuedPosOrder[] {
  return readLegacy(storage);
}

export function discardLegacyPosOrder(clientOfflineId: string, storage: Storage = window.localStorage): void {
  const remaining = readLegacy(storage).filter((o) => o.clientOfflineId !== clientOfflineId);

  if (remaining.length === 0) {
    storage.removeItem(LEGACY_POS_QUEUE_KEY);
  } else {
    storage.setItem(LEGACY_POS_QUEUE_KEY, JSON.stringify(remaining));
  }
}

export function adoptLegacyPosOrder(queue: PosOfflineQueue, clientOfflineId: string, storage: Storage = window.localStorage): void {
  const found = readLegacy(storage).find((o) => o.clientOfflineId === clientOfflineId);

  if (!found) {
    return;
  }

  const { failedMessage: _dropped, ...fresh } = found;

  queue.enqueue(fresh);
  discardLegacyPosOrder(clientOfflineId, storage);
}
