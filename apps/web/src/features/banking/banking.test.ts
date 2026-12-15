import { describe, expect, it } from 'vitest';
import { chequeAmount, chequeDate, defaultFormat, parseFormatFile, validLayout } from './cheques/cheque-layout';
import { reconciliationAmounts, reconciliationMoney } from './bank-reconciliation-table';
import { buildInitialEntryForm, isEntryFormComplete } from './banking.types';
import { buildExpenseVoucher, canPostExpense, isExpenseAmountValid } from './quick-expense-drawer';
import { EXPENSE_HEAD_KEYS, resolveExpenseHeadOptions } from './quick-expense-heads';

const accounts = [
  { code: 'A1', name: 'Shop Rent & Utilities', category: 'expense' },
  { code: 'A2', name: 'Office Machine Maintenance', category: 'expense' },
  { code: '51C1', name: 'Cost of Goods Sold', category: 'expense' },
  { code: 'I1', name: 'Sales', category: 'income' },
];

describe('expense heads', () => {
  it('maps only heads that match a real nominal', () => {
    const options = resolveExpenseHeadOptions(accounts);
    const byValue = Object.fromEntries(options.map((o) => [o.value, o.code]));

    expect(byValue['head:rent']).toBe('A1');
    expect(byValue['head:electricity']).toBe('A1');
    expect(byValue['head:courier']).toBeUndefined();
    expect(byValue['head:tea']).toBeUndefined();
    expect(byValue['head:other']).toBeUndefined();
  });

  it('never offers a salary advance head or falls back to a general expense', () => {
    const options = resolveExpenseHeadOptions([...accounts, { code: 'S1', name: 'Salary Expense', category: 'expense' }]);

    expect(options.some((o) => o.value === 'head:salaryAdvance')).toBe(false);
    expect(EXPENSE_HEAD_KEYS).not.toContain('salaryAdvance');
  });

  it('lists every expense account outside cost of sales as an explicit pick', () => {
    const extras = resolveExpenseHeadOptions(accounts).filter((o) => o.headKey === null);

    expect(extras.map((o) => o.code)).toEqual(['A1', 'A2']);
  });

  it('offers nothing without expense nominals', () => {
    expect(resolveExpenseHeadOptions([])).toEqual([]);
  });
});

describe('quick expense form', () => {
  const draft = { amount: '1250.50', paidFromCode: 'CASH', headValue: 'head:rent', note: ' April ' };

  it('validates the amount as a positive decimal', () => {
    expect(['1250.50', '10', '0.5'].every(isExpenseAmountValid)).toBe(true);
    expect(['', '0', '-5', '1e3', '1.234', 'abc'].some(isExpenseAmountValid)).toBe(false);
  });

  it('needs an amount, a paid-from account and an expense head', () => {
    expect(canPostExpense(draft, 'A1')).toBe(true);
    expect(canPostExpense(draft, null)).toBe(false);
    expect(canPostExpense({ ...draft, paidFromCode: '' }, 'A1')).toBe(false);
  });

  it('builds an EP voucher with the head and note in the memo', () => {
    expect(buildExpenseVoucher({ draft, offsetCode: 'A1', headLabel: 'Rent', today: '2026-12-09' })).toEqual({
      docType: 'EP',
      voucherDate: '2026-12-09',
      bankAccountCode: 'CASH',
      offsetAccountCode: 'A1',
      amountMajor: '1250.50',
      memo: 'Rent: April',
    });
  });
});

