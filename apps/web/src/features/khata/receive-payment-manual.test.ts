import { describe, expect, it } from 'vitest';
import { toMinor } from '@tezaccount/shared';
import type { BusinessUnitSummary, InvoiceView } from './khata.types';
import { describeDivisionStatus, evaluateManualSplits, seedManualSplits } from './receive-payment-manual';
import { buildReceivePlan, toCoreSlices } from './receive-payment-plan';

function makeUnit(id: string, name: string, priorityRank: number): BusinessUnitSummary {
  return {
    id, code: name.slice(0, 3).toUpperCase(), name, colorHex: '#0F766E', priorityRank,
    totalBilled: 0, cashCollected: 0, openReceivable: 0, interUnitDue: 0, revenue: 0, cogs: 0, grossProfit: 0,
  };
}

function makeInvoice(id: string, slices: Array<{ id: string; name: string; rank: number; remaining: number }>): InvoiceView {
  const total = slices.reduce((sum, s) => sum + s.remaining, 0);

  return {
    id, invoiceNumber: id.toUpperCase(), invoiceDate: '2026-12-01', dueDate: '2026-12-10',
    total, paid: 0, credited: 0, balanceDue: total, status: 'approved', fiscalStatus: 'disabled', lines: [],
    unitSlices: slices.map((s) => ({
      businessUnitId: s.id, businessUnitName: s.name, priorityRank: s.rank,
      original: s.remaining, credited: 0, paid: 0, remaining: s.remaining,
    })),
  };
}

const genUnit = makeUnit('u-gen', 'General', 1);
const panelsUnit = makeUnit('u-p', 'Panels', 1);
const batteriesUnit = makeUnit('u-b', 'Batteries', 2);

const multiInvoice = makeInvoice('inv-multi', [
  { id: 'u-p', name: 'Panels', rank: 1, remaining: 3000 },
  { id: 'u-b', name: 'Batteries', rank: 2, remaining: 2000 },
]);
const secondMulti = makeInvoice('inv-two', [
  { id: 'u-p', name: 'Panels', rank: 1, remaining: 1000 },
  { id: 'u-b', name: 'Batteries', rank: 2, remaining: 1000 },
]);
const singleDivInvoice = makeInvoice('inv-solar', [{ id: 'u-p', name: 'Panels', rank: 1, remaining: 4000 }]);

describe('describeDivisionStatus', () => {
  it('returns none when no customer is selected', () => {
    expect(describeDivisionStatus({ hasCustomer: false, orgUnits: [genUnit], openInvoices: [], openSlices: toCoreSlices }))
      .toEqual({ kind: 'none' });
  });

  it('names the sole organization division when the org only has one division', () => {
    expect(describeDivisionStatus({ hasCustomer: true, orgUnits: [genUnit], openInvoices: [], openSlices: toCoreSlices }))
      .toEqual({ kind: 'single_org_unit', divisionName: 'General' });
  });

  it('names the sole bill division when an org has multiple divisions but open bills only touch one', () => {
    expect(describeDivisionStatus({
      hasCustomer: true, orgUnits: [panelsUnit, batteriesUnit], openInvoices: [singleDivInvoice], openSlices: toCoreSlices,
    })).toEqual({ kind: 'single_bill_unit', divisionName: 'Panels' });
  });

  it('returns none when a multi-division org has no open bills to settle', () => {
    expect(describeDivisionStatus({
      hasCustomer: true, orgUnits: [panelsUnit, batteriesUnit], openInvoices: [], openSlices: toCoreSlices,
    })).toEqual({ kind: 'none' });
  });

  it('returns multi_unit when open bills span multiple divisions', () => {
    expect(describeDivisionStatus({
      hasCustomer: true, orgUnits: [panelsUnit, batteriesUnit], openInvoices: [multiInvoice], openSlices: toCoreSlices,
    })).toEqual({ kind: 'multi_unit' });
  });
});

