import { describe, expect, it } from 'vitest';
import { getStockAdjustmentDetail } from '../modules/inventory/stock-adjustment-detail.query.js';
import { recordStockAdjustment } from '../modules/inventory/stock-adjustment.service.js';
import { assertTenantInvariants } from './tenant-invariants.oracle.js';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Stock Adjustment Detail API (PostgreSQL)', () => {
  it('returns line items, warehouse, lot, qty, and respects hideCostAndMargin for ADI and ADO vouchers', async () => {
    const { orgId, request } = await shop();
    const prodRes = await request('masters/products', {
      code: 'ADJ-DET-1', name: 'Test Battery Cell', productType: 'stock', salePriceMajor: '1500', purchaseCostMajor: '900',
    });

    expect(prodRes.status).toBe(201);

    const prod = ((await prodRes.json()) as { product: { id: string } }).product;

    await recordStockAdjustment(db, {
      organizationId: orgId, productId: prod.id, direction: 'in', qty: 12, unitCostMajor: '900',
      date: today, reference: 'Cycle count gain', idempotencyKey: 'adj-det-in-1',
    });
    await recordStockAdjustment(db, {
      organizationId: orgId, productId: prod.id, direction: 'out', qty: 4,
      date: today, reference: 'Damaged units', idempotencyKey: 'adj-det-out-1',
    });

    const listRes = await request('inventory/adjustments');

    expect(listRes.status).toBe(200);

    const list = (await listRes.json()) as { adjustments: Array<{ id: string; direction: string; itemCount: number }> };
    const inRow = list.adjustments.find((a) => a.direction === 'in');
    const outRow = list.adjustments.find((a) => a.direction === 'out');

    expect(inRow).toBeDefined();
    expect(outRow).toBeDefined();
    expect(inRow?.itemCount).toBe(1);

    const inDetailRes = await request(`inventory/adjustments/${inRow?.id ?? ''}`);

    expect(inDetailRes.status).toBe(200);

    const inDetail = (await inDetailRes.json()) as {
      lines: Array<{ productCode: string; qty: number; unitCost: number | null; lineValue: number | null }>;
      journalLines: Array<{ code: string }>;
    };

    expect(inDetail.lines).toHaveLength(1);
    expect(inDetail.lines[0]).toMatchObject({ productCode: 'ADJ-DET-1', qty: 12, unitCost: 900, lineValue: 10800 });
    expect(inDetail.journalLines.length).toBeGreaterThan(0);

    const outDetailRes = await request(`inventory/adjustments/${outRow?.id ?? ''}`);
    const outDetail = (await outDetailRes.json()) as {
      lines: Array<{ productCode: string; qty: number; unitCost: number | null; lineValue: number | null }>;
    };

    expect(outDetail.lines[0]).toMatchObject({ productCode: 'ADJ-DET-1', qty: 4, unitCost: 900, lineValue: 3600 });

    const maskedDetail = await getStockAdjustmentDetail(db, orgId, inRow?.id ?? '', {
      actorId: '00000000-0000-4000-8000-000000000002', actorRole: 'clerk', hideCostAndMargin: true,
    });

    expect(maskedDetail.hideCostAndMargin).toBe(true);
    expect(maskedDetail.adjustment.totalValue).toBeNull();
    expect(maskedDetail.lines[0]?.unitCost).toBeNull();
    expect(maskedDetail.journalLines).toHaveLength(0);

    await assertTenantInvariants(db, orgId);
  });
});