describe('banking entry form', () => {
  it('starts with no party or account chosen', () => {
    const form = buildInitialEntryForm({ today: '2026-12-09' });

    expect([form.customerId, form.supplierId, form.fromCode, form.toCode, form.offsetCode]).toEqual(['', '', '', '', '']);
  });

  it('contra needs both parties and an amount', () => {
    const base = { ...buildInitialEntryForm({ today: '2026-12-09' }), amount: '10' };

    expect(isEntryFormComplete('contra', base)).toBe(false);
    expect(isEntryFormComplete('contra', { ...base, customerId: 'c', supplierId: 's' })).toBe(true);
  });

  it('transfer rejects the same account on both sides', () => {
    const base = { ...buildInitialEntryForm({ today: '2026-12-09' }), amount: '10', fromCode: 'A', toCode: 'A' };

    expect(isEntryFormComplete('transfer', base)).toBe(false);
    expect(isEntryFormComplete('transfer', { ...base, toCode: 'B' })).toBe(true);
  });

  it('expense needs a bank and a category', () => {
    const base = { ...buildInitialEntryForm({ today: '2026-12-09' }), amount: '10', fromCode: 'A' };

    expect(isEntryFormComplete('expense', base)).toBe(false);
    expect(isEntryFormComplete('expense', { ...base, offsetCode: 'X' })).toBe(true);
  });
});

it('compares statement amounts exactly at account precision', () => {
  const selected = [{ netMinor: '10000' }, { netMinor: '-20001' }];

  expect(reconciliationAmounts('10000', selected, '-0.001', 3)).toEqual({ balance: -1n, cleared: -1n, difference: 0n });
  expect(reconciliationAmounts('10000', selected, '-0.001', 2).balance).toBeNull();
  expect(reconciliationAmounts('0', [], '', 2).difference).toBeNull();
  expect(reconciliationAmounts('9007199254740992', [], '90071992547409.93', 2).difference).toBe(1n);
  expect(reconciliationMoney(-1n, 'KWD', 3)).toBe('KWD -0.001');
  expect(reconciliationMoney(123n, 'JPY', 0)).toBe('JPY 123');
});

describe('PKR cheque layout', () => {
  it('keeps paisa and full rupees exact beyond the safe integer range', () => {
    expect(chequeAmount('1', true)).toEqual({ amount: '**0.01**', words: 'Zero Rupees and One Paisa Only' });
    expect(chequeAmount('100', false)).toEqual({ amount: '1.00', words: 'One Rupee Only' });
    expect(chequeAmount('1234567', false)).toEqual({
      amount: '12,345.67', words: 'Twelve Thousand Three Hundred Forty Five Rupees and Sixty Seven Paise Only',
    });
    expect(chequeAmount('9007199254740993', false).amount).toBe('90,071,992,547,409.93');
    expect(() => chequeAmount('0', true)).toThrow();
    expect(() => chequeAmount('-1', true)).toThrow();
  });

  it('imports only layout fields, rejecting malformed or unusable formats', () => {
    const layout = { ...defaultFormat, name: 'Office' };

    expect(parseFormatFile(JSON.stringify({ ...layout, cheque: 'private', scan: 'private' }))).toEqual(layout);
    expect(parseFormatFile(JSON.stringify({ ...layout, width: 145 }))).toBeNull();
    expect(parseFormatFile(JSON.stringify(defaultFormat))).toBeNull();
    expect(parseFormatFile('{')).toBeNull();
  });

  it('formats the exact cheque date without timezone conversions', () => {
    expect(chequeDate('2026-01-02', 'boxed')).toBe('02012026');
    expect(chequeDate('2026-01-02', 'slash')).toBe('02/01/2026');
    expect(chequeDate('2026-01-02', 'dash')).toBe('02-01-2026');
  });

  it('rejects fields outside the physical leaf or invalid calibrations', () => {
    const { fields } = defaultFormat;

    expect(validLayout(defaultFormat)).toBe(true);
    expect(validLayout({ ...defaultFormat, fields: { ...fields, payee: { ...fields.payee, enabled: false } } })).toBe(false);
    expect(validLayout({ ...defaultFormat, pitch: 7 })).toBe(false);
    expect(validLayout({ ...defaultFormat, width: 150 })).toBe(false);
    expect(validLayout({ ...defaultFormat, height: Number.NaN })).toBe(false);
    expect(validLayout({ ...defaultFormat, offsetY: -20 })).toBe(false);
  });
});
