import { describe, expect, it, vi } from 'vitest';
import type { QueuedPosOrder } from './pos-offline-queue';
import { repriceQueuedOrder } from './pos-queue-review';

vi.mock('./pos.api', () => ({
  fetchPosCustomerPrices: vi.fn(async () => ({
    priceListId: 'tier',
    priceListName: 'Dealer',
    prices: {
      p: { name: 'Panel', unitPriceMinor: '90000', defaultDiscountBps: 1000 },
      s: { name: 'Screen Fitting', unitPriceMinor: '50000', defaultDiscountBps: 0 },
    },
  })),
}));

const order: QueuedPosOrder = {
  clientOfflineId: 'pos-1',
  queuedAt: '2026-12-09T10:00:00.000Z',
  summaryTotal: 1940,
  payload: {
    saleDate: '2026-12-09', paymentMode: 'cash', clientOfflineId: 'pos-1', priceListId: 'tier',
    lines: [
      { productId: 'p', qty: 2, taxRatePct: 0, unitPriceMinor: '80000' },
      { productId: 's', qty: 1, taxRatePct: 0 },
    ],
  },
};

describe('repriceQueuedOrder', () => {
  it('keeps Rapid Entry manual rates while refreshing list prices and discounts', async () => {
    const { revised, changes } = await repriceQueuedOrder(order);

    expect(revised.payload.acceptedQuote).toEqual({
      priceListId: 'tier', totalMinor: '194000',
      lines: [
        { productId: 'p', unitPriceMinor: '80000', discountMinor: '16000', lineTotalMinor: '144000' },
        { productId: 's', unitPriceMinor: '50000', discountMinor: '0', lineTotalMinor: '50000' },
      ],
    });
    expect(revised.payload.lines).toEqual(order.payload.lines);
    expect(revised.summaryTotal).toBe(1940);
    expect(changes).toContain('Panel × 2    1440.00');
  });
});
