import { describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { businessUnits, employees, journalEntries, journalLines, products, salesInvoiceLines, withTenantTx } from '@tezaccount/db';
import { assignProductBrand, listProductBrands, saveProductBrand } from '../modules/masters/product-brands.service.js';
import type { ReportExecutionResult } from '../modules/reports/report-types.js';
import { settlementShop } from './settlement-history.fixture.js';
import { db, today } from './workflow-shop.fixture.js';

async function setup() {
  const fixture = await settlementShop();
  const { post, customerId, past } = fixture;
  const brand = (name: string, commissionRateBps: number | null) =>
    post<{ id: string }>('masters/brands', { action: 'create', name, commissionRateBps });
  const product = async (code: string, brandId?: string) => (await post<{ product: { id: string } }>('masters/products', {
    code, name: code, brandId, salePriceMajor: '1000', productType: 'service', warrantyCapPolicy: 'sale_relative',
  })).product.id;
  const staff = async (commissionRatePct: number, commissionEligible = true) => (await post<{ employee: { id: string } }>('workforce/employees', {
    code: 'AA', name: 'Sales Agent', commissionEligible, commissionRatePct,
  })).employee.id;
  const report = async (presetName: string, extra = {}) => (await post<{ report: ReportExecutionResult }>('reports/run', {
    engineId: 'workforce_commissions', presetName, ...extra,
  })).report;
  const invoice = async (salespersonId: string, lines: object[]) => (await post<{ invoiceId: string }>('sales/invoices', {
    customerId, salespersonId, invoiceDate: past, lines,
  })).invoiceId;
  const accrual = (employeeId: string) => ({ employeeId, periodStart: past, periodEnd: past, accrualDate: today });

  return { ...fixture, brand, product, staff, report, invoice, accrual };
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Brand assignment and commission', () => {
  it('applies zero and fallback separately, freezes estimates, nets linked credits and preserves an approved payment', async () => {
    const { orgId, brand, staff, product, invoice, post, report, accrual, line, request, middle, customerId } = await setup();
    const employeeId = await staff(2);
    const first = await brand('Appliances', 100);
    const second = await brand('Stationery', 0);
    const third = await brand('Inherit', null);

    await post('masters/brands/assign', { codes: ['SKU1'], brandId: first.id });

    const inherited = await product('P-101', third.id);
    const zero = await product('P-102', second.id);
    const unbranded = await product('P-103');
    const invoiceId = await invoice(employeeId, [
      { ...line, qty: 2, taxRatePct: 10 }, ...[zero, inherited, unbranded].map(productId => ({ ...line, productId })),
    ]);
    const run = () => report('commission_brands', { salespersonId: employeeId, customerIds: [customerId] });
    const estimate = await run();

    expect(estimate.totals.total).toBe(60);
    expect(estimate.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'SKU1', brand: 'Appliances', basis: 2000, ratePct: 1, commission: 20 }),
      expect.objectContaining({ code: 'P-102', brand: 'Stationery', ratePct: 0, commission: 0 }),
      expect.objectContaining({ code: 'P-101', brand: 'Inherit', ratePct: 2, commission: 20 }),
      expect.objectContaining({ code: 'P-103', brand: null, ratePct: 2, commission: 20 }),
    ]));
    expect((await report('commission_products')).totals).toEqual({ total: 60, assignedToProducts: 60, unattributed: 0 });
    expect((await request('reports/export', {
      engineId: 'workforce_commissions', presetName: 'commission_brands', locale: 'roman', format: 'xlsx',
    })).status).toBe(200);
    await post('masters/brands', {
      action: 'update', name: 'New name', commissionRateBps: 900, id: first.id, version: 1, status: 'inactive',
    });
    expect((await run()).rows).toEqual(estimate.rows);
    await expect(withTenantTx(db, orgId, tx => tx.update(salesInvoiceLines).set({ commissionMinor: 1n })
      .where(and(eq(salesInvoiceLines.invoiceId, invoiceId), eq(salesInvoiceLines.productId, line.productId))))).rejects.toThrow();
    const credit = (creditDate: string) => post('sales/credits', {
      invoiceId, creditDate, restockType: 'good_stock', lines: [{ productId: line.productId, qty: 1 }],
    });

    await credit(middle);

    const { payout } = await post<{ payout: { id: string; commission: number } }>('workforce/commissions/accrue', accrual(employeeId));

    expect(payout).toMatchObject({ commission: 50, salesBasis: 4000 });
    expect((await report('commission_accruals')).rows).toMatchObject([{ commission: 50, ratePct: null }]);
    expect((await report('commission_changes')).rows).toHaveLength(0);
    await post('workforce/commissions/' + payout.id + '/pay', { paidDate: today });
    await credit(today);
    expect((await report('commission_changes')).rows).toMatchObject([{ posted: 50, revised: 40, variance: -10 }]);
    expect((await report('commission_accruals')).rows).toMatchObject([{ commission: 50, paid: today }]);
  });

  it('honors Brand rates for eligible zero-rate employees while separating unassigned Invoice estimates', async () => {
    const { brand, staff, invoice, post, report, accrual, line } = await setup();
    const employeeId = await staff(0);
    const { id } = await brand('Custom', 175);

    await post('masters/brands/assign', { codes: ['SKU1'], brandId: id });
    await invoice(employeeId, [{ ...line, discountPct: 10 }]);
    expect((await report('commission_brands')).rows).toMatchObject([{ basis: 900, commission: 15.75 }]);
    expect(await post('workforce/commissions/accrue', accrual(employeeId))).toMatchObject({ payout: { commission: 15.75 } });
  });

  it('keeps the original salesperson rate even without a Brand and never invents line allocations', async () => {
    const { orgId, staff, invoice, post, report, line, accrual } = await setup();
    const employeeId = await staff(2);

    await invoice(employeeId, [line]);
    await withTenantTx(db, orgId, tx => tx.update(employees).set({ commissionRateBps: 300 })
      .where(eq(employees.id, employeeId)));
    expect(await post('workforce/commissions/accrue', accrual(employeeId))).toMatchObject({ payout: { commission: 20 } });
    expect((await report('commission_products')).totals).toMatchObject({ unattributed: 20, assignedToProducts: 0 });
    expect((await report('commission_changes')).rows).toHaveLength(0);
  });

  it('rejects payment before the accrual and replays the same settlement once', async () => {
    const { orgId, staff, invoice, post, request, line, accrual, middle } = await setup();
    const employeeId = await staff(2);

    await invoice(employeeId, [line]);

    const [unit] = await withTenantTx(db, orgId, tx => tx.select().from(businessUnits));
    const { payout } = await post<{ payout: { id: string } }>('workforce/commissions/accrue', { ...accrual(employeeId), businessUnitId: unit?.id });
    const path = 'workforce/commissions/' + payout.id + '/pay';

    expect((await request(path, { paidDate: middle })).status).toBe(400);

    const key = crypto.randomUUID();
    const replies = await Promise.all([request(path, { paidDate: today }, key), request(path, { paidDate: today }, key)]);

    const legs = await withTenantTx(db, orgId, tx => tx.select({ unit: journalLines.businessUnitId }).from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id)).where(eq(journalEntries.sourceEntityId, payout.id)));

    expect(replies.map(r => r.status)).toEqual([200, 200]);
    expect(legs).toEqual([{ unit: unit?.id }, { unit: unit?.id }]);
    expect((await request(path, { paidDate: today, notes: 'Changed request' }, key)).status).toBe(409);
  });

  it('credits a partial pack in base units at the original base rate', async () => {
    const { orgId, customerId, post, line } = await setup();
    const { uom } = await post<{ uom: { id: string } }>('inventory/uoms', { code: 'BOX', name: 'Pack of 12' });

    await post('inventory/products/' + line.productId + '/uoms', { uomId: uom.id, conversionFactor: 12, salePriceMajor: '1200' });

    const { receipt } = await post<{ receipt: { invoiceId: string } }>('pos/checkout', {
      customerId, saleDate: today, paymentMode: 'cash', tenderedMajor: '1200', lines: [{ ...line, uomId: uom.id, unitPriceMajor: '1200' }],
    });
    const { credit } = await post<{ credit: { id: string } }>('sales/credits', {
      invoiceId: receipt.invoiceId, creditDate: today, restockType: 'good_stock', lines: [{ productId: line.productId, qty: 3 }],
    });
    const [returned] = await withTenantTx(db, orgId, tx => tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, credit.id)));

    expect(returned?.uomId).not.toBe(uom.id);
    expect(returned).toMatchObject({ qtyBase: '3.0000', unitPriceMinor: 10000n, lineTotalMinor: 30000n });
  });

  it('ignores an archived Brand without losing its original link', async () => {
    const { staff, brand, invoice, post, line, report } = await setup();
    const { id } = await brand('Archived', 900);

    await post('masters/brands/assign', { codes: ['SKU1'], brandId: id });
    await post('masters/brands', { action: 'update', name: 'Archived', commissionRateBps: 900, id, version: 1, status: 'inactive' });
    await invoice(await staff(2), [line]);
    expect((await report('commission_products')).totals).toMatchObject({ total: 20, unattributed: 20 });
  });

  it('excludes ineligible employees', async () => {
    const { brand, staff, invoice, post, report, line } = await setup();
    const { id } = await brand('New Brand', 200);

    await post('masters/brands/assign', { codes: ['SKU1'], brandId: id });
    await invoice(await staff(3, false), [line]);
    expect((await report('commission_brands')).rows).toMatchObject([{ ratePct: 0, commission: 0 }]);
  });

  it('prevents partial updates, stale edits, repeated assignment, and unrelated Organization writes', async () => {
    const { orgId, request, brand, line } = await setup();
    const other = await setup();
    const path = 'masters/brands';
    const { id } = await brand('Example', 200);
    const data = { brandId: id, codes: ['SKU1'] };
    const saved = () => withTenantTx(db, orgId, tx => tx.select({ brand: products.brandId }).from(products)
      .where(eq(products.id, line.productId)));

    expect((await request(path + '/assign', { ...data, codes: ['SKU1', 'missing'] })).status).toBe(404);
    expect(await saved()).toEqual([{ brand: null }]);
    expect((await other.request(path + '/assign', data)).status).toBe(404);
    await expect(withTenantTx(db, other.orgId, tx => tx.update(products).set({ brandId: id }))).rejects.toThrow();

    const key = crypto.randomUUID();

    expect((await request(path + '/assign', data, key)).status).toBe(200);
    expect(await (await request(path + '/assign', data, key)).json()).toMatchObject({ count: 1, replayed: true });
    expect((await request(path + '/assign', { ...data, brandId: null }, key)).status).toBe(409);

    const edit = { action: 'update', name: 'Renamed', id, status: 'inactive', commissionRateBps: null, version: 1 };

    expect((await request(path, edit)).status).toBe(200);
    expect((await request(path, edit)).status).toBe(409);
    expect((await request(path + '/assign', data)).status).toBe(404);
    expect(await saved()).toEqual([{ brand: id }]);
    expect(await (await request('masters?entity=products&brandId=' + id)).json()).toMatchObject({ products: [{ brandId: id }] });
    expect((await request('masters/products/' + line.productId, { brandId: null }, undefined, 'PATCH')).status).toBe(200);
    expect(await saved()).toEqual([{ brand: null }]);
  });

  it('requires Product edit for assignment and commission permission for confidential rates', async () => {
    const { orgId, brand } = await setup();
    const { id } = await brand('Protected', 125);
    const actor = { organizationId: orgId, actorRole: 'manager', permissions: { products: ['view', 'modify'] } } as const;
    const manager = { ...actor, permissions: { products: ['view', 'modify'] } };
    const data = await listProductBrands(db, orgId, manager);

    expect(data.brands[0]).not.toHaveProperty('commissionRateBps');
    expect(data).toMatchObject({ canManage: false, canAssign: true });
    expect(() => saveProductBrand(db, manager, {
      name: 'Denied', commissionRateBps: 1, action: 'create',
    })).toThrow(/commission/);
    expect(() => assignProductBrand(db, { organizationId: orgId, actorRole: 'clerk' }, {
      brandId: id, codes: ['SKU1'],
    })).toThrow(/permission/);
  });
});
