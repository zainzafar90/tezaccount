import { describe, expect, it } from 'vitest';
import type { PurchasesOverviewDto } from './purchases.types';
import {
  billExpensesTotalMinor, billProductsTotalMinor, hasPartialBillRows, isBillExpRowComplete, isBillProdRowComplete,
  previewForeignBaseAmount, previewForeignMajorBase, resolveSupplierPaymentDefaults, type BillExpRow, type BillProdRow,
} from './supplier-bill-rows';

const blankProd: BillProdRow = { key: 'p', productId: '', qty: '1', unitCost: '', taxRatePct: '0', lotCode: '', warrantyDays: '90' };
const blankExp: BillExpRow = { key: 'e', accountCode: '', description: '', amount: '', taxRatePct: '0' };

describe('hasPartialBillRows', () => {
  it('ignores untouched rows', () => {
    expect(hasPartialBillRows([blankProd], [blankExp])).toBe(false);
  });

  it('flags a product row with a product but no cost', () => {
    expect(hasPartialBillRows([{ ...blankProd, productId: 'x' }], [])).toBe(true);
  });

  it('flags a cost with no product', () => {
    expect(hasPartialBillRows([{ ...blankProd, unitCost: '5' }], [])).toBe(true);
  });

  it('flags an expense row missing its account', () => {
    expect(hasPartialBillRows([], [{ ...blankExp, description: 'rent', amount: '10' }])).toBe(true);
  });

  it('accepts a landed cost clearing line without explicit account code', () => {
    expect(hasPartialBillRows([], [{ ...blankExp, lineRole: 'landed_cost_clearing', description: 'Customs duty', amount: '150000' }])).toBe(false);
  });

  it('accepts a same-bill capitalize_stock freight line without an account code', () => {
    expect(hasPartialBillRows([], [{ ...blankExp, lineRole: 'capitalize_stock', allocationMethod: 'by_value', description: 'Air Freight', amount: '4000' }])).toBe(false);
    expect(hasPartialBillRows([], [{ ...blankExp, lineRole: 'capitalize_stock', allocationMethod: 'by_qty', description: 'Air Freight', amount: '' }])).toBe(true);
  });

  it('requires assetCode on fixed asset bill lines and positive wdvRatePct for WDV', () => {
    expect(hasPartialBillRows([], [{ ...blankExp, lineRole: 'fixed_asset', accountCode: 'FA-ACCT', description: 'Van', amount: '500000' }])).toBe(true);
    expect(hasPartialBillRows([], [{ ...blankExp, lineRole: 'fixed_asset', accountCode: 'FA-ACCT', description: 'Van', amount: '500000', assetCode: 'FA-1', usefulLifeMonths: '60' }])).toBe(false);
    expect(hasPartialBillRows([], [{ ...blankExp, lineRole: 'fixed_asset', accountCode: 'FA-ACCT', description: 'Van', amount: '500000', assetCode: 'FA-1', usefulLifeMonths: '60', depreciationMethod: 'wdv', wdvRatePct: '' }])).toBe(true);
    expect(hasPartialBillRows([], [{ ...blankExp, lineRole: 'fixed_asset', accountCode: 'FA-ACCT', description: 'Van', amount: '500000', assetCode: 'FA-1', usefulLifeMonths: '60', depreciationMethod: 'wdv', wdvRatePct: '20' }])).toBe(false);
  });

  it('accepts exactly one stock unit per serial number', () => {
    const line = { ...blankProd, productId: 'x', serialNumber: 'SN-1', unitCost: '12' };

    expect(hasPartialBillRows([line], [])).toBe(false);
    expect(hasPartialBillRows([{ ...line, qty: '2' }], [])).toBe(true);
  });

  it('accepts complete rows', () => {
    expect(hasPartialBillRows([{ ...blankProd, productId: 'x', unitCost: '5' }], [])).toBe(false);
  });
});

