import { describe, expect, it, vi } from 'vitest';
import * as posApi from './pos.api';
import type { QueuedPosOrder } from './pos-offline-queue';
import { repriceQueuedOrder } from './pos-queue-review';

describe('repriceQueuedOrder', () => {
  it('preserves custom unit rates and merges updated Customer discounts into the revised quote', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices').mockResolvedValueOnce({
      priceListId: null,
      priceListName: null,
      prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 1000 } },
    });
    const queued: QueuedPosOrder = {
      clientOfflineId: 'off-1',
      branchId: null,
      queuedAt: '2026-12-13T00:00:00Z',
      summaryTotal: 80,
      payload: {
        customerId: 'c1',
        saleDate: '2026-12-13',
        paymentMode: 'cash',
        clientOfflineId: 'off-1',
        lines: [{ productId: 'p1', qty: 1, unitPriceMajor: '80', taxRatePct: 0 }],
        acceptedQuote: {
          priceListId: null,
          totalMinor: '8000',
          lines: [{ productId: 'p1', unitPriceMinor: '8000', discountMinor: '0', lineTotalMinor: '8000' }],
        },
      },
    };
    const { revised } = await repriceQueuedOrder(queued);

    expect(revised.summaryTotal).toBe(72);
    expect(revised.payload.acceptedQuote?.totalMinor).toBe('7200');
    expect(revised.payload.acceptedQuote?.lines[0]).toMatchObject({
      unitPriceMinor: '8000',
      discountMinor: '800',
      lineTotalMinor: '7200',
    });
    spy.mockRestore();
  });
});
