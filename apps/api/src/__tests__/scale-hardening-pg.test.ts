import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { addDaysIso } from '@tezaccount/accounting-core';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import type { ReportExecutionResult } from '../modules/reports/report-types.js';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Scale hardening: Khata single-scan, SQL sales summaries, and indexes', () => {
  it('serves Khata page balances, out-of-range fallback totals, extra customerId balance, and legacy totals identically', async () => {
    const { request, customerId: custA, line, past } = await shop();
    const custB = ((await (await request('masters/customers', { businessName: 'Beta Motors', creditLimitMajor: '999999' })).json()) as { customer: { id: string } }).customer.id;
    const custC = ((await (await request('masters/customers', { businessName: 'Gamma Spares', creditLimitMajor: '999999' })).json()) as { customer: { id: string } }).customer.id;

    expect((await request('sales/invoices', { customerId: custA, invoiceDate: past, reference: 'UNIQUE-TRGM-REF-99', lines: [{ productId: line.productId, qty: 5, unitPriceMajor: '1000' }] })).status).toBe(201);
    expect((await request('sales/invoices', { customerId: custB, invoiceDate: past, lines: [{ productId: line.productId, qty: 2, unitPriceMajor: '1000' }] })).status).toBe(201);

    const invCRes = await request('sales/invoices', { customerId: custC, invoiceDate: past, lines: [{ productId: line.productId, qty: 1, unitPriceMajor: '1000' }] });

    expect(invCRes.status).toBe(201);

    const { invoiceId: invC } = (await invCRes.json()) as { invoiceId: string };

    expect((await request('sales/tranches', {
      customerId: custC, invoiceId: invC, paymentDate: today, amountMajor: 400,
      paymentMode: 'cash', bankAccountCode: NOMINAL_CODES.CASH_ON_HAND, allocationMode: 'pro_rata',
    })).status).toBe(201);

    type KhataResp = {
      totalCustomers: number;
      summary: { youWillGet: number; cashCollected: number };
      customers: Array<{ id: string; openReceivable: number; invoices: unknown[] }>;
    };

    const page1 = (await (await request('khata/overview?limit=1&offset=0&slim=1')).json()) as KhataResp;

    expect(page1.totalCustomers).toBe(3);
    expect(page1.summary.youWillGet).toBe(7600);
    expect(page1.summary.cashCollected).toBe(400);
    expect(page1.customers).toHaveLength(1);
    expect(page1.customers[0]).toMatchObject({ id: custA, openReceivable: 5000 });

    const pastEnd = (await (await request('khata/overview?limit=1&offset=99&slim=1')).json()) as KhataResp;

    expect(pastEnd.totalCustomers).toBe(3);
    expect(pastEnd.summary.youWillGet).toBe(7600);
    expect(pastEnd.customers).toHaveLength(0);

    const withExtra = (await (await request(`khata/overview?limit=1&offset=0&slim=1&customerId=${custC}`)).json()) as KhataResp;

    expect(withExtra.customers).toHaveLength(2);
    expect(withExtra.customers.find((c) => c.id === custC)).toMatchObject({ openReceivable: 600 });
    expect(withExtra.customers.find((c) => c.id === custC)?.invoices).toHaveLength(1);
    expect(withExtra.customers.find((c) => c.id === custA)).toMatchObject({ openReceivable: 5000 });

    const legacy = (await (await request('khata/overview')).json()) as KhataResp;

    expect(legacy.summary.youWillGet).toBe(7600);
    expect(legacy.summary.cashCollected).toBe(400);

    const trgmSearch = (await (await request('sales/invoices?limit=10&q=UNIQUE-TRGM-REF-99')).json()) as {
      invoices: Array<{ reference?: string }>;
      totalInvoices: number;
    };

    expect(trgmSearch.totalInvoices).toBe(1);
    expect(trgmSearch.invoices[0]?.reference).toBe('UNIQUE-TRGM-REF-99');

    const byCustomerSearch = (await (await request('sales/invoices?limit=10&slim=1&q=Beta+Motors')).json()) as {
      invoices: Array<{ customerId: string }>;
      totalInvoices: number;
    };

    expect(byCustomerSearch.totalInvoices).toBe(1);
    expect(byCustomerSearch.invoices[0]?.customerId).toBe(custB);
  });

  it('matches line detail totals across SQL product, category, family, customer history, and customer sales summaries', async () => {
    const { request, customerId, supplierId, line, past } = await shop();
    const invDate = addDaysIso(past, 1);
    const cat = ((await (await request('masters/categories', { name: 'Filters' })).json()) as { category: { id: string } }).category;
    const famRes = await request('masters/product-families/generate', {
      name: 'Oil Filters',
      options: [{ name: 'Grade', values: ['Standard'] }],
      defaults: { productType: 'stock', categoryId: cat.id, warrantyCapPolicy: 'sale_relative', defaultCustomerWarrantyDays: 30 },
      items: [{ code: 'FLT-1', name: 'Oil Filter', optionValues: { Grade: 'Standard' }, purchaseCostMajor: '100', salePriceMajor: '250.50' }],
    });

    expect(famRes.status, await famRes.clone().text()).toBe(201);

    const { products: famProducts } = (await famRes.json()) as { products: Array<{ id: string }> };
    const prod2 = { id: famProducts[0]?.id ?? '' };

    expect((await request('purchases/bills', {
      supplierId, billDate: past, lines: [{ productId: prod2.id, qty: 10, unitCostMajor: '100' }],
    })).status).toBe(201);

    const invRes = await request('sales/invoices', {
      customerId, invoiceDate: invDate,
      lines: [
        { productId: line.productId, qty: 2, unitPriceMajor: '500', taxRatePct: 10 },
        { productId: prod2.id, qty: 4, unitPriceMajor: '250.50', discountPct: 5 },
      ],
    });

    expect(invRes.status).toBe(201);

    const { invoiceId } = (await invRes.json()) as { invoiceId: string };

    expect((await request('sales/credits', {
      invoiceId, creditDate: today, restockType: 'good_stock', lines: [{ productId: prod2.id, qty: 1 }],
    })).status).toBe(201);

    /* Verify renamed product preserves sold code/name */
    expect((await request(`masters/products/${prod2.id}`, { code: 'FLT-RENAMED', name: 'Renamed Filter' }, crypto.randomUUID(), 'PATCH')).status).toBe(200);

    const run = async (presetName: string, extra = {}) => {
      const res = await request('reports/run', { engineId: 'sales_register', presetName, ...extra });

      expect(res.status, await res.clone().text()).toBe(200);

      return ((await res.json()) as { report: ReportExecutionResult }).report;
    };

    const detail = await run('sales_detail');
    const byProd = await run('sales_products');
    const byCat = await run('sales_categories');
    const byFam = await run('sales_families');
    const hist = await run('sales_customer_history');
    const byCust = await run('sales_by_customer');

    for (const rpt of [byProd, byCat, byFam, hist, byCust]) {
      expect(rpt.totals.total).toBe(detail.totals.total);
    }

    expect(byProd.totals.units).toBe(5);
    expect(byProd.rows).toContainEqual(expect.objectContaining({ code: 'FLT-1', product: 'Oil Filter', qty: 3 }));
    expect(hist.rows).toContainEqual(expect.objectContaining({ code: 'FLT-1', product: 'Oil Filter', qty: 3 }));
    expect(byCat.rows).toContainEqual(expect.objectContaining({ category: 'Filters', soldQty: 4, returnedQty: 1, qty: 3 }));
    expect(byCat.rows).toContainEqual(expect.objectContaining({ category: 'Uncategorized', categoryValueCode: 'uncategorized', qty: 2 }));
    expect(byFam.rows).toContainEqual(expect.objectContaining({ family: 'Oil Filters', qty: 3 }));
    expect(byFam.rows).toContainEqual(expect.objectContaining({ family: 'No Family', familyValueCode: 'unassigned_family', qty: 2 }));
    expect(byCust.rows).toMatchObject([{ customer: 'Customer One', invoiceCount: 1, total: detail.totals.total }]);

    const creditOnlyHist = await run('sales_customer_history', { fromDate: today });

    expect(creditOnlyHist.rows).toMatchObject([{
      code: 'FLT-1', firstSale: null, lastSale: null, invoiceCount: 0, soldQty: 0, returnedQty: 1, qty: -1,
    }]);
  });

  it('maintains scale covering/trigram indexes and drops redundant duplicate indexes', async () => {
    const res = await db.execute<{ indexname: string }>(sql`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
    `);
    const names = new Set(res.rows.map((r) => r.indexname));

    for (const required of [
      'idx_jl_org_party_cov', 'idx_jl_org_project_active', 'idx_jl_org_entry_cov', 'idx_jl_org_account_cov',
      'idx_si_org_open_ar', 'idx_vi_org_open_ap', 'idx_sil_org_invoice_cov', 'idx_sr_org_active_cash',
      'idx_inv_slices_org_open',
    ]) {
      expect(names.has(required), `missing index ${required}`).toBe(true);
    }

    for (const removed of [
      'idx_jl_org_entry', 'idx_jl_org_account', 'idx_jl_org_party', 'idx_jl_org_project', 'idx_sil_org_invoice',
      'idx_si_search_trgm', 'idx_sr_search_trgm', 'idx_je_org_cashflow_date',
    ]) {
      expect(names.has(removed), `stale duplicate index ${removed}`).toBe(false);
    }
  });
});