describe('seedManualSplits and evaluateManualSplits', () => {
  it('seeds valid manual splits using the requested auto rule', () => {
    const slices = toCoreSlices(multiInvoice);

    expect(seedManualSplits(slices, toMinor('2500'), 'pro_rata')).toEqual({ 'u-p': '1500.00', 'u-b': '1000.00' });
    expect(seedManualSplits(slices, toMinor('2500'), 'priority_waterfall')).toEqual({ 'u-p': '2500.00', 'u-b': '0.00' });
    expect(seedManualSplits(slices, 0n, 'pro_rata')).toEqual({ 'u-p': '0.00', 'u-b': '0.00' });
  });

  it('accepts valid manual splits that sum to the payment amount', () => {
    const plan = buildReceivePlan([multiInvoice], toMinor('2500'), 'manual', undefined, { 'u-p': '500', 'u-b': '2000' });

    expect(plan.manualError).toBeUndefined();
    expect(plan.manualInvoiceId).toBe('inv-multi');
    expect(plan.appliedMinor).toBe(toMinor('2500'));
    expect(plan.surplusMinor).toBe(0n);
    expect(plan.manualSplits).toEqual([
      { businessUnitId: 'u-p', amountMajor: '500.00' },
      { businessUnitId: 'u-b', amountMajor: '2000.00' },
    ]);
    expect(plan.divisions).toEqual([
      { name: 'Panels', minor: toMinor('500') },
      { name: 'Batteries', minor: toMinor('2000') },
    ]);
  });

  it('flags sum mismatches and exact remaining amount to assign', () => {
    const under = evaluateManualSplits(toCoreSlices(multiInvoice), toMinor('2500'), { 'u-p': '1000', 'u-b': '1000' });
    const over = evaluateManualSplits(toCoreSlices(multiInvoice), toMinor('2500'), { 'u-p': '2000', 'u-b': '1000' });

    expect(under.error).toBe('sum_mismatch');
    expect(under.remainingToAssignMinor).toBe(toMinor('500'));
    expect(over.error).toBe('sum_mismatch');
    expect(over.remainingToAssignMinor).toBe(-toMinor('500'));
  });

  it('flags invalid formats or division amounts exceeding open slice balance', () => {
    const tooMuch = evaluateManualSplits(toCoreSlices(multiInvoice), toMinor('2500'), { 'u-p': '0', 'u-b': '2500' });
    const badText = evaluateManualSplits(toCoreSlices(multiInvoice), toMinor('2500'), { 'u-p': '1.005', 'u-b': '0' });

    expect(tooMuch.error).toBe('invalid_input');
    expect(tooMuch.invalidUnitIds).toEqual(['u-b']);
    expect(badText.error).toBe('invalid_input');
    expect(badText.invalidUnitIds).toEqual(['u-p']);
  });

  it('caps manual target at open invoice balance and reports excess as surplus', () => {
    const plan = buildReceivePlan([multiInvoice], toMinor('6000'), 'manual', undefined, { 'u-p': '3000', 'u-b': '2000' });

    expect(plan.manualError).toBeUndefined();
    expect(plan.appliedMinor).toBe(toMinor('5000'));
    expect(plan.surplusMinor).toBe(toMinor('1000'));
  });

  it('requires a single selected invoice when multiple open invoices exist unless manualTargetId is set', () => {
    const multiPicks = buildReceivePlan(
      [multiInvoice, secondMulti], toMinor('2000'), 'manual', { 'inv-multi': '1000', 'inv-two': '1000' }, { 'u-p': '1000', 'u-b': '1000' }
    );
    const singlePick = buildReceivePlan(
      [multiInvoice, secondMulti], toMinor('2000'), 'manual', { 'inv-two': '2000' }, { 'u-p': '1000', 'u-b': '1000' }
    );
    const viaManualTarget = buildReceivePlan(
      [multiInvoice, secondMulti], toMinor('2000'), 'manual', undefined, { 'u-p': '1000', 'u-b': '1000' }, 'inv-two'
    );
    const backToAuto = buildReceivePlan(
      [multiInvoice, secondMulti], toMinor('2000'), 'pro_rata', undefined, undefined, 'inv-two'
    );

    expect(multiPicks.manualError).toBe('requires_single_bill');
    expect(singlePick.manualError).toBeUndefined();
    expect(singlePick.manualInvoiceId).toBe('inv-two');
    expect(viaManualTarget.manualError).toBeUndefined();
    expect(viaManualTarget.manualInvoiceId).toBe('inv-two');
    expect(backToAuto.allocations).toEqual([{ invoiceId: 'inv-multi', amountMajor: '2000.00' }]);
  });
});
