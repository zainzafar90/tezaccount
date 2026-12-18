import { describe, expect, it } from 'vitest';
import type { CartLine } from './pos-cart';
import { buildCheckoutPayload } from './pos-checkout-payload';
import { backoffMs, dueSales, InvalidQueueTransitionError, queuedSaleSchema, queueReducer, unsyncedCount, type NewSale, type QueuedSale } from './pos-queue';
import { priceCart } from './pos-quote';

const lines: CartLine[] = [{ productId: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'LED Bulb', unitPriceMinor: '45000', itemDiscountBps: 0, qty: 1 }];

function sale(id: string, createdAt = 1): NewSale {
  const payload = buildCheckoutPayload({ lines, quote: priceCart(lines).quote, tenderedMinor: 45_000n, saleDate: '2026-12-15', clientOfflineId: id, capturedOffline: true });

  return { id, createdAt, payload, lines, totalMinor: '45000', tenderedMinor: '45000' };
}

function enqueue(...ids: string[]): QueuedSale[] {
  return ids.reduce<QueuedSale[]>((sales, id, index) => queueReducer(sales, { type: 'enqueue', sale: sale(id, index) }, 0), []);
}

describe('queueReducer', () => {
  it('moves a sale from pending to syncing to synced', () => {
    let sales = enqueue('sale-a');

    sales = queueReducer(sales, { type: 'start', id: 'sale-a' }, 10);
    sales = queueReducer(sales, { type: 'succeeded', id: 'sale-a', invoiceNumber: 'POS-0042' }, 20);
    expect(sales[0]).toMatchObject({ status: 'synced', invoiceNumber: 'POS-0042', syncedAt: 20 });
    expect(unsyncedCount(sales)).toBe(0);
  });

  it('backs off retries and only lists due sales', () => {
    let sales = enqueue('sale-a', 'sale-b');

    sales = queueReducer(sales, { type: 'start', id: 'sale-a' }, 0);
    sales = queueReducer(sales, { type: 'retry', id: 'sale-a', error: 'Network down' }, 1_000);
    expect(sales.find((s) => s.id === 'sale-a')).toMatchObject({ status: 'pending', attempts: 1, nextAttemptAt: 6_000, lastError: 'Network down' });
    expect(dueSales(sales, 1_000).map((s) => s.id)).toEqual(['sale-b']);
    expect(dueSales(sales, 6_000).map((s) => s.id)).toEqual(['sale-a', 'sale-b']);
  });

  it('caps backoff at five minutes', () => {
    expect([backoffMs(1), backoffMs(2), backoffMs(20)]).toEqual([5_000, 10_000, 300_000]);
  });

  it('keeps rejected sales until dismissed', () => {
    let sales = enqueue('sale-a');

    sales = queueReducer(sales, { type: 'start', id: 'sale-a' }, 0);
    sales = queueReducer(sales, { type: 'rejected', id: 'sale-a', reason: 'Not enough stock' }, 5);
    expect(sales[0]).toMatchObject({ status: 'rejected', reason: 'Not enough stock' });
    expect(queueReducer(sales, { type: 'dismiss', id: 'sale-a' }, 6)).toEqual([]);
  });

  it('recovers sales that were syncing when the app died', () => {
    const sales = queueReducer(queueReducer(enqueue('sale-a'), { type: 'start', id: 'sale-a' }, 0), { type: 'recover' }, 50);

    expect(sales[0]).toMatchObject({ status: 'pending', attempts: 1, nextAttemptAt: 50 });
  });

  it('prunes old synced sales but never pending ones', () => {
    let sales = enqueue('sale-a', 'sale-b', 'sale-c');

    for (const id of ['sale-a', 'sale-b']) {
      sales = queueReducer(queueReducer(sales, { type: 'start', id }, 0), { type: 'succeeded', id, invoiceNumber: id }, 0);
    }

    expect(queueReducer(sales, { type: 'prune', keepSynced: 1 }, 0).map((s) => s.id).sort()).toEqual(['sale-b', 'sale-c']);
  });

  it('records online synced credit sales directly and preserves metadata', () => {
    const creditSale: NewSale = { ...sale('sale-credit', 5), customerName: 'Noori Lab', priceListName: 'Wholesale', saleType: 'credit' };
    const sales = queueReducer([], { type: 'record_synced', sale: creditSale, invoiceNumber: 'SI-0099' }, 99);

    expect(sales[0]).toMatchObject({
      status: 'synced',
      invoiceNumber: 'SI-0099',
      syncedAt: 99,
      customerName: 'Noori Lab',
      priceListName: 'Wholesale',
      saleType: 'credit',
    });
    expect(unsyncedCount(sales)).toBe(0);
    expect(() => queueReducer(sales, { type: 'record_synced', sale: creditSale, invoiceNumber: 'SI-0100' }, 100)).toThrow(InvalidQueueTransitionError);
  });

  it('throws on invalid transitions and duplicates', () => {
    const sales = enqueue('sale-a');

    expect(() => queueReducer(sales, { type: 'succeeded', id: 'sale-a', invoiceNumber: 'X' }, 0)).toThrow(InvalidQueueTransitionError);
    expect(() => queueReducer(sales, { type: 'dismiss', id: 'sale-a' }, 0)).toThrow('Cannot dismiss a pending sale');
    expect(() => queueReducer(sales, { type: 'start', id: 'missing' }, 0)).toThrow(InvalidQueueTransitionError);
    expect(() => queueReducer(sales, { type: 'enqueue', sale: sale('sale-a') }, 0)).toThrow(InvalidQueueTransitionError);
  });
});

describe('queuedSaleSchema', () => {
  it('round-trips stored sales and rejects tampered payloads', () => {
    const [stored] = JSON.parse(JSON.stringify(enqueue('sale-a'))) as unknown[];

    expect(queuedSaleSchema.safeParse(stored).success).toBe(true);
    expect(queuedSaleSchema.safeParse({ ...(stored as object), payload: { lines: [] } }).success).toBe(false);
  });
});
