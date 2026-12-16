import { describe, expect, it } from 'vitest';
import type { ReportExecutionResult } from '../modules/reports/report-types.js';
import { assertTenantInvariants } from './tenant-invariants.oracle.js';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Product Families v2 stock, search, and reports', () => {
  it('returns per-warehouse family stock, search metadata, Family Sale Summary, and familyId report filters', async () => {
    const { orgId, request, customerId, supplierId, past, line } = await shop();
    const whRes = await request('inventory/warehouses', { code: 'WH2', name: 'Annex Store' });
    const wh2Id = ((await whRes.json()) as { warehouse: { id: string } }).warehouse.id;
    const genRes = await request('masters/product-families/generate', {
      name: 'Tubular Battery',
      options: [
        { name: 'Voltage', values: ['12V', '24V'] },
        { name: 'Capacity', values: ['100Ah', '150Ah'] },
      ],
      defaults: { productType: 'stock', warrantyCapPolicy: 'sale_relative', defaultCustomerWarrantyDays: 30 },
      items: [
        { code: 'BAT-12-100', name: 'Tubular Battery — 12V / 100Ah', optionValues: { Voltage: '12V', Capacity: '100Ah' }, salePriceMajor: '24000', purchaseCostMajor: '18000' },
        { code: 'BAT-24-150', name: 'Tubular Battery — 24V / 150Ah', optionValues: { Voltage: '24V', Capacity: '150Ah' }, salePriceMajor: '36000', purchaseCostMajor: '28000' },
      ],
    });

    expect(genRes.status).toBe(201);

    const created = (await genRes.json()) as {
      family: { id: string; name: string };
      products: Array<{ id: string; code: string }>;
    };
    const [b1Id, b2Id] = [created.products[0]?.id ?? '', created.products[1]?.id ?? ''];

    expect((await request('purchases/bills', {
      supplierId, billDate: past,
      lines: [
        { productId: b1Id, qty: 10, unitCostMajor: '18000', taxRatePct: 0, supplierWarrantyDays: 90 },
        { productId: b2Id, qty: 6, unitCostMajor: '28000', taxRatePct: 0, supplierWarrantyDays: 90 },
      ],
    })).status).toBe(201);

    const whList = (await (await request('inventory/warehouses-overview')).json()) as {
      warehouses: Array<{ id: string; isDefault: boolean }>;
    };
    const mainWhId = whList.warehouses.find((w) => w.isDefault)?.id ?? '';

    expect((await request('inventory/transfers', {
      transferDate: today, fromWarehouseId: mainWhId, toWarehouseId: wh2Id, productId: b1Id, qty: 3,
    })).status).toBe(201);

    const famMain = (await (await request(`masters/product-families?warehouseId=${mainWhId}`)).json()) as {
      families: Array<{ id: string; members: Array<{ id: string; stockOnHand: number }> }>;
    };
    const famWh2 = (await (await request(`masters/product-families?warehouseId=${wh2Id}`)).json()) as {
      families: Array<{ id: string; members: Array<{ id: string; stockOnHand: number }> }>;
    };

    expect(famMain.families[0]?.members.find((m) => m.id === b1Id)?.stockOnHand).toBe(7);
    expect(famWh2.families[0]?.members.find((m) => m.id === b1Id)?.stockOnHand).toBe(3);
    expect(famWh2.families[0]?.members.find((m) => m.id === b2Id)?.stockOnHand).toBe(0);

    const search = (await (await request('masters/search?type=products&q=BAT-12-100')).json()) as {
      items: Array<{ id: string; familyId: string | null; familyName: string | null; optionValues: Record<string, string> | null }>;
    };

    expect(search.items[0]).toMatchObject({
      id: b1Id, familyId: created.family.id, familyName: 'Tubular Battery',
      optionValues: { Voltage: '12V', Capacity: '100Ah' },
    });

    expect((await request('sales/invoices', {
      customerId, invoiceDate: today,
      lines: [
        { productId: b1Id, qty: 2, unitPriceMajor: '24000' },
        { productId: b2Id, qty: 1, unitPriceMajor: '36000' },
        { productId: line.productId, qty: 1, unitPriceMajor: '1000' },
      ],
    })).status).toBe(201);

    const famSummary = (await (await request('reports/run', {
      engineId: 'sales_register', presetName: 'sales_families',
    })).json()) as { report: ReportExecutionResult };

    expect(famSummary.report.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ family: 'Tubular Battery', soldQty: 3, qty: 3, total: 84000 }),
      expect.objectContaining({ family: 'No Family', familyValueCode: 'unassigned_family', soldQty: 1, total: 1000 }),
    ]));

    const scopedSales = (await (await request('reports/run', {
      engineId: 'sales_register', presetName: 'sales_products', familyIds: [created.family.id],
    })).json()) as { report: ReportExecutionResult };

    expect(scopedSales.report.rows).toHaveLength(2);
    expect(scopedSales.report.totals.total).toBe(84000);

    const prodList = (await (await request('reports/run', {
      engineId: 'inventory_valuation', presetName: 'products_list', familyId: created.family.id,
    })).json()) as { report: ReportExecutionResult };

    expect(prodList.report.rows).toHaveLength(2);
    expect(prodList.report.rows[0]).toMatchObject({ family: 'Tubular Battery' });

    expect((await request('reports/export', {
      engineId: 'sales_register', presetName: 'sales_families', format: 'csv', locale: 'roman',
    })).status).toBe(200);

    expect((await request('reports/run', {
      engineId: 'financial_statements', presetName: 'trial_balance', familyId: created.family.id,
    })).status).toBe(400);

    await assertTenantInvariants(db, orgId, 'product families v2 reports');
  });
});
