import { describe, expect, it } from 'vitest';
import { inventoryCostLayers, withTenantTx } from '@tezaccount/db';
import { queryDashboardStockSqlTx } from '../modules/dashboard/dashboard-metrics-sql.helper.js';
import type { ReportExecutionResult } from '../modules/reports/report-types.js';
import { db, shop, today } from './workflow-shop.fixture.js';

const valuation = 'Stock Valuation (By Location)';
const advanced = 'Advanced Stock Quantity';
const residual = 'Historical carrying amount (no units)';

describe.skipIf(!process.env.RUN_PG_TESTS)('Stock carrying amounts', () => {
  it('keeps signed residuals separate from physical units, respects the cutoff and scopes both valuation reports', async () => {
    const { orgId, request, past, line } = await shop();
    const site = await request('inventory/warehouses', { code: 'SECOND', name: 'Depot' });
    const { warehouse } = await site.json() as { warehouse: { id: string } };
    const { productId } = line;
    const middle = new Date(Date.parse(past) + 86400000).toISOString().slice(0, 10);
    const report = async (presetName: string, filters: object = {}) => {
      const response = await request('reports/run', { engineId: 'inventory_valuation', presetName, toDate: today, ...filters });

      expect(response.status).toBe(200);

      return ((await response.json()) as { report: ReportExecutionResult }).report;
    };
    const dashboard = (at: string) => withTenantTx(db, orgId, tx => queryDashboardStockSqlTx(tx, orgId, at));
    const baseline = await dashboard(today);
    const batch = 'Product Stock (By Location / Batch)';
    const beforeBatch = await report(batch);
    const original = await report(valuation);
    const originalAdvanced = await report(advanced);
    const main = await withTenantTx(db, orgId, async tx => {
      const [first] = await tx.select().from(inventoryCostLayers);

      if (!first?.lotId) {
        throw new Error('Expected a stocked purchase lot');
      }

      const layer = (remainingCostMinor: bigint) => ({
        organizationId: orgId, productId, warehouseId: first.warehouseId, layerDate: middle, sourceType: 'history_residual',
        sourceId: crypto.randomUUID(), qtyInBase: '0', qtyRemainingBase: '0', unitCostMinor: 0n, remainingCostMinor,
      });

      await tx.insert(inventoryCostLayers).values([
        layer(1234n), { ...layer(-1501n), layerDate: today, warehouseId: warehouse.id },
        { ...layer(8000n), sourceType: 'VI', qtyInBase: '1' }, { ...layer(7000n), unitCostMinor: 2n },
        { ...layer(4000n), lotId: first.lotId }, { ...layer(5000n), landedCostPerUnitMinor: 1n }, layer(0n),
      ]);

      return first.warehouseId;
    });

    for (const preset of [valuation, advanced]) {
      expect((await report(preset, { toDate: past })).totals.totalValue).toBe(2400);
      expect((await report(preset, { toDate: middle })).totals.totalValue).toBe(2412.34);
      expect((await report(preset, { warehouseId: main })).totals.totalValue).toBe(2412.34);
      expect((await report(preset, { warehouseId: warehouse.id })).totals.totalValue).toBe(-15.01);
      expect((await report(preset, { productIds: [crypto.randomUUID()] })).rows).toEqual([]);
      expect((await report(preset, { categoryId: crypto.randomUUID() })).rows).toEqual([]);
    }

    expect(await dashboard(past)).toEqual(baseline);
    expect(await dashboard(middle)).toEqual({ ...baseline, stockValuationMinor: 241234n });
    expect(await dashboard(today)).toEqual({ ...baseline, stockValuationMinor: 239733n });

    const current = await report(valuation, { productId });
    const stock = await report(advanced);

    expect(current.totals).toMatchObject({ totalValue: 2397.33, layers: 3 });
    expect(current.rows).toMatchObject([
      original.rows[0],
      { source: residual, date: middle, qty: 0, unitCost: 0, valuation: 12.34 },
      { source: residual, date: today, warehouse: 'Depot', qty: 0, unitCost: 0, valuation: -15.01 },
    ]);
    expect(stock.totals).toMatchObject({ products: 1, totalValue: 2397.33 });
    expect(stock.rows).toMatchObject([
      originalAdvanced.rows[0],
      { source: residual, date: middle, sellable: 0, quarantine: 0, qty: 0, value: 12.34 },
      { source: residual, date: today, sellable: 0, quarantine: 0, qty: 0, value: -15.01 },
    ]);
    expect(stock.columns.map(column => column.key)).toContain('source');
    expect((await report(batch)).rows).toEqual(beforeBatch.rows);
    expect((await report(batch)).totals).toEqual(beforeBatch.totals);
  });
});