describe('bill row completeness', () => {
  it('treats blank rows as incomplete so Tab never stacks blank lines', () => {
    expect(isBillProdRowComplete(blankProd)).toBe(false);
    expect(isBillExpRowComplete(blankExp)).toBe(false);
  });

  it('needs a product with positive qty and cost, and one unit per serial', () => {
    const line = { ...blankProd, productId: 'x', unitCost: '5' };

    expect(isBillProdRowComplete(line)).toBe(true);
    expect(isBillProdRowComplete({ ...line, unitCost: '' })).toBe(false);
    expect(isBillProdRowComplete({ ...line, serialNumber: 'SN-1', qty: '2' })).toBe(false);
  });

  it('needs account, description and amount on an expense line', () => {
    const line = { ...blankExp, accountCode: '5100', description: 'Freight', amount: '250' };

    expect(isBillExpRowComplete(line)).toBe(true);
    expect(isBillExpRowComplete({ ...line, description: '' })).toBe(false);
  });
});

describe('multi-currency purchase helpers', () => {
  it('computes exact bigint PKR preview for foreign bills and payments', () => {
    expect(previewForeignBaseAmount(10000_00n, 'USD', '280.25')).toBe(2802500);
    expect(previewForeignMajorBase('1000.50', 'USD', '280')).toBe(280140);
    expect(previewForeignBaseAmount(10000_00n, 'PKR', '280')).toBeNull();
  });

  it('defaults supplier payment currency to open foreign bills when fx is enabled', () => {
    const overview = {
      suppliers: [{ id: 'sup-1', accountNumber: 'S-1', businessName: 'Shenzhen Co', phone: null, termDays: 30, defaultSupplierWarrantyDays: null, balanceDueMinor: '280000000', balanceDue: 2800000, status: 'active' }],
      bills: [{ id: 'b-1', docType: 'VI', billNumber: 'VI-1', supplierId: 'sup-1', supplierName: 'Shenzhen Co', billDate: '2026-12-01', dueDate: '2026-12-31', currencyCode: 'USD', totalTxn: 10000, balanceDueTxn: 10000, total: 2800000, paid: 0, balanceDue: 2800000, balanceDueMinor: '280000000', status: 'approved', slices: [] }],
    } as unknown as PurchasesOverviewDto;

    expect(resolveSupplierPaymentDefaults(overview, 'sup-1', true)).toEqual({ currencyCode: 'USD', amount: '10000', preferBank: true });
    expect(resolveSupplierPaymentDefaults(overview, 'sup-1', false)).toEqual({ currencyCode: 'PKR', amount: '2800000', preferBank: false });
  });
});

const prod = (patch: Partial<BillProdRow>): BillProdRow => ({
  key: 'k', productId: 'p1', qty: '1', unitCost: '', taxRatePct: '0', lotCode: '', warrantyDays: '90', ...patch,
});
const exp = (patch: Partial<BillExpRow>): BillExpRow => ({ key: 'e', accountCode: '710101', description: 'x', amount: '', taxRatePct: '0', ...patch });

describe('supplier bill totals', () => {
  it('adds product lines with tax in exact minor units', () => {
    expect(billProductsTotalMinor([prod({ qty: '3', unitCost: '100.10', taxRatePct: '18' })])).toBe(35435n);
  });

  it('ignores half-filled and invalid rows', () => {
    expect(billProductsTotalMinor([prod({ productId: '', unitCost: '5' }), prod({ unitCost: 'abc' }), prod({ qty: '0', unitCost: '5' })])).toBe(0n);
  });

  it('uses the document currency for both products and expenses', () => {
    expect(billProductsTotalMinor([prod({ unitCost: '100' })], 0)).toBe(100n);
    expect(billProductsTotalMinor([prod({ unitCost: '1.235' })], 3)).toBe(1235n);
    expect(billExpensesTotalMinor([exp({ amount: '0.005' })], 3)).toBe(5n);
  });

  it('adds expense lines with tax', () => {
    expect(billExpensesTotalMinor([exp({ amount: '1000', taxRatePct: '10' }), exp({ amount: '' })])).toBe(110000n);
  });
});
