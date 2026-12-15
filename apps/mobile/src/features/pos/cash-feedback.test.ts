import { describe, expect, it } from 'vitest';
import { cashFeedback } from './cash-feedback';

describe('checkout feedback', () => {
  it('keeps invalid cash separate from an exact payment', () => {
    expect(cashFeedback(null)).toEqual({ label: 'Enter a valid cash amount', amount: '' });
    expect(cashFeedback(0n)).toEqual({ label: 'Change due', amount: 'Rs 0' });
  });

  it('shows the correct direction and preserves paisa', () => {
    expect(cashFeedback(50n)).toEqual({ label: 'Short by', amount: 'Rs 0.50' });
    expect(cashFeedback(-24_050n)).toEqual({ label: 'Change due', amount: 'Rs 240.50' });
  });
});
