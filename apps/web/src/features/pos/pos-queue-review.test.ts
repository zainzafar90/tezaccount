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

  it('strips policy-rejected custom overrides and reports cash tender shortfall without silent mutation', async () => {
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
    const { revised, changes, tenderShortfall } = await repriceQueuedOrder(queued);

    expect(revised.summaryTotal).toBe(100);
    expect(revised.payload.lines[0]?.unitPriceMajor).toBeUndefined();
    expect(revised.payload.tenderedMajor).toBe('80.00');
    expect(tenderShortfall).toEqual({
      paymentMode: 'cash',
      currentMajor: '80.00',
      requiredMajor: '100.00',
    });
    expect(changes).toContain('80.00 → 100.00');
    spy.mockRestore();
  });

  it('flags non-cash shortfall even when tenderedMajor was omitted, strips rejected discounts, and clamps excess flat discounts', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices')
      .mockResolvedValueOnce({
        priceListId: null,
        priceListName: null,
        prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 0 } },
      })
      .mockResolvedValueOnce({
        priceListId: null,
        priceListName: null,
        prices: { p1: { unitPriceMinor: '5000', defaultDiscountBps: 0 } },
      });
    const cardOrder: QueuedPosOrder = {
      clientOfflineId: 'off-3',
      branchId: null,
      queuedAt: '2026-12-13T00:00:00Z',
      summaryTotal: 80,
      stripDiscountOnReview: true,
      payload: {
        saleDate: '2026-12-13',
        paymentMode: 'card',
        discountType: 'amount',
        discountValue: 20,
        clientOfflineId: 'off-3',
        acceptedQuote: {
          priceListId: null,
          totalMinor: '8000',
          lines: [{ productId: 'p1', unitPriceMinor: '10000', discountMinor: '2000', lineTotalMinor: '8000' }],
        },
        lines: [{ productId: 'p1', qty: 1, taxRatePct: 0 }],
      },
    };
    const cardResult = await repriceQueuedOrder(cardOrder);

    expect(cardResult.revised.payload.discountType).toBeUndefined();
    expect(cardResult.revised.payload.discountValue).toBeUndefined();
    expect(cardResult.revised.payload.tenderedMajor).toBeUndefined();
    expect(cardResult.tenderShortfall).toEqual({
      paymentMode: 'card',
      currentMajor: '80.00',
      requiredMajor: '100.00',
    });

    const clampOrder: QueuedPosOrder = {
      clientOfflineId: 'off-4',
      branchId: null,
      queuedAt: '2026-12-13T00:00:00Z',
      summaryTotal: 20,
      payload: {
        saleDate: '2026-12-13',
        paymentMode: 'cash',
        discountType: 'amount',
        discountValue: 80,
        clientOfflineId: 'off-4',
        lines: [{ productId: 'p1', qty: 1, taxRatePct: 0 }],
      },
    };
    const clampResult = await repriceQueuedOrder(clampOrder);

    expect(clampResult.revised.summaryTotal).toBe(0);
    expect(clampResult.revised.payload.discountType).toBe('amount');
    expect(clampResult.revised.payload.discountValue).toBe(50);
    expect(clampResult.zeroTotalBlocked).toBe(true);
    spy.mockRestore();
  });

  it('reconstructs omitted blank cash tender on price rise and preserves original tender on price drop', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices')
      .mockResolvedValueOnce({
        priceListId: null,
        priceListName: null,
        prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 0 } },
      })
      .mockResolvedValueOnce({
        priceListId: null,
        priceListName: null,
        prices: { p1: { unitPriceMinor: '6000', defaultDiscountBps: 0 } },
      });
    const blankCashRise: QueuedPosOrder = {
      clientOfflineId: 'off-5',
      branchId: null,
      queuedAt: '2026-12-13T00:00:00Z',
      summaryTotal: 80,
      payload: {
        saleDate: '2026-12-13',
        paymentMode: 'cash',
        clientOfflineId: 'off-5',
        acceptedQuote: {
          priceListId: null,
          totalMinor: '8000',
          lines: [{ productId: 'p1', unitPriceMinor: '8000', discountMinor: '0', lineTotalMinor: '8000' }],
        },
        lines: [{ productId: 'p1', qty: 1, taxRatePct: 0 }],
      },
    };
    const riseRes = await repriceQueuedOrder(blankCashRise);

    expect(riseRes.tenderShortfall).toEqual({
      paymentMode: 'cash',
      currentMajor: '80.00',
      requiredMajor: '100.00',
    });
    expect(riseRes.revised.payload.tenderedMajor).toBeUndefined();

    const dropRes = await repriceQueuedOrder(blankCashRise);

    expect(dropRes.tenderShortfall).toBeNull();
    expect(dropRes.revised.payload.tenderedMajor).toBe('80.00');
    spy.mockRestore();
  });
});
