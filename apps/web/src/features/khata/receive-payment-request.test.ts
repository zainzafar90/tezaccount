import { describe, expect, it } from 'vitest';
import type { ReceivePlan } from './receive-payment-plan';
import {
  buildReceiveRequest, classifyReceiveKey, isReceiveReady, type ReceiveFormValues, type ReceiveKeyEvent,
} from './receive-payment-request';

const values: ReceiveFormValues = {
  customerId: 'cust-1',
  paymentDate: '',
  amount: '5280',
  wht: '0',
  method: 'cash',
  bankCode: '',
  chequeNo: '',
  chequeBank: '',
  chequeDate: '',
  notes: '',
  splitMode: 'pro_rata',
};

const plan: ReceivePlan = {
  appliedMinor: 528000n,
  surplusMinor: 0n,
  allocations: [{ invoiceId: 'inv-old', amountMajor: '5280.00' }],
  divisions: [],
  picksExceedAmount: false,
};

const advancePlan: ReceivePlan = { ...plan, appliedMinor: 0n, surplusMinor: 528000n, allocations: [] };

describe('buildReceiveRequest', () => {
  it('posts cash through the tranche endpoint with oldest-first allocations', () => {
    const request = buildReceiveRequest(values, plan, '2026-12-09');

    expect(request.route).toBe('tranche');
    expect(request.body).toMatchObject({ paymentMode: 'cash', invoiceAllocations: plan.allocations, whtMajor: undefined });
  });

  it('holds the amount as advance only when no bill is applied', () => {
    const request = buildReceiveRequest(values, advancePlan, '2026-12-09');

    expect(request.body).toMatchObject({ holdAsAdvance: true, invoiceAllocations: undefined });
  });

  it('creates a PDC for a cheque dated after today', () => {
    const cheque = { ...values, method: 'cheque' as const, bankCode: '120101', chequeNo: 'CH-77', chequeBank: 'HBL', chequeDate: '2026-12-30' };
    const request = buildReceiveRequest(cheque, plan, '2026-12-09');

    expect(request).toEqual({
      route: 'pdc',
      body: {
        direction: 'PDCR',
        partyId: 'cust-1',
        bankAccountCode: '120101',
        issuingBankName: 'HBL',
        chequeNumber: 'CH-77',
        chequeDate: '2026-12-30',
        depositDate: '2026-12-30',
        amountMajor: '5280',
      },
    });
  });

  it('posts a cheque dated today as a bank receipt', () => {
    const cheque = { ...values, method: 'cheque' as const, bankCode: '120101', chequeNo: 'CH-77', chequeBank: 'HBL', chequeDate: '2026-12-09' };
    const request = buildReceiveRequest(cheque, plan, '2026-12-09');

    expect(request.route).toBe('tranche');
    expect(request.body).toMatchObject({ paymentMode: 'cheque', bankAccountCode: '120101', reference: 'Cheque CH-77 HBL' });
  });

  it('sends withholding tax only when above zero', () => {
    const request = buildReceiveRequest({ ...values, wht: '100' }, plan, '2026-12-09');

    expect(request.body).toMatchObject({ whtMajor: '100' });
  });

  it('uses an explicit paymentDate when backdated', () => {
    const request = buildReceiveRequest({ ...values, paymentDate: '2026-12-07' }, plan, '2026-12-09');

    expect(request.route).toBe('tranche');
    expect(request.body).toMatchObject({ paymentDate: '2026-12-07' });
  });

  it('sends invoiceId and manualSplits without invoiceAllocations in manual mode', () => {
    const manualPlan: ReceivePlan = {
      ...plan,
      manualInvoiceId: 'inv-old',
      manualSplits: [{ businessUnitId: 'u-1', amountMajor: '3000.00' }, { businessUnitId: 'u-2', amountMajor: '2280.00' }],
    };
    const request = buildReceiveRequest({ ...values, splitMode: 'manual' }, manualPlan, '2026-12-09');

    expect(request.route).toBe('tranche');
    expect(request.body).toMatchObject({
      invoiceId: 'inv-old',
      allocationMode: 'manual',
      invoiceAllocations: undefined,
      manualSplits: manualPlan.manualSplits,
    });
  });
});

const readyValues: ReceiveFormValues = {
  customerId: 'cust-1', paymentDate: '2026-12-09', amount: '500', wht: '', method: 'cash', bankCode: '', chequeNo: '', chequeBank: '',
  chequeDate: '', notes: '', splitMode: 'pro_rata',
};
const covered: ReceivePlan = { appliedMinor: 50000n, surplusMinor: 0n, allocations: [], divisions: [], picksExceedAmount: false };
const surplus: ReceivePlan = { ...covered, surplusMinor: 10000n };

