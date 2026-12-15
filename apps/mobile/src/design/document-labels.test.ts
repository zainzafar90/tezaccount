import { describe, expect, it } from 'vitest';
import { documentStatusLabel, paymentModeLabel } from './document-labels';

describe('documentStatusLabel', () => {
  it('maps known statuses to shop-friendly words', () => {
    expect(documentStatusLabel('partially_paid')).toBe('Partly paid');
    expect(documentStatusLabel('voided')).toBe('Voided');
    expect(documentStatusLabel('paid')).toBe('Paid');
  });

  it('sentence-cases unknown statuses', () => {
    expect(documentStatusLabel('on_hold')).toBe('On hold');
  });
});

describe('paymentModeLabel', () => {
  it('maps known payment modes', () => {
    expect(paymentModeLabel('bank_transfer')).toBe('Bank transfer');
    expect(paymentModeLabel('cash')).toBe('Cash');
    expect(paymentModeLabel('pdc')).toBe('Post-dated cheque');
  });

  it('sentence-cases unknown modes', () => {
    expect(paymentModeLabel('crypto_wallet')).toBe('Crypto wallet');
  });
});
