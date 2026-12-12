import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { branches, customers, warehouses, withTenantTx } from '@tezaccount/db';
import { executeReportEngine } from '../modules/reports/report-runner.service.js';
import type { ReportExecutionResult } from '../modules/reports/report-types.js';
import { verifyZipEntries } from '../modules/reports/ooxml-xlsx.js';
import { settlementShop } from './settlement-history.fixture.js';
import { db, today } from './workflow-shop.fixture.js';

const engineId = 'receivables_aging';
const basic = 'customers_variance';
const period = 'customers_variance_period';
const recovery = 'customers_variance_recovery';

async function setup() {
  const fixture = await settlementShop();
  const { orgId, customerId, post, line, past, middle } = fixture;
  const range = { fromDate: middle, toDate: middle };
  const { employee } = await post<{ employee: { id: string } }>('workforce/employees', {
    code: 'STAFF', name: 'Seller', commissionEligible: true, commissionRatePct: 4,
  });
  const scope = await withTenantTx(db, orgId, async tx => {
    const [main] = await tx.select().from(branches).where(eq(branches.isDefault, true));
    const [alternate] = await tx.insert(branches).values({ organizationId: orgId, code: 'ALT', name: 'Alternate' }).returning();

    if (!alternate || !main) {
      throw new Error('Two Branches required');
    }

    await tx.insert(warehouses).values([
      { organizationId: orgId, branchId: alternate.id, code: 'ALT', name: 'Alternate' },
      { organizationId: orgId, branchId: alternate.id, code: 'ALT-Q', name: 'Returns', warehouseType: 'quarantine_claim' },
    ]);
    await tx.update(customers).set({ salespersonId: employee.id, customFields: ['East', '', '', ''] }).where(eq(customers.id, customerId));

    return { main: main.id, alternate: alternate.id };
  });

  const invoice = async (invoiceDate = past, dueDate = middle) =>
    (await post<{ invoiceId: string }>('sales/invoices', { customerId, invoiceDate, dueDate, lines: [line] })).invoiceId;
  const run = async (presetName: string, filters = {}) =>
    (await post<{ report: ReportExecutionResult }>('reports/run', { engineId, presetName, ...range, ...filters })).report;

  return { ...fixture, invoice, run, range, ...scope, salespersonId: employee.id };
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Customers Variance Summary', () => {
  it('uses ledger movements, dated reversals and current Customer filters across comparison periods', async () => {
    const { run, receipt, invoice, middle, past, reverse, salespersonId, alternate, main, customerId, snapshot } = await setup();
    const id = await invoice();

    await receipt(id, '123.45');
    await invoice(middle);

    const posted = await receipt(id, '333.33', middle);

    await reverse(posted, 'SR', today);

    const before = await snapshot();
    const result = await run(basic, { salespersonId, branchId: main, masterFields: [['East'], [], [], []], customerIds: [customerId] });

    expect(result.rows).toMatchObject([
      { customerId, opening: 876.55, sales: 1000, collections: 333.33, closing: 1543.22, variance: 666.67, variancePct: 76.06 },
    ]);
    expect((await run(basic, { salespersonId: crypto.randomUUID() })).rows).toEqual([]);
    expect((await run(basic, { customerIds: [crypto.randomUUID()] })).rows).toEqual([]);
    expect((await run(basic, { branchId: alternate })).rows).toEqual([]);
    expect((await run(basic, { masterFields: [['West'], [], [], []] })).rows).toEqual([]);
    expect((await run(basic, { fromDate: today, toDate: today })).rows).toMatchObject([
      { opening: 1543.22, collections: -333.33, closing: 1876.55, variance: 333.33 },
    ]);
    const dates = { compareFromDate: past, compareToDate: past };

    expect((await run(period, dates)).rows).toMatchObject([
      { measure: 'Net Sales', current: 1000, previous: 1000, variance: 0, variancePct: 0 },
      { measure: 'Net Collections', current: 333.33, previous: 123.45, variance: 209.88 },
      { measure: 'Closing Outstanding', current: 1543.22, previous: 876.55, variance: 666.67 },
    ]);
    expect((await run(period, { ...dates, varianceDetail: true })).rows).toHaveLength(4);
    expect((await run(basic, { varianceDetail: true })).rows.map(r => r.delta).sort()).toEqual([-333.33, 1000]);
    expect(await snapshot()).toEqual(before);
  });

  it('keeps subsequent applications, void dates and unapplied amounts out of historical recovery', async () => {
    const { run, receipt, invoice, post, past, middle, main, alternate, reverse } = await setup();
    const invoiceId = await invoice();
    const prior = await receipt(invoiceId, '110.50', past);
    const advance = await receipt(undefined, '200', past);

    await receipt(invoiceId, '50.00', middle);
    await post('sales/receipts/' + advance + '/allocate', {
      allocationDate: today, invoiceAllocations: [{ invoiceId, amountMajor: '100.25' }],
    });
    await receipt(invoiceId, '45.25', today);
    await reverse(prior, 'SR', today);

    const historical = await run(recovery, { branchId: main });

    expect(historical.rows).toMatchObject([{ due: 1000, applied: 160.5, gap: 839.5, variancePct: 83.95, closing: 639.5 }]);
    expect(historical.columns.some(c => c.key === 'later')).toBe(false);
    expect((await run(recovery, { branchId: alternate })).rows).toEqual([]);

    const later = { laterPayments: true, branchId: main };

    expect((await run(recovery, later)).rows).toMatchObject([{ due: 1000, applied: 160.5, gap: 839.5, later: 145.5, closing: 639.5 }]);
    expect((await run(recovery, { ...later, varianceDetail: true })).rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ receiptDate: past, appliedDate: today, later: 100.25 }),
      expect.objectContaining({ receiptDate: past, appliedDate: past, applied: 110.5 }),
      expect.objectContaining({ due: 1000, gap: 839.5 }),
    ]));
  });

  it('filters zero variance and zero closing outstanding independently and leaves zero baselines undefined', async () => {
    const { run, invoice, receipt, middle } = await setup();
    const due = await invoice(middle);

    await invoice(middle, today);
    await receipt(due, '1000', middle);

    expect((await run(basic)).rows).toMatchObject([{ closing: 1000, variancePct: null }]);
    expect((await run(recovery, { excludeZero: true })).rows).toEqual([]);
    expect((await run(recovery, { zeroOutstanding: true })).rows).toMatchObject([{ gap: 0, closing: 1000 }]);
    expect((await run(basic, { fromDate: today, toDate: today, excludeZero: true })).rows).toEqual([]);
    expect((await run(basic, { fromDate: today, toDate: today, zeroOutstanding: true })).rows).toHaveLength(1);

    await receipt(undefined, '1000', middle);
    expect((await run(basic, { zeroOutstanding: true })).rows).toEqual([]);
  });

  it('selects the actual posting Branch even when the same Customer uses two counters', async () => {
    const { invoice, main, alternate, run, customerId, middle, post, request } = await setup();

    await invoice(middle);
    const { product } = await post<{ product: { id: string } }>('masters/products', {
      code: 'ALT', name: 'Delivery', productType: 'service', salePriceMajor: '240.25', purchaseCostMajor: '0',
    });
    const sale = await request('sales/invoices', {
      customerId, invoiceDate: middle, dueDate: middle, lines: [{ productId: product.id, qty: 1, unitPriceMajor: '240.25' }],
    }, crypto.randomUUID(), 'POST', alternate);

    expect(sale.status, await sale.text()).toBe(201);

    for (const preset of [basic, recovery]) {
      expect((await run(preset)).rows).toMatchObject([{ closing: 1240.25 }]);
      expect((await run(preset, { branchId: main })).rows).toMatchObject([{ closing: 1000 }]);
      expect((await run(preset, { branchId: alternate })).rows).toMatchObject([{ closing: 240.25 }]);
    }
  });

  it('exports localized worksheets and PDFs with the same permissions and filters', async () => {
    const { invoice, request, range, orgId, customerId } = await setup();
    const payload = { engineId, presetName: recovery, ...range, customerIds: [customerId], laterPayments: true };

    await invoice();
    await expect(executeReportEngine(db, {
      ...payload, basis: 'accrual', dataset: 'sales', organizationId: orgId, actorRole: 'clerk', actorPermissions: { sales_invoices: ['view'] },
    })).rejects.toThrow(/Invoice/);
    expect((await request('reports/run', { ...payload, presetName: period })).status).toBe(400);
    expect((await request('reports/run', { ...payload, basis: 'cash' })).status).toBe(400);

    for (const locale of ['en', 'roman']) {
      const xlsx = await request('reports/export', { ...payload, locale, format: 'xlsx' });

      expect(xlsx.status).toBe(200);
      const sheet = Buffer.from(await xlsx.arrayBuffer());

      const contents = verifyZipEntries(sheet)['xl/worksheets/sheet1.xml'];

      expect(contents).toContain(locale === 'roman' ? 'Wasooli ka Farq' : 'Recovery Gap');
      expect(contents).toContain('1000');

      const csv = await request('reports/export', { ...payload, locale, format: 'csv' });

      expect(await csv.text()).toContain(locale === 'roman' ? 'Wasooli ka Farq' : 'Recovery Gap');

      const pdf = await request('reports/export', { ...payload, locale, format: 'pdf' });

      expect(pdf.status).toBe(200);
      expect(Buffer.from(await pdf.arrayBuffer()).toString('ascii', 0, 5)).toBe('%PDF-');
    }
  });
});
