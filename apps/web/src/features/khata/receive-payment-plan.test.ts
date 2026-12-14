import { describe, expect, it } from 'vitest';
import { toMinor } from '@tezaccount/shared';
import type { InvoiceView } from './khata.types';
import {
  buildReceivePlan, describeFullBalance, invalidInvoicePicks, resolveReceiptRoute, resolveSplitMode, selectableBankAccounts, sumOpenMinor,
} from './receive-payment-plan';

describe('selectableBankAccounts', () => {
  it('drops cash nominals', () => {
    const accounts = [{ code: '230901', name: 'Cash on hand' }, { code: '230101', name: 'HBL' }];

    expect(selectableBankAccounts(accounts)).toEqual([{ code: '230101', name: 'HBL' }]);
  });
});

describe('resolveSplitMode', () => {
  it('uses the organization mode until the user picks one', () => {
    expect(resolveSplitMode('priority_waterfall', undefined)).toBe('priority_waterfall');
    expect(resolveSplitMode('pro_rata', 'priority_waterfall')).toBe('priority_waterfall');
    expect(resolveSplitMode(undefined, undefined)).toBeUndefined();
  });
});

describe('describeFullBalance', () => {
  it('uses the net ledger balance and reports unapplied credit', () => {
    expect(describeFullBalance(10000n, 8000n)).toEqual({ amountMinor: 8000n, creditMinor: 2000n });
    expect(describeFullBalance(10000n, 10000n)).toEqual({ amountMinor: 10000n, creditMinor: 0n });
    expect(describeFullBalance(5000n, -300n)).toEqual({ amountMinor: 0n, creditMinor: 0n });
  });
});

function bill(id: string, date: string, panels: number, batteries: number): InvoiceView {
  return {
    id,
    invoiceNumber: id.toUpperCase(),
    invoiceDate: date,
    dueDate: date,
    total: panels + batteries,
    paid: 0,
    credited: 0,
    balanceDue: panels + batteries,
    status: 'approved',
    fiscalStatus: 'disabled',
    lines: [],
    unitSlices: [
      { businessUnitId: 'u-p', businessUnitName: 'Panels', priorityRank: 1, original: panels, credited: 0, paid: 0, remaining: panels },
      { businessUnitId: 'u-b', businessUnitName: 'Batteries', priorityRank: 2, original: batteries, credited: 0, paid: 0, remaining: batteries },
    ],
  };
}

const newest = bill('inv-new', '2026-12-08', 1000, 1000);
const oldest = bill('inv-old', '2026-10-06', 3000, 2280);
const open = [newest, oldest];

describe('buildReceivePlan', () => {
  it('requires fresh invoice picks after changed balances or malformed amounts', () => {
    expect(invalidInvoicePicks(open, { 'inv-new': '2000.00' })).toBe(false);
    expect(invalidInvoicePicks(open, { 'inv-new': '2000.01' })).toBe(true);
    expect(invalidInvoicePicks([oldest], { 'inv-new': '1.00' })).toBe(true);
    expect(invalidInvoicePicks(open, { 'inv-old': '1.000' })).toBe(true);
  });

  it('settles the oldest bill first by default', () => {
    const plan = buildReceivePlan(open, toMinor('5280'), 'pro_rata');

    expect(plan.allocations).toEqual([{ invoiceId: 'inv-old', amountMajor: '5280.00' }]);
    expect(plan.surplusMinor).toBe(0n);
  });

  it('shows the division split of the oldest bill', () => {
    const plan = buildReceivePlan(open, toMinor('5280'), 'pro_rata');

    expect(plan.divisions).toEqual([
      { name: 'Panels', minor: toMinor('3000') },
      { name: 'Batteries', minor: toMinor('2280') },
    ]);
  });

  it('spills into the next bill with no surplus when covered', () => {
    const plan = buildReceivePlan(open, toMinor('6000'), 'pro_rata');

    expect(plan.allocations.map((a) => a.invoiceId)).toEqual(['inv-old', 'inv-new']);
    expect(plan.surplusMinor).toBe(0n);
  });

  it('reports surplus when the amount exceeds open bills', () => {
    const plan = buildReceivePlan(open, toMinor('8000'), 'pro_rata');

    expect(plan.surplusMinor).toBe(toMinor('720'));
  });

  it('treats a party with no open bills as all advance', () => {
    const plan = buildReceivePlan([], toMinor('500'), 'pro_rata');

    expect(plan.allocations).toEqual([]);
    expect(plan.surplusMinor).toBe(toMinor('500'));
  });

  it('honours picked bills and flags over-allocation', () => {
    const ok = buildReceivePlan(open, toMinor('1000'), 'pro_rata', { 'inv-new': '1000' });
    const over = buildReceivePlan(open, toMinor('500'), 'pro_rata', { 'inv-new': '1000' });

    expect(ok.allocations).toEqual([{ invoiceId: 'inv-new', amountMajor: '1000.00' }]);
    expect(over.picksExceedAmount).toBe(true);
  });
});

