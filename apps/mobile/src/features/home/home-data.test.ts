import { describe, expect, it } from 'vitest';
import { queueReducer, type NewSale } from '../pos/pos-queue';
import type { InvoiceRow } from '../sales/sales-register';
import { dashboardSchema, friendlySaleError, mergePosSales, posWindow } from './home-data';

const day = { dateFrom: '2026-12-15', dateTo: '2026-12-15' };
const invoice: InvoiceRow = {
  id: 'a',
  docType: 'SI',
  customerName: 'Walk-in',
  invoiceNumber: 'INV-1',
  invoiceDate: day.dateTo,
  reference: 'POS:phone-a',
  status: 'paid',
  total: 3.2,
  balanceDue: 0,
};

function sale(id: string, saleDate = day.dateTo): NewSale {
  return {
    id, createdAt: 0, totalMinor: '320', tenderedMinor: '320', lines: [],
    payload: {
      saleDate, clientOfflineId: id, lines: [], paymentMode: 'cash', tenderedMajor: '3.20',
      acceptedQuote: { totalMinor: '320', priceListId: null, lines: [] },
    },
  };
}

describe('Home dashboard', () => {
  it('prefers minor fields and keeps nulls distinct from zero', () => {
    const kpis = {
      todaySalesCount: 0, todaySalesAmount: 0, receivablesOpen: 50, receivablesOpenMinor: '5015',
      overdueCustomersCount: null, payablesOpenBills: null, costOfSales: 100,
    };

    expect(dashboardSchema.parse({ kpis })).toEqual({
      count: 0, sales: 0n, receivables: 5015n, overdue: null, payables: null,
    });
    expect(dashboardSchema.parse({ kpis: { ...kpis, todaySalesAmount: null, receivablesOpen: null, payablesOpenBills: 150.07 } }))
      .toMatchObject({ sales: null, receivables: null, payables: 15007n });
  });
});

describe('POS history', () => {
  it('includes today in a seven-day calendar window across month boundaries', () => {
    const date = new Date('2026-12-31T19:00:00Z');

    expect(posWindow(date, false)).toEqual({ dateFrom: '2027-01-01', dateTo: '2027-01-01' });
    expect(posWindow(date, true)).toEqual({ dateFrom: '2026-12-26', dateTo: '2027-01-01' });
    expect(date.toISOString()).toBe('2026-12-31T19:00:00.000Z');
  });

  it('deduplicates a retry before the local sync acknowledgement and trusts server rows afterwards', () => {
    const queue = queueReducer([], { type: 'enqueue', sale: sale('phone-a') }, 0);
    const syncing = queueReducer(queue, { type: 'start', id: 'phone-a' }, 1);
    const synced = queueReducer(syncing, { type: 'succeeded', id: 'phone-a', invoiceNumber: 'INV-1' }, 2);
    const other = { ...invoice, id: 'b', reference: 'POS Counter Sale' };
    const remote = [invoice, other, { ...invoice, id: 'c', reference: 'DEPOSIT' }, other];

    expect(mergePosSales(queue, remote, day)).toEqual([...queue, other]);
    expect(mergePosSales(syncing, remote, day)).toEqual([...syncing, other]);
    expect(mergePosSales(synced, remote, day)).toEqual([invoice, other]);
    expect(mergePosSales(synced, undefined, day)).toEqual(synced);
    expect(mergePosSales(synced, [], day)).toEqual([]);
  });

  it('keeps unresolved sales visible across days while filtering older synced rows offline', () => {
    const queue = queueReducer([], { type: 'enqueue', sale: sale('phone-a', '2026-12-14') }, 0);
    const syncing = queueReducer(queue, { type: 'start', id: 'phone-a' }, 1);
    const rejected = queueReducer(syncing, { type: 'rejected', id: 'phone-a', reason: 'Stock' }, 2);
    const synced = queueReducer(syncing, { type: 'succeeded', id: 'phone-a', invoiceNumber: 'INV-1' }, 2);

    expect(mergePosSales(rejected, [], day)).toEqual(rejected);
    expect(mergePosSales(queue, undefined, day)).toEqual(queue);
    expect(mergePosSales(synced, undefined, day)).toEqual([]);
  });

  it('turns internal cost-layer stock rejections into plain shop English', () => {
    expect(friendlySaleError('Insufficient stock in cost layers: requested 1, available 0'))
      .toBe('Not enough stock (need 1, 0 available)');
    expect(friendlySaleError('Credit limit exceeded')).toBe('Credit limit exceeded');
  });
});
