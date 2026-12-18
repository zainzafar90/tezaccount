import { describe, expect, it } from 'vitest';
import { cashFeedback, creditSaleToastMessage, unavailablePricingMessage } from './cash-feedback';

describe('checkout feedback', () => {
  it('keeps invalid cash separate from an exact payment', () => {
    expect(cashFeedback(null)).toEqual({ label: 'Enter a valid cash amount', amount: '' });
    expect(cashFeedback(0n)).toEqual({ label: 'Change due', amount: 'PKR 0.00' });
  });

  it('shows the correct direction and preserves paisa', () => {
    expect(cashFeedback(50n)).toEqual({ label: 'Short by', amount: 'PKR 0.50' });
    expect(cashFeedback(-24_050n)).toEqual({ label: 'Change due', amount: 'PKR 240.50' });
  });

  it('formats credit sale confirmation messages with optional invoice number', () => {
    expect(creditSaleToastMessage('SI-2026-0412')).toBe('Credit sale SI-2026-0412 posted');
    expect(creditSaleToastMessage('  ')).toBe('Credit sale posted');
    expect(creditSaleToastMessage(undefined)).toBe('Credit sale posted');
  });

  it('explains online and offline pricing unavailability cleanly', () => {
    expect(unavailablePricingMessage(true, false)).toContain('Retry');
    expect(unavailablePricingMessage(false, true)).toContain('Standard');
    expect(unavailablePricingMessage(false, false)).toContain('Walk-in');
  });
});
