import { describe, expect, it } from 'vitest';
import type { ReportExecutionResult } from '../modules/reports/report-types.js';
import { shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Multi-select filters across Products, Claims, Registers, Stock History, and Reports', () => {
  it('filters Products by multiple categories (with subtrees), Business Units, and Brands, plus multi-value register and report filters', async () => {
    const f = await shop();
    const post = async <T>(path: string, data: object): Promise<T> => {
      const res = await f.request(path, data);

      expect([200, 201], await res.clone().text()).toContain(res.status);

      return await res.json() as T;
    };

    const { businessUnits } = await (await f.request('masters')).json() as { businessUnits: Array<{ id: string }> };
    const { warehouses } = await (await f.request('inventory/warehouses')).json() as { warehouses: Array<{ id: string }> };
    const unitAId = businessUnits[0]?.id ?? '';
    const warehouseId = warehouses[0]?.id ?? '';
    const { businessUnit: unitB } = await post<{ businessUnit: { id: string; name: string } }>('masters/business-units', {
      name: 'Inverters', code: 'INV', priorityRank: 2, colorHex: '#2563EB',
    });
    const { businessUnit: unitC } = await post<{ businessUnit: { id: string; name: string } }>('masters/business-units', {
      name: 'Cables', code: 'CAB', priorityRank: 3, colorHex: '#059669',
    });
    const { category: catA } = await post<{ category: { id: string } }>('masters/categories', { name: 'Solar Root' });
    const { category: catAChild } = await post<{ category: { id: string } }>('masters/categories', { name: 'Mono Panels', parentId: catA.id });
    const { category: catB } = await post<{ category: { id: string } }>('masters/categories', { name: 'Lithium Storage' });
    const { category: catC } = await post<{ category: { id: string } }>('masters/categories', { name: 'Accessories Only' });
    const brandA = await post<{ id: string }>('masters/brands', { action: 'create', name: 'Longi', commissionRateBps: 0 });
    const brandB = await post<{ id: string }>('masters/brands', { action: 'create', name: 'Inverex', commissionRateBps: 0 });
    const { product: prodA } = await post<{ product: { id: string; code: string } }>('masters/products', {
      code: 'MS-A', name: 'Mono 550W', salePriceMajor: '1000', purchaseCostMajor: '700',
      defaultBusinessUnitId: unitAId, categoryId: catAChild.id,
    });
    const { product: prodB } = await post<{ product: { id: string; code: string } }>('masters/products', {
      code: 'MS-B', name: 'Hybrid 5kW', salePriceMajor: '2000', purchaseCostMajor: '1400',
      defaultBusinessUnitId: unitB.id, categoryId: catB.id,
    });
    const { product: prodC } = await post<{ product: { id: string; code: string } }>('masters/products', {
      code: 'MS-C', name: 'DC Wire', salePriceMajor: '300', purchaseCostMajor: '150',
      defaultBusinessUnitId: unitC.id, categoryId: catC.id,
    });

    const assignA = await f.request('masters/brands/assign', { brandId: brandA.id, codes: [prodA.code] });
    const assignB = await f.request('masters/brands/assign', { brandId: brandB.id, codes: [prodB.code] });

    expect(assignA.status).toBe(200);
    expect(assignB.status).toBe(200);

    const byCats = await (await f.request(`masters?entity=products&limit=50&categoryIds=${catA.id},${catB.id}`)).json() as { products: Array<{ id: string }> };

    expect(new Set(byCats.products.map((p) => p.id))).toEqual(new Set([prodA.id, prodB.id]));

    const byUnits = await (await f.request(`masters?entity=products&limit=50&businessUnitIds=${unitB.id},${unitC.id}`)).json() as { products: Array<{ id: string }> };

    expect(new Set(byUnits.products.map((p) => p.id))).toEqual(new Set([prodB.id, prodC.id]));

    const byBrands = await (await f.request(`masters?entity=products&limit=50&brandIds=${brandA.id},${brandB.id}`)).json() as { products: Array<{ id: string }> };

    expect(new Set(byBrands.products.map((p) => p.id))).toEqual(new Set([prodA.id, prodB.id]));
    expect((await f.request('masters?entity=products&categoryIds=bad-uuid')).status).toBe(400);

    const { customer: custB } = await post<{ customer: { id: string } }>('masters/customers', { businessName: 'Second Buyer' });
    const { customer: custC } = await post<{ customer: { id: string } }>('masters/customers', { businessName: 'Third Buyer' });

    await post('inventory/adjustments', { productId: prodA.id, date: today, direction: 'in', qty: 5, unitCostMajor: '700' });
    await post('inventory/adjustments', { productId: prodB.id, date: today, direction: 'in', qty: 5, unitCostMajor: '1400' });
    const invA = await post<{ invoiceId: string; invoiceNumber: string }>('sales/invoices', {
      customerId: f.customerId, invoiceDate: today,
      lines: [{ productId: prodA.id, qty: 1, unitPriceMajor: '1000', taxRatePct: 0 }],
      inlineReceipt: { paymentMode: 'cash', amountMajor: '1000' },
    });
    const invB = await post<{ invoiceId: string; invoiceNumber: string }>('sales/invoices', {
      customerId: custB.id, invoiceDate: today,
      lines: [
        { productId: prodA.id, qty: 1, unitPriceMajor: '1000', taxRatePct: 0 },
        { productId: prodB.id, qty: 1, unitPriceMajor: '2000', taxRatePct: 0 },
      ],
    });

    await post('sales/invoices', {
      customerId: custC.id, invoiceDate: today,
      lines: [{ productId: prodB.id, qty: 1, unitPriceMajor: '2000', taxRatePct: 0 }],
    });

    const tradeRes = await f.request(`sales/all?kinds=SI,SR&statuses=approved,paid,posted&partyIds=${f.customerId},${custB.id}`);

    expect(tradeRes.status, await tradeRes.clone().text()).toBe(200);
    const trade = await tradeRes.json() as { rows: Array<{ kind: string; number: string }> };

    expect(trade.rows.some((r) => r.number === invA.invoiceNumber)).toBe(true);
    expect(trade.rows.some((r) => r.number === invB.invoiceNumber)).toBe(true);
    expect(trade.rows.some((r) => r.kind === 'SR')).toBe(true);

    const salesRes = await f.request(`sales/invoices?limit=50&statusFilters=paid&documentStatuses=approved&customerIds=${f.customerId},${custB.id}`);

    expect(salesRes.status).toBe(200);
    const salesData = await salesRes.json() as { invoices: Array<{ invoiceNumber: string }> };

    expect(new Set(salesData.invoices.map((i) => i.invoiceNumber))).toEqual(new Set([invA.invoiceNumber, invB.invoiceNumber]));

    const histRes = await f.request(`inventory/stock-history?warehouseIds=${warehouseId}&balances=available,depleted`);

    expect(histRes.status, await histRes.clone().text()).toBe(200);
    const hist = await histRes.json() as { total: number };

    expect(hist.total).toBeGreaterThanOrEqual(2);

    const agingRes = await f.request('reports/run', {
      engineId: 'receivables_aging', presetName: 'Aged Debtors Detail (By Date)',
      toDate: today, partyIds: [f.customerId, custB.id],
    });

    expect(agingRes.status, await agingRes.clone().text()).toBe(200);
    const aging = (await agingRes.json() as { report: ReportExecutionResult }).report;

    expect(aging.rows.map((r) => r.number)).toEqual([invB.invoiceNumber]);

    const regRes = await f.request('reports/run', {
      engineId: 'sales_register', presetName: 'Sale Invoices/Credits (By Date)',
      fromDate: today, toDate: today, customerIds: [custB.id],
      businessUnitIds: [unitAId, unitB.id],
    });

    expect(regRes.status, await regRes.clone().text()).toBe(200);
    const reg = (await regRes.json() as { report: ReportExecutionResult }).report;
    const invRow = reg.rows.find((r) => r.number === invB.invoiceNumber);

    expect(invRow?.total).toBe(3000);
    expect(invRow?.balance).toBe(3000);
  });
});
