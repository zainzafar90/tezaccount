import { describe, expect, it } from 'vitest';
import { defaultSettlement } from './default-settlement';
import { CASH_ACCOUNT_CODE, bankOnlyAccounts, resolvePayAccount } from './payment-method-account';
import { planSettlement } from './settlement-plan';

const base = { typedAmount: '', total: 1250.5, mode: 'cash', bank: '' };

describe('planSettlement', () => {
  it('credit leaves nothing received', () => {
    expect(planSettlement({ ...base, settlement: 'later' })).toEqual({ kind: 'none' });
    expect(planSettlement({ ...base, settlement: 'later', typedAmount: '500' })).toEqual({ kind: 'none' });
  });

  it('cash posts the full total into the cash nominal', () => {
    expect(planSettlement({ ...base, settlement: 'now' })).toEqual({
      kind: 'pay', amountMajor: '1250.50', paymentMode: 'cash', accountCode: CASH_ACCOUNT_CODE,
    });
  });

  it('cash settles the exact total without rounding to whole rupees', () => {
    expect(planSettlement({ ...base, settlement: 'now', total: 100.4 })).toMatchObject({ kind: 'pay', amountMajor: '100.40' });
  });

  it('a typed part payment overrides the full total', () => {
    expect(planSettlement({ ...base, settlement: 'now', typedAmount: '400' })).toMatchObject({ kind: 'pay', amountMajor: '400' });
  });

  it('bank without an explicit account never falls back to cash', () => {
    expect(planSettlement({ ...base, settlement: 'now', mode: 'bank_transfer' })).toEqual({ kind: 'missing-bank' });
    expect(planSettlement({ ...base, settlement: 'now', mode: 'bank_transfer', bank: '230902' })).toMatchObject({
      kind: 'pay', accountCode: '230902',
    });
  });

  it('a zero total pays nothing', () => {
    expect(planSettlement({ ...base, settlement: 'now', total: 0 })).toEqual({ kind: 'none' });
  });
});

describe('defaultSettlement', () => {
  it('is cash with no customer', () => {
    expect(defaultSettlement({ customerId: '' })).toBe('now');
  });

  it('is cash for the walk-in customer', () => {
    expect(defaultSettlement({ customerId: 'c1', customerName: 'Cash Counter Walk-In' })).toBe('now');
  });

  it('is credit for a khata customer', () => {
    expect(defaultSettlement({ customerId: 'c2', customerName: 'Al-Madina Repair Lab' })).toBe('later');
  });

  it('is credit while the name is still loading', () => {
    expect(defaultSettlement({ customerId: 'c2' })).toBe('later');
  });

  it('matches common walk-in spellings', () => {
    expect(defaultSettlement({ customerId: 'c3', customerName: 'Walkin' })).toBe('now');
    expect(defaultSettlement({ customerId: 'c4', customerName: 'Cash Sale' })).toBe('now');
  });
});

describe('resolvePayAccount', () => {
  it('maps cash to the cash account whatever bank is picked', () => {
    expect(resolvePayAccount('cash', '')).toBe(CASH_ACCOUNT_CODE);
    expect(resolvePayAccount('cash', '230902')).toBe(CASH_ACCOUNT_CODE);
  });

  it('leaves bank and cheque empty until a bank is chosen', () => {
    expect(resolvePayAccount('bank_transfer', '')).toBe('');
    expect(resolvePayAccount('cheque', '')).toBe('');
  });

  it('uses the chosen bank for bank and cheque', () => {
    expect(resolvePayAccount('bank_transfer', '230902')).toBe('230902');
    expect(resolvePayAccount('cheque', '230902')).toBe('230902');
  });
});

describe('bankOnlyAccounts', () => {
  it('drops the cash account', () => {
    const rows = [{ code: CASH_ACCOUNT_CODE }, { code: '230902' }];

    expect(bankOnlyAccounts(rows)).toEqual([{ code: '230902' }]);
  });
});
