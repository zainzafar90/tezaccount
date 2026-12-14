import { describe, expect, it, vi } from 'vitest';
import { ApiHttpError } from '../../app/http-client';
import * as posApi from './pos.api';
import type { QueuedPosOrder } from './pos-offline-queue';
import { confirmAndRepriceQueuedOrder } from './pos-queue-confirm';
import { repriceQueuedOrder } from './pos-queue-reprice';
import { classifyPosSyncError } from './pos-queue-review';

function makeOrder(
  id: string,
  payload: Partial<QueuedPosOrder['payload']> & Pick<QueuedPosOrder['payload'], 'lines'>,
  extra: Partial<QueuedPosOrder> = {}
): QueuedPosOrder {
  return {
    clientOfflineId: id,
    branchId: null,
    queuedAt: '2026-12-13T00:00:00Z',
    summaryTotal: 80,
    ...extra,
    payload: {
      saleDate: '2026-12-13',
      paymentMode: 'cash',
      clientOfflineId: id,
      ...payload,
    },
  };
}

describe('repriceQueuedOrder', () => {
  it('preserves custom unit rates, merges Customer discounts, and keeps product names', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices').mockResolvedValueOnce({
      priceListId: null,
      priceListName: null,
      prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 1000, name: 'USB-C Cable' } as { unitPriceMinor: string; defaultDiscountBps: number } },
    });
    const queued = makeOrder('off-1', {
      customerId: 'c1',
      lines: [{ productId: 'p1', qty: 1, unitPriceMajor: '80', taxRatePct: 0 }],
      acceptedQuote: {
        priceListId: null, totalMinor: '8000',
        lines: [{ productId: 'p1', unitPriceMinor: '8000', discountMinor: '0', lineTotalMinor: '8000' }],
      },
    });
    const { revised, changes } = await repriceQueuedOrder(queued);

    expect(revised.summaryTotal).toBe(72);
    expect(changes).toContain('USB-C Cable');
    expect(revised.payload.acceptedQuote?.totalMinor).toBe('7200');
    expect(revised.payload.acceptedQuote?.lines[0]).toMatchObject({ unitPriceMinor: '8000', discountMinor: '800', lineTotalMinor: '7200' });
    spy.mockRestore();
  });

  it('strips policy-rejected overrides and reports cash shortfall without silent mutation', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices').mockResolvedValueOnce({
      priceListId: null, priceListName: null, prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 0 } },
    });
    const queued = makeOrder('off-2', {
      tenderedMajor: '80.00',
      lines: [{ productId: 'p1', qty: 1, unitPriceMajor: '80', taxRatePct: 0 }],
    }, { stripOverridesOnReview: true });
    const { revised, changes, tenderShortfall } = await repriceQueuedOrder(queued);

    expect(revised.summaryTotal).toBe(100);
    expect(revised.payload.lines[0]?.unitPriceMajor).toBeUndefined();
    expect(revised.payload.tenderedMajor).toBe('80.00');
    expect(tenderShortfall).toEqual({ paymentMode: 'cash', currentMajor: '80.00', requiredMajor: '100.00' });
    expect(changes).toContain('80.00 → 100.00');
    spy.mockRestore();
  });

  it('flags non-cash shortfall on omitted tender, strips rejected discounts, and blocks zero-total clamp', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices')
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 0 } } })
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { p1: { unitPriceMinor: '5000', defaultDiscountBps: 0 } } });
    const cardOrder = makeOrder('off-3', {
      paymentMode: 'card', discountType: 'amount', discountValue: 20,
      acceptedQuote: { priceListId: null, totalMinor: '8000', lines: [{ productId: 'p1', unitPriceMinor: '10000', discountMinor: '2000', lineTotalMinor: '8000' }] },
      lines: [{ productId: 'p1', qty: 1, taxRatePct: 0 }],
    }, { stripDiscountOnReview: true });
    const cardRes = await repriceQueuedOrder(cardOrder);

    expect(cardRes.revised.payload.discountType).toBeUndefined();
    expect(cardRes.revised.payload.discountValue).toBeUndefined();
    expect(cardRes.tenderShortfall).toEqual({ paymentMode: 'card', currentMajor: '80.00', requiredMajor: '100.00' });

    const clampOrder = makeOrder('off-4', {
      discountType: 'amount', discountValue: 80, lines: [{ productId: 'p1', qty: 1, taxRatePct: 0 }],
    }, { summaryTotal: 20 });
    const clampRes = await repriceQueuedOrder(clampOrder);

    expect(clampRes.revised.summaryTotal).toBe(0);
    expect(clampRes.revised.payload.discountValue).toBe(50);
    expect(clampRes.zeroTotalBlocked).toBe(true);
    spy.mockRestore();
  });

  it('reconciles against net till collection (ignoring returned change), tracks refunds, and routes DISCOUNT_EXCEEDS_SUBTOTAL', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices')
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { p1: { unitPriceMinor: '9000', defaultDiscountBps: 0 } } })
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { p1: { unitPriceMinor: '6000', defaultDiscountBps: 0 } } });
    const withChange = makeOrder('off-5', {
      tenderedMajor: '100.00',
      acceptedQuote: { priceListId: null, totalMinor: '8000', lines: [{ productId: 'p1', unitPriceMinor: '8000', discountMinor: '0', lineTotalMinor: '8000' }] },
      lines: [{ productId: 'p1', qty: 1, taxRatePct: 0 }],
    });
    const riseRes = await repriceQueuedOrder(withChange);

    expect(riseRes.tenderShortfall).toEqual({ paymentMode: 'cash', currentMajor: '80.00', requiredMajor: '90.00' });

    const dropRes = await repriceQueuedOrder(withChange);

    expect(dropRes.tenderShortfall).toBeNull();
    expect(dropRes.tenderRefund).toEqual({ paymentMode: 'cash', collectedMajor: '80.00', requiredMajor: '60.00', refundMajor: '20.00' });
    expect(dropRes.revised.payload.tenderedMajor).toBe('80.00');

    const excessOrder = makeOrder('off-6', { discountType: 'amount', discountValue: 80, lines: [{ productId: 'p1', qty: 1, taxRatePct: 0 }] });
    const err = new ApiHttpError('Discount exceeds subtotal', 400, undefined, undefined, 'DISCOUNT_EXCEEDS_SUBTOTAL');

    expect(classifyPosSyncError(err, excessOrder)).toEqual({
      reviewPrices: true, stripOverridesOnReview: false, stripDiscountOnReview: true,
    });
    spy.mockRestore();
  });

  it('strips both price override and discount in one pass and preserves original card collection across re-reviews', async () => {
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices')
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 0 } } })
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 0 } } })
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 0 } } });
    const cardSale = makeOrder('off-both', {
      paymentMode: 'card',
      discountType: 'pct',
      discountValue: 20,
      tenderedMajor: '100.00',
      acceptedQuote: {
        priceListId: null,
        totalMinor: '10000',
        lines: [{ productId: 'p1', unitPriceMinor: '12500', discountMinor: '2500', lineTotalMinor: '10000' }],
      },
      lines: [{ productId: 'p1', qty: 1, unitPriceMajor: '125', taxRatePct: 0 }],
    }, { summaryTotal: 100 });
    const bothErr = new ApiHttpError('Both denied', 403, undefined, undefined, 'PRICE_AND_DISCOUNT_OVERRIDE_FORBIDDEN');
    const recovery = classifyPosSyncError(bothErr, cardSale);

    expect(recovery).toEqual({ reviewPrices: true, stripOverridesOnReview: true, stripDiscountOnReview: true });

    const singlePass = await repriceQueuedOrder({ ...cardSale, ...recovery });

    expect(singlePass.revised.summaryTotal).toBe(100);
    expect(singlePass.tenderRefund).toBeNull();
    expect(singlePass.tenderShortfall).toBeNull();
    expect(singlePass.revised.originalCollectedMinor).toBe('10000');

    const step1 = await repriceQueuedOrder({ ...cardSale, stripOverridesOnReview: true });

    expect(step1.revised.summaryTotal).toBe(80);
    expect(step1.revised.originalCollectedMinor).toBe('10000');

    const step2 = await repriceQueuedOrder({ ...step1.revised, stripDiscountOnReview: true });

    expect(step2.revised.summaryTotal).toBe(100);
    expect(step2.tenderShortfall).toBeNull();
    expect(step2.tenderRefund).toBeNull();
    spy.mockRestore();
  });

  it('updates net till collection after a confirmed refund so a later price rise collects the difference instead of refunding twice', async () => {
    const prodId = '00000000-0000-4000-8000-000000000001';
    const spy = vi.spyOn(posApi, 'fetchPosCustomerPrices')
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { [prodId]: { unitPriceMinor: '8000', defaultDiscountBps: 0 } } })
      .mockResolvedValueOnce({ priceListId: null, priceListName: null, prices: { [prodId]: { unitPriceMinor: '9000', defaultDiscountBps: 0 } } });
    const origWindow = globalThis.window;

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { confirm: vi.fn(() => true) },
    });

    try {
      const queued = makeOrder('off-refund-twice', {
        paymentMode: 'cash',
        tenderedMajor: '100.00',
        acceptedQuote: {
          priceListId: null,
          totalMinor: '10000',
          lines: [{ productId: prodId, unitPriceMinor: '10000', discountMinor: '0', lineTotalMinor: '10000' }],
        },
        lines: [{ productId: prodId, qty: 1, taxRatePct: 0 }],
      }, { summaryTotal: 100 });
      const t = ((key: string) => key) as unknown as Parameters<typeof confirmAndRepriceQueuedOrder>[1];
      const afterFirst = await confirmAndRepriceQueuedOrder(queued, t);

      expect(afterFirst).not.toBeNull();
      expect(afterFirst?.originalCollectedMinor).toBe('8000');
      expect(afterFirst?.payload.tenderedMajor).toBe('80.00');

      const secondPreview = await repriceQueuedOrder(afterFirst as QueuedPosOrder);

      expect(secondPreview.tenderRefund).toBeNull();
      expect(secondPreview.tenderShortfall).toEqual({ paymentMode: 'cash', currentMajor: '80.00', requiredMajor: '90.00' });
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
      spy.mockRestore();
    }
  });
});
