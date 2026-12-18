import { describe, expect, it } from 'vitest';
import { ApiError } from '../../core/api-error';
import type { CartLine } from './pos-cart';
import { buildCheckoutPayload, type PosCheckoutPayload } from './pos-checkout-payload';
import { queueReducer, type QueueEvent, type QueuedSale } from './pos-queue';
import { priceCart } from './pos-quote';
import { classifyCheckoutFailure, flushQueue, postFlushInvalidations } from './pos-sync';

const lines: CartLine[] = [{ productId: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'LED Bulb', unitPriceMinor: '45000', itemDiscountBps: 0, qty: 1 }];

function queueOf(ids: string[]): QueuedSale[] {
  return ids.reduce<QueuedSale[]>((sales, id, index) => {
    const payload = buildCheckoutPayload({ lines, quote: priceCart(lines).quote, tenderedMinor: 45_000n, saleDate: '2026-12-15', clientOfflineId: id, capturedOffline: true });

    return queueReducer(sales, { type: 'enqueue', sale: { id, createdAt: index, payload, lines, totalMinor: '45000', tenderedMinor: '45000' } }, 0);
  }, []);
}

function harness(ids: string[], submit: (payload: PosCheckoutPayload) => Promise<{ invoiceNumber: string }>) {
  let sales = queueOf(ids);
  const deps = {
    getSales: () => sales,
    dispatch: (event: QueueEvent) => {
      sales = queueReducer(sales, event, 100);
    },
    submit,
    now: () => 100,
  };

  return { deps, sales: () => sales };
}

describe('classifyCheckoutFailure', () => {
  it('rejects only errors the server proved are final', () => {
    expect(classifyCheckoutFailure(new ApiError('Stock', { status: 409, kind: 'http', apiCode: 'INSUFFICIENT_STOCK' }))).toBe('reject');
    expect(classifyCheckoutFailure(new ApiError('Credit', { status: 409, kind: 'http', apiCode: 'CREDIT_REQUIRES_CUSTOMER' }))).toBe('reject');
    expect(classifyCheckoutFailure(new ApiError('Disabled', { status: 409, kind: 'http', apiCode: 'POS_CREDIT_DISABLED' }))).toBe('reject');
    expect(classifyCheckoutFailure(new ApiError('Archived', { status: 409, kind: 'http', apiCode: 'ARCHIVED_PRICE_LIST' }))).toBe('reject');
    expect(classifyCheckoutFailure(new ApiError('Bad', { status: 400, kind: 'http' }))).toBe('reject');
    expect(classifyCheckoutFailure(new ApiError('Changed', { status: 412, kind: 'http' }))).toBe('reject');
  });

  it('keeps ambiguous retries protected against pre-idempotency 403s while still rejecting proven post-idempotency errors', () => {
    expect(classifyCheckoutFailure(new ApiError('Denied', { status: 403, kind: 'http' }), false)).toBe('reject');
    expect(classifyCheckoutFailure(new ApiError('Denied', { status: 403, kind: 'http' }), true)).toBe('retry');
    expect(classifyCheckoutFailure(new ApiError('Bad', { status: 400, kind: 'http' }), true)).toBe('retry');
    expect(classifyCheckoutFailure(new ApiError('Changed', { status: 412, kind: 'http' }), true)).toBe('reject');
    expect(classifyCheckoutFailure(new ApiError('Limit', { status: 400, kind: 'http', apiCode: 'CREDIT_LIMIT_EXCEEDED' }), true)).toBe('reject');
  });

  it('retries anything that might still succeed', () => {
    expect(classifyCheckoutFailure(new ApiError('Busy', { status: 409, kind: 'http', apiCode: 'IDEMPOTENCY_IN_PROGRESS' }))).toBe('retry');
    expect(classifyCheckoutFailure(new ApiError('Down', { status: 503, kind: 'http' }))).toBe('retry');
    expect(classifyCheckoutFailure(new ApiError('Slow', { status: 0, kind: 'timeout' }))).toBe('retry');
    expect(classifyCheckoutFailure(new TypeError('Network request failed'))).toBe('retry');
    expect(classifyCheckoutFailure(new ApiError('Expired', { status: 401, kind: 'http' }))).toBe('signed_out');
  });
});

describe('flushQueue', () => {
  it('syncs oldest first and sends the clientOfflineId as the retry key', async () => {
    const sent: string[] = [];
    const { deps, sales } = harness(['sale-a', 'sale-b'], async (payload) => {
      sent.push(payload.clientOfflineId);

      return { invoiceNumber: `INV-${payload.clientOfflineId}` };
    });

    expect(await flushQueue(deps)).toEqual({ synced: 2, rejected: 0, stoppedBy: 'done' });
    expect(sent).toEqual(['sale-a', 'sale-b']);
    expect(sales().every((s) => s.status === 'synced')).toBe(true);
  });

  it('stops at the first network failure so order is kept', async () => {
    const { deps, sales } = harness(['sale-a', 'sale-b'], async () => {
      throw new ApiError('Offline', { status: 0, kind: 'network' });
    });

    expect(await flushQueue(deps)).toEqual({ synced: 0, rejected: 0, stoppedBy: 'offline' });
    expect(sales().map((s) => [s.id, s.status])).toEqual([['sale-b', 'pending'], ['sale-a', 'pending']]);
  });

  it('parks a rejected sale and keeps going', async () => {
    const { deps, sales } = harness(['sale-a', 'sale-b'], async (payload) => {
      if (payload.clientOfflineId === 'sale-a') {
        throw new ApiError('Not enough stock', { status: 409, kind: 'http', apiCode: 'INSUFFICIENT_STOCK' });
      }

      return { invoiceNumber: 'INV-2' };
    });

    expect(await flushQueue(deps)).toEqual({ synced: 1, rejected: 1, stoppedBy: 'done' });
    expect(sales().find((s) => s.id === 'sale-a')).toMatchObject({ status: 'rejected', reason: 'Not enough stock' });
  });

  it('refreshes catalog and sales after synced cash sales, and catalog after rejections', () => {
    expect(postFlushInvalidations({ synced: 1, rejected: 0, stoppedBy: 'done' })).toEqual({ catalog: true, sales: true });
    expect(postFlushInvalidations({ synced: 0, rejected: 1, stoppedBy: 'done' })).toEqual({ catalog: true, sales: false });
    expect(postFlushInvalidations({ synced: 0, rejected: 0, stoppedBy: 'offline' })).toEqual({ catalog: false, sales: false });
  });
});