describe('isReceiveReady post-dated cheques', () => {
  const cheque = { ...readyValues, method: 'cheque' as const, bankCode: '120101', chequeNo: 'CH-1', chequeBank: 'HBL' };
  const base = { plan: covered, route: 'pdc' as const, keepAdvance: false };

  it('refuses withholding tax or picked bills', () => {
    expect(isReceiveReady({ ...base, values: cheque })).toBe(true);
    expect(isReceiveReady({ ...base, values: { ...cheque, wht: '50' } })).toBe(false);
    expect(isReceiveReady({ ...base, values: cheque, hasPicks: true })).toBe(false);
  });
});

describe('isReceiveReady split mode', () => {
  it('waits for the organization split mode', () => {
    const plain = { plan: covered, route: 'tranche' as const, keepAdvance: false };

    expect(isReceiveReady({ ...plain, values: readyValues, splitKnown: false })).toBe(false);
    expect(isReceiveReady({ ...plain, values: readyValues })).toBe(true);
  });
});

describe('isReceiveReady', () => {
  it('needs a customer and a positive amount', () => {
    expect(isReceiveReady({ values: readyValues, plan: covered, route: 'tranche', keepAdvance: false })).toBe(true);
    expect(isReceiveReady({ values: { ...readyValues, customerId: '' }, plan: covered, route: 'tranche', keepAdvance: false })).toBe(false);
    expect(isReceiveReady({ values: { ...readyValues, amount: '0' }, plan: covered, route: 'tranche', keepAdvance: false })).toBe(false);
  });

  it('blocks a surplus until Keep as advance is chosen', () => {
    expect(isReceiveReady({ values: readyValues, plan: surplus, route: 'tranche', keepAdvance: false })).toBe(false);
    expect(isReceiveReady({ values: readyValues, plan: surplus, route: 'tranche', keepAdvance: true })).toBe(true);
  });

  it('needs a bank account for bank and cheque receipts', () => {
    expect(isReceiveReady({ values: { ...readyValues, method: 'bank' }, plan: covered, route: 'tranche', keepAdvance: false })).toBe(false);
    expect(isReceiveReady({ values: { ...readyValues, method: 'bank', bankCode: '120101' }, plan: covered, route: 'tranche', keepAdvance: false })).toBe(true);
  });

  it('needs cheque number and bank for a cheque', () => {
    const cheque = { ...readyValues, method: 'cheque' as const, bankCode: '120101' };

    expect(isReceiveReady({ values: cheque, plan: covered, route: 'tranche', keepAdvance: false })).toBe(false);
    expect(isReceiveReady({ values: { ...cheque, chequeNo: 'CH-1', chequeBank: 'HBL' }, plan: covered, route: 'pdc', keepAdvance: false })).toBe(true);
  });

  it('rejects an over-allocated pick', () => {
    expect(isReceiveReady({ values: readyValues, plan: { ...covered, picksExceedAmount: true }, route: 'tranche', keepAdvance: false })).toBe(false);
  });

  it('blocks manual mode until a valid single-bill division split is entered, without trapping PDC', () => {
    const manualValues: ReceiveFormValues = { ...readyValues, splitMode: 'manual' };

    expect(isReceiveReady({ values: manualValues, plan: { ...covered, manualError: 'sum_mismatch', manualInvoiceId: 'inv-1' }, route: 'tranche', keepAdvance: false })).toBe(false);
    expect(isReceiveReady({ values: manualValues, plan: { ...covered, manualInvoiceId: 'inv-1' }, route: 'tranche', keepAdvance: false })).toBe(true);
    expect(isReceiveReady({ values: { ...manualValues, method: 'cheque', bankCode: '120101', chequeNo: 'CH-1', chequeBank: 'HBL' }, plan: { ...covered, manualInvoiceId: 'inv-1' }, route: 'pdc', keepAdvance: false })).toBe(true);
  });
});

const base: ReceiveKeyEvent = { key: 'Enter', ctrlKey: false, metaKey: false, defaultPrevented: false, targetTag: 'INPUT' };

describe('classifyReceiveKey', () => {
  it('advances on Enter in a field and never posts', () => {
    expect(classifyReceiveKey(base)).toBe('advance');
  });

  it('posts on Ctrl+Enter and Cmd+Enter', () => {
    expect(classifyReceiveKey({ ...base, ctrlKey: true })).toBe('post');
    expect(classifyReceiveKey({ ...base, metaKey: true })).toBe('post');
  });

  it('leaves buttons and handled keys alone', () => {
    expect(classifyReceiveKey({ ...base, targetTag: 'BUTTON' })).toBe('ignore');
    expect(classifyReceiveKey({ ...base, defaultPrevented: true })).toBe('ignore');
    expect(classifyReceiveKey({ ...base, key: 'a' })).toBe('ignore');
  });
});
