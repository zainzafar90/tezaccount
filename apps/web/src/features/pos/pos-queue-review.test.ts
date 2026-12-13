import { describe, expect, it, vi } from 'vitest';
import * as posApi from './pos.api';
import type { QueuedPosOrder } from './pos-offline-queue';
import { repriceQueuedOrder } from './pos-queue-review';

describe('repriceQueuedOrder', () => {
  it('preserves custom unit rates, merges Customer discounts, and keeps product names', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices').mockResolvedValueOnce({
      priceListId: null,
      priceListName: null,
      prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 1000, name: 'USB-C Cable' } as { unitPriceMinor: string; defaultDiscountBps: number } },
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
    const { revised, changes } = await repriceQueuedOrder(queued);

    expect(revised.summaryTotal).toBe(72);
    expect(changes).toContain('USB-C Cable');
    expect(revised.payload.acceptedQuote?.totalMinor).toBe('7200');
    expect(revised.payload.acceptedQuote?.lines[0]).toMatchObject({
      unitPriceMinor: '8000',
      discountMinor: '800',
      lineTotalMinor: '7200',
    });
    spy.mockRestore();
  });

  it('strips policy-rejected custom overrides and reconciles cash tender during recovery review', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices').mockResolvedValueOnce({
      priceListId: null,
      priceListName: null,
      prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 0 } },
    });
    const queued: QueuedPosOrder = {
      clientOfflineId: 'off-2',
      branchId: null,
      queuedAt: '2026-12-13T00:00:00Z',
      summaryTotal: 80,
      stripOverridesOnReview: true,
      payload: {
        saleDate: '2026-12-13',
        paymentMode: 'cash',
        tenderedMajor: '80.00',
        clientOfflineId: 'off-2',
        lines: [{ productId: 'p1', qty: 1, unitPriceMajor: '80', taxRatePct: 0 }],
      },
    };
    const { revised, changes } = await repriceQueuedOrder(queued);

    expect(revised.summaryTotal).toBe(100);
    expect(revised.payload.lines[0]?.unitPriceMajor).toBeUndefined();
    expect(revised.payload.tenderedMajor).toBe('100.00');
    expect(changes).toContain('80.00 → 100.00');
    spy.mockRestore();
  });
});
