import { eq, sql } from 'drizzle-orm';
import { expect } from 'vitest';
import { inventoryCostLayers, stockLots, type TezAccountDb, withTenantTx } from '@tezaccount/db';
import { db, shop, today } from './workflow-shop.fixture.js';

export async function checkHistoricalStock(admin: TezAccountDb) {
  const { orgId, request, supplierId, past, line } = await shop();
  const lotId = crypto.randomUUID();
  const old = await withTenantTx(db, orgId, async tx => {
    const [layer] = await tx.select().from(inventoryCostLayers).where(eq(inventoryCostLayers.productId, line.productId));

    if (!layer) {
      throw new Error('Missing fixture layer');
    }

    await tx.insert(stockLots).values({
      id: lotId, organizationId: orgId, productId: line.productId, warehouseId: layer.warehouseId, supplierId,
      sourceDocType: 'history_pool', lotCode: 'POOLED', receivedDate: today, qtyReceivedBase: '2', qtyRemainingBase: '2',
    });
    await tx.insert(inventoryCostLayers).values({
      lotId,
      organizationId: orgId, productId: line.productId, warehouseId: layer.warehouseId, layerDate: today,
      sourceType: 'history_pool', sourceId: crypto.randomUUID(), qtyInBase: '2', qtyRemainingBase: '2',
      unitCostMinor: 500n, remainingCostMinor: 1000n,
    });

    return layer;
  });
  const productId = line.productId;
  const wh = old.warehouseId;

  await admin.execute(sql`
    INSERT INTO imported.movements
      (organization_id, id, doc_type, effective_date, product_id, warehouse_id, quantity, value_minor, source_document, reference)
    VALUES
      (${orgId}, gen_random_uuid(), 'OS', ${past}, ${productId}, ${wh}, 3, 1000, gen_random_uuid(), 'Start'),
      (${orgId}, gen_random_uuid(), 'ADO', ${today}, ${productId}, ${wh}, -1, 0, gen_random_uuid(), 'No cost'),
      (gen_random_uuid(), gen_random_uuid(), 'OS', ${past}, ${productId}, ${wh}, 8, 9999, gen_random_uuid(), 'Other')
  `);

  const run = async (presetName: string, toDate: string, filters = {}) => {
    const response = await request('reports/run', {
      engineId: 'inventory_valuation', presetName, toDate, productId, ...filters,
    });

    expect(response.status, await response.clone().text()).toBe(200);

    return (await response.json() as { report: { rows: object[]; totals: Record<string, number> } }).report;
  };

  expect((await run('Stock Movement', today)).totals).toMatchObject({ netQuantity: 14, movements: 3 });
  expect((await run('Stock Movement', today, { fromDate: today })).totals).toMatchObject({ netQuantity: -1 });
  expect((await run('Opening Stock', today)).rows).toMatchObject([{ qty: 3 }]);
  expect((await run('Stock Adjustment Detail (By Date)', today)).rows).toMatchObject([{ qty: -1, document: 'No cost' }]);
  expect((await run('Stock Valuation (By Location)', past)).totals.totalValue).toBe(2410);
  expect((await run('Stock Valuation (By Location)', today)).totals.totalValue).toBe(2410);
  expect((await run('Product Stock Sales Purchases Summary', today, { fromDate: today })).rows)
    .toMatchObject([{ opening: 15, closing: 14, other: -1 }]);

  const attempted = await request('purchases/credits', {
    supplierId, productId, lotId, creditDate: today, qty: 1, reason: 'Damaged in transit',
  });

  expect(attempted.status).toBe(409);
  expect(await attempted.text()).toContain('HISTORICAL_SUPPLIER_UNKNOWN');
  const page = await request('inventory/adjustments?q=No%20cost&direction=out');

  expect(await page.json()).toMatchObject({ totalAdjustments: 1, filteredTotalValue: 0, adjustments: [{ voucherNo: 'No cost' }] });
}
