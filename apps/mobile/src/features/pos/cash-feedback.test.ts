import { describe, expect, it } from 'vitest';
import { cashFeedback, cashSaleToastMessage, creditSaleToastMessage } from './cash-feedback';

describe('checkout feedback', () => {
  it('keeps invalid cash separate from an exact payment', () => {
    expect(cashFeedback(null)).toEqual({ label: 'Enter a valid cash amount', amount: '' });
    expect(cashFeedback(0n)).toEqual({ label: 'Change due', amount: 'PKR 0.00' });
  });

  it('shows the correct direction and preserves paisa', () => {
    expect(cashFeedback(50n)).toEqual({ label: 'Short by', amount: 'PKR 0.50' });
    expect(cashFeedback(-24_050n)).toEqual({ label: 'Change due', amount: 'PKR 240.50' });
  });

  it('formats cash sale confirmation messages with change and offline state', () => {
    expect(cashSaleToastMessage({ totalMinor: 6_150_000n, tenderedMinor: 6_150_000n, online: true }))
      .toBe('Cash sale PKR 61,500.00 saved');
    expect(cashSaleToastMessage({ totalMinor: 6_150_000n, tenderedMinor: 6_200_000n, online: true }))
      .toBe('Cash sale PKR 61,500.00 saved · Change PKR 500.00');
    expect(cashSaleToastMessage({ totalMinor: 6_150_000n, tenderedMinor: 6_200_000n, online: false }))
      .toBe('Saved offline (PKR 61,500.00). Will sync when online.');
  });

  it('formats credit sale confirmation messages with optional invoice number', () => {
    expect(creditSaleToastMessage('SI-2026-0412')).toBe('Credit sale SI-2026-0412 posted');
    expect(creditSaleToastMessage('  ')).toBe('Credit sale posted');
    expect(creditSaleToastMessage(undefined)).toBe('Credit sale posted');
  });
});
