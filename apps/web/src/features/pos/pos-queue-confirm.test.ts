import { describe, expect, it, vi } from 'vitest';
import * as posApi from './pos.api';
import { createPosOfflineQueue, orderRevisionFingerprint, withCrossTabReviewLock, type QueuedPosOrder } from './pos-offline-queue';
import { stubBrowserStorage } from './pos-memory-storage';
import { confirmAndRepriceQueuedOrder, runLockedOrderReview } from './pos-queue-confirm';

const PROD_ID = '00000000-0000-4000-8000-000000000001';
const t = ((key: string) => key) as unknown as Parameters<typeof confirmAndRepriceQueuedOrder>[1];

function queuedCash(id: string, totalMinor: string, qty = 1, extra: Partial<QueuedPosOrder> = {}): QueuedPosOrder {
  const major = (Number(totalMinor) / 100).toFixed(2);

  return {
    clientOfflineId: id,
    branchId: null,
    queuedAt: '2026-12-13T00:00:00Z',
    summaryTotal: Number(major),
    reviewPrices: true,
    ...extra,
    payload: {
      saleDate: '2026-12-13',
      paymentMode: 'cash',
      clientOfflineId: id,
      capturedOffline: true,
      tenderedMajor: major,
      acceptedQuote: {
        priceListId: null,
        totalMinor,
        lines: [{ productId: PROD_ID, unitPriceMinor: totalMinor, discountMinor: '0', lineTotalMinor: totalMinor }],
      },
      lines: [{ productId: PROD_ID, qty, taxRatePct: 0 }],
    },
  };
}

