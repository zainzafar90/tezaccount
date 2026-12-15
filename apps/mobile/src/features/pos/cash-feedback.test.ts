import { describe, expect, it } from 'vitest';
import { cashFeedback } from './cash-feedback';

describe('checkout feedback', () => {
  it('keeps invalid cash separate from an exact payment', () => {
    expect(cashFeedback(null)).toEqual({ label: 'Enter a valid cash amount', amount: '' });
    expect(cashFeedback(0n)).toEqual({ label: 'Change due', amount: 'PKR 0.00' });
  });

  it('shows the correct direction and preserves paisa', () => {
    expect(cashFeedback(50n)).toEqual({ label: 'Short by', amount: 'PKR 0.50' });
    expect(cashFeedback(-24_050n)).toEqual({ label: 'Change due', amount: 'PKR 240.50' });
  });
});
