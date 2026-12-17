import { describe, expect, it } from 'vitest';
import { toMinor } from '@tezaccount/shared';
import type { InvoiceView } from './khata.types';
import { buildReceivePlan, invalidInvoicePicks, openDivisionBalances, sumOpenMinor } from './receive-payment-plan';
import { resolveDivisionAutoFill } from './receive-payment-division';
import { buildReceiveRequest, isReceiveReady, type ReceiveFormValues } from './receive-payment-request';

function makeBill(id: string, date: string, slices: Array<{ id: string; name: string; rank: number; remaining: number }>): InvoiceView {
  const total = slices.reduce((sum, slice) => sum + slice.remaining, 0);

  return {
    id, invoiceNumber: id.toUpperCase(), invoiceDate: date, dueDate: date,
    total, paid: 0, credited: 0, balanceDue: total, status: 'approved', fiscalStatus: 'disabled', lines: [],
    unitSlices: slices.map((slice) => ({
      businessUnitId: slice.id, businessUnitName: slice.name, priorityRank: slice.rank,
      original: slice.remaining, credited: 0, paid: 0, remaining: slice.remaining,
    })),
  };
}

const invOld = makeBill('inv-old', '2026-12-01', [
  { id: 'u-bat', name: 'Batteries, Flex & Parts', rank: 1, remaining: 5000 },
  { id: 'u-pan', name: 'Panels & Displays', rank: 2, remaining: 8000 },
]);
const invNew = makeBill('inv-new', '2026-12-10', [
  { id: 'u-bat', name: 'Batteries, Flex & Parts', rank: 1, remaining: 2000 },
  { id: 'u-pan', name: 'Panels & Displays', rank: 2, remaining: 4000 },
]);
const baseValues: ReceiveFormValues = {
  customerId: 'cust-1', paymentDate: '2026-12-16', amount: '5000', wht: '', method: 'cash',
  bankCode: '', chequeNo: '', chequeBank: '', chequeDate: '', notes: '', splitMode: 'pro_rata', businessUnitId: 'u-pan',
};

describe('Single-division receipt planning', () => {
  it('aggregates open balances per division sorted by priorityRank', () => {
    expect(openDivisionBalances([invOld, invNew])).toEqual([
      { id: 'u-bat', name: 'Batteries, Flex & Parts', remainingMinor: toMinor('7000') },
      { id: 'u-pan', name: 'Panels & Displays', remainingMinor: toMinor('12000') },
    ]);
  });

  it('applies a partial receipt only to the chosen division on a single invoice', () => {
    const plan = buildReceivePlan([invOld], toMinor('5000'), 'pro_rata', { 'inv-old': '5000.00' }, undefined, null, 'u-pan');

    expect(plan.appliedMinor).toBe(toMinor('5000'));
    expect(plan.surplusMinor).toBe(0n);
    expect(plan.allocations).toEqual([{ invoiceId: 'inv-old', amountMajor: '5000.00' }]);
    expect(plan.divisions).toEqual([{ name: 'Panels & Displays', minor: toMinor('5000') }]);
  });

  it('settles oldest invoices for the chosen division without spilling into other divisions', () => {
    const plan = buildReceivePlan([invNew, invOld], toMinor('13000'), 'pro_rata', undefined, undefined, null, 'u-pan');

    expect(plan.allocations).toEqual([
      { invoiceId: 'inv-old', amountMajor: '8000.00' },
      { invoiceId: 'inv-new', amountMajor: '4000.00' },
    ]);
    expect(plan.appliedMinor).toBe(toMinor('12000'));
    expect(plan.surplusMinor).toBe(toMinor('1000'));
    expect(plan.divisions).toEqual([{ name: 'Panels & Displays', minor: toMinor('12000') }]);
  });

  it('validates picked bill amounts against the selected division slice balance', () => {
    expect(sumOpenMinor([invOld], 'u-pan')).toBe(toMinor('8000'));
    expect(invalidInvoicePicks([invOld], { 'inv-old': '8000.00' }, 'u-pan')).toBe(false);
    expect(invalidInvoicePicks([invOld], { 'inv-old': '8000.01' }, 'u-pan')).toBe(true);
  });

  it('sends businessUnitId in tranche requests and blocks zero-applied single-division posts', () => {
    const plan = buildReceivePlan([invOld], toMinor('5000'), 'pro_rata', { 'inv-old': '5000.00' }, undefined, null, 'u-pan');
    const req = buildReceiveRequest(baseValues, plan, '2026-12-16');

    expect(req.route).toBe('tranche');
    expect(req.body).toMatchObject({ businessUnitId: 'u-pan', invoiceAllocations: [{ invoiceId: 'inv-old', amountMajor: '5000.00' }] });
    expect(isReceiveReady({ values: baseValues, plan, route: 'tranche', keepAdvance: false })).toBe(true);

    const emptyPlan = buildReceivePlan([], toMinor('5000'), 'pro_rata', undefined, undefined, null, 'u-pan');

    expect(isReceiveReady({ values: baseValues, plan: emptyPlan, route: 'tranche', keepAdvance: true })).toBe(false);
  });

  it('auto-fills division due balance on selection without overwriting a user-typed amount', () => {
    const filled = resolveDivisionAutoFill({
      nextUnitId: 'u-bat', currentAmount: '', wasAutoFilled: false, linkedUnitDueMinor: 0n, allUnitDueMinor: toMinor('1600'),
    });

    expect(filled).toEqual({ amount: '1600.00', autoFilled: true });

    const switched = resolveDivisionAutoFill({
      nextUnitId: 'u-pan', currentAmount: '1600.00', wasAutoFilled: true, linkedUnitDueMinor: toMinor('4000'), allUnitDueMinor: toMinor('12000'),
    });

    expect(switched).toEqual({ amount: '4000.00', autoFilled: true });

    const cleared = resolveDivisionAutoFill({
      nextUnitId: '', currentAmount: '4000.00', wasAutoFilled: true, linkedUnitDueMinor: 0n, allUnitDueMinor: 0n,
    });

    expect(cleared).toEqual({ amount: '', autoFilled: false });

    const preserved = resolveDivisionAutoFill({
      nextUnitId: 'u-bat', currentAmount: '1500', wasAutoFilled: false, linkedUnitDueMinor: toMinor('3000'), allUnitDueMinor: toMinor('3000'),
    });

    expect(preserved).toEqual({ amount: '1500', autoFilled: false });
  });
});
