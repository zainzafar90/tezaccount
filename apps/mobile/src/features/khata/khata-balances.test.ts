import { describe, expect, it } from 'vitest';
import { customerBalances } from './khata-balances';

function overview(youWillGet: number, balances: number[]) {
  return {
    summary: { youWillGet, cashCollected: 0 },
    customers: balances.map((openReceivable, index) => ({ id: String(index), businessName: 'Customer', phone: '', openReceivable })),
  };
}

describe('customer balance display', () => {
  it('keeps the supplied net and shows both directions without settled customers', () => {
    const input = overview(105.25, [-20, 25.25, 100, 0]);
    const display = customerBalances(input);

    expect(display).toMatchObject({ label: 'Customers owe you', credit: false, amount: 'PKR 105.25', mixed: true });
    expect(display.customers.map(({ amount, credit }) => [amount, credit])).toEqual([[10_000n, false], [2_525n, false], [2_000n, true]]);
    expect(input.customers[0]?.openReceivable).toBe(-20);
  });

  it('labels net customer credit and puts larger credits first', () => {
    const display = customerBalances(overview(-100.50, [-0.50, -100]));

    expect(display).toMatchObject({ label: 'You owe customers', credit: true, amount: 'PKR 100.50', mixed: false });
    expect(display.customers.map((c) => c.id)).toEqual(['1', '0']);
  });

  it('distinguishes offsetting balances from all settled', () => {
    expect(customerBalances(overview(0, [25, -25]))).toMatchObject({ label: 'Net customer balance', mixed: true });
    expect(customerBalances(overview(0, [0])).customers).toEqual([]);
  });
});
