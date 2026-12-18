import { describe, expect, it } from 'vitest';
import type { CartLine } from './pos-cart';
import { buildCheckoutPayload } from './pos-checkout-payload';
import type { QueuedSale } from './pos-queue';
import { priceCart } from './pos-quote';
import { buildSaleCompleteModel } from './sale-complete-model';

const INV_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const lines: CartLine[] = [{ productId: INV_ID, name: 'Panel 585W', unitPriceMinor: '3075000', itemDiscountBps: 0, qty: 2 }];
const priced = priceCart(lines);
const basePayload = buildCheckoutPayload({
  saleType: 'paid',
  lines,
  quote: priced.quote,
  tenderedMinor: 6_200_000n,
  saleDate: '2026-12-18',
  clientOfflineId: 'mobile-sale-1',
  capturedOffline: false,
});

const baseSale = {
  id: 'mobile-sale-1',
  createdAt: 1000,
  payload: basePayload,
  lines,
  totalMinor: '6150000',
  tenderedMinor: '6200000',
  customerName: 'Al-Madina Solar',
  priceListName: 'Wholesale Dealer',
  saleType: 'paid' as const,
};

describe('buildSaleCompleteModel', () => {
  it('formats an online cash sale with change due and upgrades once synced with invoiceId', () => {
    const pending: QueuedSale = { ...baseSale, status: 'pending', attempts: 0, nextAttemptAt: 1000, lastError: null };
    const beforeSync = buildSaleCompleteModel(pending, true);

    expect(beforeSync).toMatchObject({
      tone: 'ok',
      heading: 'Cash sale complete',
      total: 'PKR 61,500.00',
      subtitle: 'Syncing receipt…',
      callout: { tone: 'ok', label: 'Change due', amount: 'PKR 500.00' },
      invoiceId: null,
    });

    const synced: QueuedSale = { ...baseSale, status: 'synced', invoiceNumber: 'SI-2026-0412', invoiceId: INV_ID, syncedAt: 2000 };
    const afterSync = buildSaleCompleteModel(synced, true);

    expect(afterSync.subtitle).toBe('SI-2026-0412 · Al-Madina Solar');
    expect(afterSync.invoiceId).toBe(INV_ID);
  });

  it('formats an offline cash sale cleanly without an invoice id', () => {
    const offline: QueuedSale = { ...baseSale, tenderedMinor: '6150000', status: 'pending', attempts: 0, nextAttemptAt: 1000, lastError: null };

    expect(buildSaleCompleteModel(offline, false)).toMatchObject({
      tone: 'ok',
      heading: 'Saved offline',
      subtitle: 'Will sync automatically when back online',
      callout: null,
      invoiceId: null,
    });
  });

  it('formats a credit sale with Added to credit callout, partial cash row, and Share PDF invoiceId', () => {
    const credit: QueuedSale = {
      ...baseSale,
      saleType: 'credit',
      payload: { ...basePayload, saleType: 'credit', customerId: INV_ID },
      tenderedMinor: '2000000',
      status: 'synced',
      invoiceNumber: 'SI-2026-0413',
      invoiceId: INV_ID,
      syncedAt: 2000,
    };

    expect(buildSaleCompleteModel(credit, true)).toEqual({
      tone: 'ok',
      heading: 'Credit sale complete',
      total: 'PKR 61,500.00',
      subtitle: 'SI-2026-0413 · Al-Madina Solar',
      callout: { tone: 'warn', label: 'Added to credit', amount: 'PKR 41,500.00' },
      rows: [
        { label: 'Cash received now', value: 'PKR 20,000.00' },
        { label: 'Customer', value: 'Al-Madina Solar' },
        { label: 'Price list', value: 'Wholesale Dealer' },
      ],
      invoiceId: INV_ID,
    });
  });

  it('surfaces rejected background cash sales clearly in plain shop English', () => {
    const rejected: QueuedSale = {
      ...baseSale,
      status: 'rejected',
      reason: 'Insufficient stock in cost layers: requested 2, available 1',
      rejectedAt: 2000,
    };

    expect(buildSaleCompleteModel(rejected, true)).toMatchObject({
      tone: 'danger',
      heading: 'Sale was not posted',
      subtitle: 'Not enough stock (need 2, 1 available)',
      callout: null,
      invoiceId: null,
    });
  });
});
