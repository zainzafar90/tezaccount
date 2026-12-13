import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { isActiveWorkspace } from '../../app/http-client';
import { invalidateLedgerQueries } from '../../app/query-keys';
import { reportQueue } from '../../app/workflow-events';
import { workspaceScope } from '../auth/auth.api';
import { sessionOptions } from '../auth/auth.queries';
import type { PosReceiptDto } from './pos.api';
import { adoptLegacyPosOrder, discardLegacyPosOrder, listLegacyPosOrders } from './pos-offline-legacy';
import {
  createPosOfflineQueue, orderRevisionFingerprint, posOrderLockName, withCrossTabReviewLock,
  type QueuedPosOrder,
} from './pos-offline-queue';
import { runLockedOrderReview } from './pos-queue-confirm';
import { syncLockedQueuedOrder } from './pos-queue-review';

interface PosSyncResult {
  synced: number;
  failed: number;
  lastReceipt: PosReceiptDto | null;
}

export function usePosOfflineSync(orgId: string, userId: string, onReceipt: (receipt: PosReceiptDto) => void, allowLegacy: boolean) {
  const { t } = useTranslation('pos');
  const qc = useQueryClient();
  const queue = useMemo(() => createPosOfflineQueue(orgId, userId), [orgId, userId]);
  const [items, setItems] = useState<QueuedPosOrder[]>(() => queue.list());
  const [legacyItems, setLegacyItems] = useState<QueuedPosOrder[]>(() => allowLegacy ? listLegacyPosOrders() : []);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const running = useRef(false);
  const reviewingIdsRef = useRef<Set<string>>(new Set());
  const notifyRef = useRef<(result: PosSyncResult) => void>(() => undefined);

  notifyRef.current = (result) => {
    if (result.lastReceipt) {
      onReceipt(result.lastReceipt);
    }

    if (result.synced > 0) {
      invalidateLedgerQueries(qc);
      toast.success(t('page.toast.synced', { count: result.synced }));
    }

    if (result.failed > 0) {
      toast.error(t('page.toast.syncFailed', { count: result.failed }));
    }
  };

  const refresh = useCallback(() => {
    setItems(queue.list());
    setLegacyItems(allowLegacy ? listLegacyPosOrders() : []);
  }, [allowLegacy, queue]);

  const enqueue = useCallback(async (order: QueuedPosOrder) => {
    const { acquired } = await withCrossTabReviewLock(posOrderLockName(orgId, userId, order.clientOfflineId), async () => {
      queue.enqueueIfAbsent(order);
    }, undefined, undefined, { kind: 'enqueue' });

    if (!acquired && !queue.list().some((o) => o.clientOfflineId === order.clientOfflineId)) {
      throw new Error(t('attention.storageError'));
    }

    refresh();
  }, [orgId, queue, refresh, t, userId]);

  useEffect(() => {
    if (!isOnline || items.length === 0) {
      return;
    }

    const sample = () => reportQueue(items.length, items[0]?.queuedAt);

    sample();
    const timer = window.setInterval(sample, 60_000);

    return () => window.clearInterval(timer);
  }, [items, isOnline]);

  const sync = useCallback(async (reviewedId?: string) => {
    if (running.current) {
      return;
    }

    running.current = true;
    setIsSyncing(true);
    const result: PosSyncResult = { synced: 0, failed: 0, lastReceipt: null };
    let shouldNotify = false;

    try {
      const pending = queue.list();

      if (pending.length) {
        /* Never reuse an earlier session check. */
        await qc.cancelQueries({ queryKey: sessionOptions.queryKey, exact: true });

        const session = await qc.fetchQuery({ ...sessionOptions, staleTime: 0, networkMode: 'always' }).catch(() => null);

        if (!session?.organization || session.organization.reviewAsOf || workspaceScope(session) !== orgId || session.user.id !== userId) {
          return;
        }
      }

      reportQueue(pending.length, pending[0]?.queuedAt);
      shouldNotify = true;

      for (const item of pending) {
        if (!isActiveWorkspace(orgId)) {
          break;
        }

        if (item.reviewPrices || item.pendingAdjustment) {
          continue;
        }

        const step = await syncLockedQueuedOrder({ orgId, userId, clientOfflineId: item.clientOfflineId, reviewedId, queue });

        result.synced += step.synced;
        result.failed += step.failed;

        if (step.receipt) {
          result.lastReceipt = step.receipt;
        }
      }
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      running.current = false;
      setIsSyncing(false);
      refresh();

      if (shouldNotify) {
        notifyRef.current(result);
      }
    }
  }, [orgId, qc, queue, refresh, userId]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void sync();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('storage', refresh);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('storage', refresh);
    };
  }, [sync, refresh]);

  async function review(id: string) {
    if (running.current || reviewingIdsRef.current.has(id)) {
      return;
    }

    reviewingIdsRef.current.add(id);

    try {
      const revised = await runLockedOrderReview({
        orgId, userId, id, queue, isSyncRunning: () => running.current, onRefresh: refresh, t,
      });

      if (revised) {
        await sync(id);
      }
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      reviewingIdsRef.current.delete(id);
    }
  }

  const remove = useCallback((id: string, expectedFingerprint?: string) => {
    void withCrossTabReviewLock(posOrderLockName(orgId, userId, id), async () => {
      const live = queue.list().find((o) => o.clientOfflineId === id);

      if (!live) {
        refresh();

        return;
      }

      if (live.pendingAdjustment) {
        toast.error(t('attention.recoverBeforeDiscard', { defaultValue: 'Reconcile the pending cash adjustment before discarding this order.' }));

        return;
      }

      const targetFp = expectedFingerprint ?? orderRevisionFingerprint(live);

      queue.removeIfMatch(id, targetFp);
      refresh();
    }, undefined, undefined, { kind: 'discard' }).catch((error) => toast.error(apiErrorMessage(error)));
  }, [orgId, queue, refresh, t, userId]);

  const adoptLegacy = useCallback((id: string) => {
    if (allowLegacy) {
      adoptLegacyPosOrder(queue, id);
      refresh();
    }
  }, [allowLegacy, queue, refresh]);

  const discardLegacy = useCallback((id: string) => {
    if (allowLegacy) {
      discardLegacyPosOrder(id);
      refresh();
    }
  }, [allowLegacy, refresh]);

  return { items, legacyItems, isSyncing, isOnline, enqueue, sync, review, remove, adoptLegacy, discardLegacy };
}
