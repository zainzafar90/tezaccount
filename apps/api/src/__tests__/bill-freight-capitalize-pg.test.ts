import { and, eq } from 'drizzle-orm';
import { accounts, inventoryCostLayers, journalLines, landedCosts, withTenantTx } from '@tezaccount/db';
import { describe, expect, it } from 'vitest';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { voidSupplierBill } from '../modules/purchases/purchase-void.service.js';
import { assertTenantInvariants } from './tenant-invariants.oracle.js';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Supplier Bill same-bill freight capitalization (PostgreSQL)', () => {
  it('capitalizes freight pro-rata by value into FIFO stock layers, nets clearing to zero, and allows clean void when unconsumed', async () => {
    const { orgId, request, supplierId, past } = await shop();
    const r1 = await request('masters/products', { code: 'FRT-A', name: 'Panel High', productType: 'stock', salePriceMajor: '5000', purchaseCostMajor: '3000' });
    const r2 = await request('masters/products', { code: 'FRT-B', name: 'Panel Low', productType: 'stock', salePriceMajor: '2000', purchaseCostMajor: '1000' });
    const p1 = ((await r1.json()) as { product: { id: string } }).product;
    const p2 = ((await r2.json()) as { product: { id: string } }).product;

    const billRes = await request('purchases/bills', {
      supplierId,
      billDate: past,
      lines: [
        { productId: p1.id, qty: 10, unitCostMajor: '3000', taxRatePct: 0, supplierWarrantyDays: 90 },
        { productId: p2.id, qty: 10, unitCostMajor: '1000', taxRatePct: 0, supplierWarrantyDays: 90 },
      ],
      expenseLines: [
        { lineRole: 'capitalize_stock', allocationMethod: 'by_value', description: 'Air Freight', amountMajor: '4000', taxRatePct: 0 },
      ],
    });

    expect(billRes.status).toBe(201);

    const { bill } = (await billRes.json()) as { bill: { id: string; billNumber: string } };
    const state = await withTenantTx(db, orgId, async (tx) => {
      const layers = await tx.select().from(inventoryCostLayers).where(and(eq(inventoryCostLayers.organizationId, orgId), eq(inventoryCostLayers.sourceId, bill.id)));
      const [clearing] = await tx.select().from(accounts).where(and(eq(accounts.organizationId, orgId), eq(accounts.code, NOMINAL_CODES.LANDED_COST_CLEARING)));
      const clearingLines = clearing
        ? await tx.select().from(journalLines).where(and(eq(journalLines.organizationId, orgId), eq(journalLines.accountId, clearing.id)))
        : [];
      const lnd = await tx.select().from(landedCosts).where(and(eq(landedCosts.organizationId, orgId), eq(landedCosts.reference, bill.billNumber)));

      return { layers, clearingLines, lnd };
    });

    const layerA = state.layers.find((l) => l.productId === p1.id);
    const layerB = state.layers.find((l) => l.productId === p2.id);

    expect(layerA?.landedCostPerUnitMinor).toBe(30_000n);
    expect(layerA?.remainingCostMinor).toBe(3_300_000n);
    expect(layerB?.landedCostPerUnitMinor).toBe(10_000n);
    expect(layerB?.remainingCostMinor).toBe(1_100_000n);

    const clearingNet = state.clearingLines.reduce((s, l) => s + l.debitBaseMinor - l.creditBaseMinor, 0n);

    expect(clearingNet).toBe(0n);
    expect(state.lnd).toHaveLength(1);

    await assertTenantInvariants(db, orgId);

    const voided = await voidSupplierBill(db, {
      organizationId: orgId,
      billId: bill.id,
      voidDate: today,
      reason: 'Entered on wrong supplier',
      idempotencyKey: 'frt-bill-void-1',
    });

    expect(voided.billId).toBe(bill.id);
    expect(voided.reversalVoucherNo).toBeTruthy();

    await assertTenantInvariants(db, orgId);
  });

  it('allocates freight equally per unit when allocationMethod is by_qty', async () => {
    const { orgId, request, supplierId, past } = await shop();
    const r1 = await request('masters/products', { code: 'QTY-A', name: 'Flex Cable', productType: 'stock', salePriceMajor: '500', purchaseCostMajor: '200' });
    const r2 = await request('masters/products', { code: 'QTY-B', name: 'OLED Screen', productType: 'stock', salePriceMajor: '9000', purchaseCostMajor: '6000' });
    const p1 = ((await r1.json()) as { product: { id: string } }).product;
    const p2 = ((await r2.json()) as { product: { id: string } }).product;

    const billRes = await request('purchases/bills', {
      supplierId,
      billDate: past,
      lines: [
        { productId: p1.id, qty: 10, unitCostMajor: '200', taxRatePct: 0, supplierWarrantyDays: 90 },
        { productId: p2.id, qty: 10, unitCostMajor: '6000', taxRatePct: 0, supplierWarrantyDays: 90 },
      ],
      expenseLines: [
        { lineRole: 'capitalize_stock', allocationMethod: 'by_qty', description: 'Local Cargo', amountMajor: '2000', taxRatePct: 0 },
      ],
    });

    expect(billRes.status).toBe(201);

    const { bill } = (await billRes.json()) as { bill: { id: string } };
    const layers = await withTenantTx(db, orgId, async (tx) =>
      tx.select().from(inventoryCostLayers).where(and(eq(inventoryCostLayers.organizationId, orgId), eq(inventoryCostLayers.sourceId, bill.id)))
    );

    expect(layers.find((l) => l.productId === p1.id)?.landedCostPerUnitMinor).toBe(10_000n);
    expect(layers.find((l) => l.productId === p2.id)?.landedCostPerUnitMinor).toBe(10_000n);

    await assertTenantInvariants(db, orgId);
  });
});