describe('sumOpenMinor', () => {
  it('is the Full balance across open bills', () => {
    expect(sumOpenMinor(open)).toBe(toMinor('7280'));
  });
});

describe('resolveReceiptRoute', () => {
  it('sends a future-dated cheque to PDC', () => {
    expect(resolveReceiptRoute('cheque', '2026-12-20', '2026-12-09')).toBe('pdc');
  });

  it('posts a cheque dated today as a bank receipt', () => {
    expect(resolveReceiptRoute('cheque', '2026-12-09', '2026-12-09')).toBe('tranche');
  });

  it('never routes cash or bank to PDC', () => {
    expect(resolveReceiptRoute('cash', '2027-01-01', '2026-12-09')).toBe('tranche');
  });
});

function makeCombinedInvoice(id = 'inv-1', date = '2026-12-03'): InvoiceView {
  return {
    ...bill(id, date, 0, 0),
    invoiceNumber: 'SI-0001',
    total: 15000,
    balanceDue: 15000,
    unitSlices: [
      { businessUnitId: 'u-panels', businessUnitName: 'Panels', priorityRank: 3, original: 8000, credited: 0, paid: 0, remaining: 8000 },
      { businessUnitId: 'u-bat', businessUnitName: 'Batteries', priorityRank: 2, original: 5000, credited: 0, paid: 0, remaining: 5000 },
      { businessUnitId: 'u-acc', businessUnitName: 'Accessories', priorityRank: 1, original: 2000, credited: 0, paid: 0, remaining: 2000 },
    ],
  };
}

function divisionsOf(invoices: InvoiceView[], amount: string, mode: 'pro_rata' | 'priority_waterfall') {
  return new Map(buildReceivePlan(invoices, toMinor(amount), mode).divisions.map((d) => [d.name, d.minor]));
}

describe('buildReceivePlan divisions (shared accounting-core bigint allocator)', () => {
  it('matches server Pro-Rata paisa tie-breaking by priorityRank (Accessories=1, Batteries=2, Panels=3)', () => {
    const byName = divisionsOf([makeCombinedInvoice()], '5000.00', 'pro_rata');

    expect(byName.get('Panels')).toBe(toMinor('2666.66'));
    expect(byName.get('Batteries')).toBe(toMinor('1666.67'));
    expect(byName.get('Accessories')).toBe(toMinor('666.67'));
    expect([...byName.values()].reduce((sum, minor) => sum + minor, 0n)).toBe(toMinor('5000'));
  });

  it('clears divisions sequentially by priorityRank in priority_waterfall mode', () => {
    const byName = divisionsOf([makeCombinedInvoice()], '5000', 'priority_waterfall');

    expect(byName.get('Accessories')).toBe(toMinor('2000'));
    expect(byName.get('Batteries')).toBe(toMinor('3000'));
    expect(byName.has('Panels')).toBe(false);
  });

  it('allocates a lump sum FIFO across multiple open bills without float drift', () => {
    const byName = divisionsOf([makeCombinedInvoice('inv-2', '2026-12-05'), makeCombinedInvoice('inv-1', '2026-12-01')], '20000', 'pro_rata');

    expect(byName.get('Panels')).toBe(toMinor('10666.66'));
    expect(byName.get('Batteries')).toBe(toMinor('6666.67'));
    expect(byName.get('Accessories')).toBe(toMinor('2666.67'));
  });

  it('uses exact remainingMinor strings to match server tie-breaking even at huge balances', () => {
    const hugeInv: InvoiceView = {
      ...makeCombinedInvoice('inv-huge'),
      unitSlices: [
        {
          businessUnitId: 'u-a', businessUnitName: 'A', priorityRank: 1,
          original: 90071992547409.92, credited: 0, paid: 0, remaining: 90071992547409.92,
          originalMinor: '9007199254740992', creditedMinor: '0', paidMinor: '0', remainingMinor: '9007199254740992',
        },
        {
          businessUnitId: 'u-b', businessUnitName: 'B', priorityRank: 2,
          original: Number('90071992547409.93'), credited: 0, paid: 0, remaining: Number('90071992547409.93'),
          originalMinor: '9007199254740993', creditedMinor: '0', paidMinor: '0', remainingMinor: '9007199254740993',
        },
      ],
    };
    const byName = divisionsOf([hugeInv], '1.01', 'pro_rata');

    expect(byName.get('A')).toBe(toMinor('0.50'));
    expect(byName.get('B')).toBe(toMinor('0.51'));
  });
});