describe('confirmAndRepriceQueuedOrder durability and bounds', () => {
  it('blocks cash prompts when storage write fails and recovers interrupted WAL adjustments without double collection', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices')
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { [PROD_ID]: { unitPriceMinor: '10000', defaultDiscountBps: 0 } } })
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { [PROD_ID]: { unitPriceMinor: '10000', defaultDiscountBps: 0 } } })
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { [PROD_ID]: { unitPriceMinor: '10000', defaultDiscountBps: 0 } } });
    const origWindow = globalThis.window;
    const confirmMock = vi.fn((_msg?: string) => true);

    Object.defineProperty(globalThis, 'window', { configurable: true, value: { confirm: confirmMock } });

    try {
      const order = queuedCash('wal-1', '8000');

      /* 1. Storage full before WAL write: never asks for cash adjustment */
      const blocked = await confirmAndRepriceQueuedOrder(order, t, undefined, () => false);

      expect(blocked).toBeNull();
      expect(confirmMock).toHaveBeenCalledTimes(1);
      expect(confirmMock.mock.calls[0]?.[0]).toBe('attention.confirmPrices');

      /* 2. WAL write succeeds, user confirms cash, final write fails -> next review recovers without re-asking cash */
      confirmMock.mockClear();
      let stored: QueuedPosOrder = order;
      let writes = 0;
      const failSecondWrite = (next: QueuedPosOrder) => {
        writes += 1;

        if (writes === 2) {
          return false;
        }

        stored = next;

        return true;
      };
      const interrupted = await confirmAndRepriceQueuedOrder(order, t, undefined, failSecondWrite);

      expect(interrupted).toBeNull();
      expect(stored.pendingAdjustment).toMatchObject({ kind: 'collect', amountMajor: '20.00', targetCollectedMinor: '10000' });

      confirmMock.mockClear();
      const recovered = await confirmAndRepriceQueuedOrder(stored, t, undefined, (next) => {
        stored = next;

        return true;
      });

      expect(recovered).not.toBeNull();
      expect(recovered?.originalCollectedMinor).toBe('10000');
      expect(confirmMock.mock.calls.map((c) => c[0])).toEqual(['attention.recoverAdjustment', 'attention.confirmPrices']);
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
      spy.mockRestore();
    }
  });

  it('rejects repriced totals that exceed PostgreSQL bigint bounds before showing any confirmation prompt', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices').mockResolvedValueOnce({
      priceListId: null,
      priceListName: null,
      prices: { [PROD_ID]: { unitPriceMinor: '100000000000000', defaultDiscountBps: 0 } },
    });
    const origWindow = globalThis.window;
    const confirmMock = vi.fn((_msg?: string) => true);

    Object.defineProperty(globalThis, 'window', { configurable: true, value: { confirm: confirmMock } });

    try {
      const order = queuedCash('overflow-reprice', '9999900', 99999);
      const res = await confirmAndRepriceQueuedOrder(order, t);

      expect(res).toBeNull();
      expect(confirmMock).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
      spy.mockRestore();
    }
  });

  it('prevents two concurrent tabs from prompting or collecting the same offline cash adjustment twice', async () => {
    stubBrowserStorage();
    const queue = createPosOfflineQueue('org-tab', 'user-tab', window.localStorage);
    const initial = queuedCash('race-1', '8000');

    queue.enqueue(initial);
    let releaseTabA: (() => void) | null = null;
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices')
      .mockImplementationOnce(async () => {
        await new Promise<void>((resolve) => {
          releaseTabA = resolve;
        });

        return { priceListId: null, priceListName: null, prices: { [PROD_ID]: { unitPriceMinor: '10000', defaultDiscountBps: 0 } } };
      })
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { [PROD_ID]: { unitPriceMinor: '10000', defaultDiscountBps: 0 } } });
    const origConfirm = window.confirm;
    const confirmMock = vi.fn((_msg?: string) => true);

    window.confirm = confirmMock;

    try {
      const tabAPromise = runLockedOrderReview({
        orgId: 'org-tab', userId: 'user-tab', id: 'race-1', queue, isSyncRunning: () => false, onRefresh: () => undefined, t,
      });

      /* Tab B arrives while Tab A holds the cross-tab lock */
      const tabBRes = await runLockedOrderReview({
        orgId: 'org-tab', userId: 'user-tab', id: 'race-1', queue, isSyncRunning: () => false, onRefresh: () => undefined, t,
      });

      expect(tabBRes).toBeNull();

      if (releaseTabA) {
        (releaseTabA as () => void)();
      }

      const tabARes = await tabAPromise;

      expect(tabARes?.originalCollectedMinor).toBe('10000');
      expect(confirmMock.mock.calls.filter((c) => c[0] === 'attention.confirmCashTender')).toHaveLength(1);
      expect(orderRevisionFingerprint(initial)).not.toBe(orderRevisionFingerprint({ ...initial, pendingAdjustment: { kind: 'collect', paymentMode: 'cash', amountMajor: '20.00', priorCollectedMinor: '8000', targetCollectedMinor: '10000' } }));
    } finally {
      window.confirm = origConfirm;
      spy.mockRestore();
    }
  });

  it('rejects stale delayed markFailed overwrites and prevents cross-tab fallback lock theft after 60s', async () => {
    stubBrowserStorage();
    const queue = createPosOfflineQueue('org-lock', 'user-lock', window.localStorage);
    const initial = queuedCash('stale-1', '8000');

    queue.enqueue(initial);
    const staleFp = orderRevisionFingerprint(initial);

    queue.enqueue({
      ...initial,
      revision: 1,
      reviewPrices: true,
      pendingAdjustment: {
        kind: 'collect', paymentMode: 'cash', amountMajor: '20.00',
        priorCollectedMinor: '8000', targetCollectedMinor: '10000',
      },
    });

    expect(queue.markFailed('stale-1', 'timeout', false, false, false, staleFp)).toBe(false);
    expect(queue.markFailed('stale-1', 'timeout', false, false, false)).toBe(true);
    expect(queue.list()[0]?.reviewPrices).toBe(true);
    expect(queue.list()[0]?.pendingAdjustment?.amountMajor).toBe('20.00');

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    let releaseFirst: (() => void) | null = null;

    try {
      const firstPromise = withCrossTabReviewLock('order-ttl', async () => {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });

        return 'tab-a';
      }, window.localStorage, 'tab-A');

      nowSpy.mockReturnValue(1_000 + 300_000);
      const stolen = await withCrossTabReviewLock('order-ttl', async () => 'tab-b', window.localStorage, 'tab-B');

      expect(stolen.acquired).toBe(false);

      if (releaseFirst) {
        (releaseFirst as () => void)();
      }

      expect(await firstPromise).toEqual({ acquired: true, value: 'tab-a' });
    } finally {
      nowSpy.mockRestore();
    }
  });
});
