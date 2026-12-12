import { describe, expect, it } from 'vitest';
import { netLineCommission, quoteLineCommission } from '../commissions';

const sale = {
  eligible: true, employeeRateBps: 200, lineTotalMinor: 12000n, taxMinor: 2000n, taxBasis: 'ex_tax',
} as const;

describe('Brand overrides', () => {
  it('distinguishes a missing rate, zero and ineligibility', () => {
    expect(quoteLineCommission(sale)).toMatchObject({ commissionMinor: 200n, commissionSource: 'salesperson' });
    expect(quoteLineCommission({ ...sale, brandRateBps: 100 })).toMatchObject({ commissionMinor: 100n });
    expect(quoteLineCommission({ ...sale, brandRateBps: 0 })).toMatchObject({ commissionMinor: 0n, commissionSource: 'brand' });
    expect(quoteLineCommission({ ...sale, brandRateBps: 100, eligible: false })).toMatchObject({ commissionSource: 'ineligible', commissionMinor: 0n });
    expect(quoteLineCommission({ ...sale, brandRateBps: 100, employeeRateBps: 0, taxBasis: 'inc_tax' }).commissionMinor).toBe(120n);
  });

  it('retains the saved rate for partial credits, allowances and complete refunds', () => {
    const line = { total: 12000n, tax: 2000n, basis: 10000n, amount: 100n, rate: 100, taxBasis: 'ex_tax' } as const;

    expect(netLineCommission(line, { credit: 0n, creditTax: 0n, allowance: 0n }).commissionMinor).toBe(100n);
    expect(netLineCommission(line, { credit: 6000n, creditTax: 1000n, allowance: 600n }).commissionMinor).toBe(45n);
    expect(netLineCommission(line, { credit: 12000n, creditTax: 2000n, allowance: 0n }).commissionMinor).toBe(0n);
  });

  it('rounds net amounts only once and keeps high precision', () => {
    const line = { ...sale, lineTotalMinor: 9007199254740993150n, taxMinor: 0n, brandRateBps: 100 };

    expect(quoteLineCommission(line).commissionMinor).toBe(90071992547409932n);
  });
});
