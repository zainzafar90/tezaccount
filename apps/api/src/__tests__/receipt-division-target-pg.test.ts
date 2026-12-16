import { describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { businessUnits, invoiceUnitSlices, receiptUnitAllocations, withTenantTx } from '@tezaccount/db';
import { toMinor } from '@tezaccount/shared';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Single-division sales receipts and register visibility', () => {
  it('applies targeted receipts strictly to one Business Unit across single, multi-invoice, batch, and void flows', async () => {
    const { orgId, customerId, supplierId, past, line, request } = await shop();
    const otherShop = await shop();
    const [unitA] = await withTenantTx(db, orgId, (tx) => tx.select({ id: businessUnits.id, name: businessUnits.name })
      .from(businessUnits).where(eq(businessUnits.isDefault, true)).limit(1));
    const [otherUnit] = await withTenantTx(db, otherShop.orgId, (tx) => tx.select({ id: businessUnits.id })
      .from(businessUnits).where(eq(businessUnits.isDefault, true)).limit(1));
    const { businessUnit: unitB } = await (await request('masters/business-units', {
      code: 'PANELS', name: 'Panels & Displays', colorHex: '#2563EB', priorityRank: 20, isDefault: false,
    })).json() as { businessUnit: { id: string; name: string } };
    const { product: panelProd } = await (await request('masters/products', {
      code: 'PNL-1', name: 'Display Panel', defaultBusinessUnitId: unitB.id, productType: 'stock',
      purchaseCostMajor: '1000', salePriceMajor: '4000',
    })).json() as { product: { id: string } };

    expect(unitA).toBeTruthy();
    expect(otherUnit).toBeTruthy();
    expect((await request('purchases/bills', {
      supplierId, billDate: past, lines: [{ productId: panelProd.id, qty: 10, unitCostMajor: '1000', taxRatePct: 0 }],
    })).status).toBe(201);

    const inv1 = await (await request('sales/invoices', {
      customerId, invoiceDate: past,
      lines: [
        { productId: line.productId, businessUnitId: unitA?.id, qty: 5, unitPriceMajor: '1000', taxRatePct: 0 },
        { productId: panelProd.id, businessUnitId: unitB.id, qty: 2, unitPriceMajor: '4000', taxRatePct: 0 },
      ],
    })).json() as { invoiceId: string; invoiceNumber: string };
    const inv2 = await (await request('sales/invoices', {
      customerId, invoiceDate: today,
      lines: [
        { productId: line.productId, businessUnitId: unitA?.id, qty: 2, unitPriceMajor: '1000', taxRatePct: 0 },
        { productId: panelProd.id, businessUnitId: unitB.id, qty: 1, unitPriceMajor: '4000', taxRatePct: 0 },
      ],
    })).json() as { invoiceId: string; invoiceNumber: string };

    const sliceRemaining = async (docId: string, unitId: string) => {
      const [row] = await withTenantTx(db, orgId, (tx) => tx.select({ remaining: invoiceUnitSlices.remainingAmountMinor })
        .from(invoiceUnitSlices)
        .where(and(eq(invoiceUnitSlices.documentType, 'SI'), eq(invoiceUnitSlices.documentId, docId), eq(invoiceUnitSlices.businessUnitId, unitId))));

      return row?.remaining ?? 0n;
    };

    /* Single-invoice targeted receipt: 5000 to Panels only leaves unitA untouched */
    const idemKey = crypto.randomUUID();
    const r1Res = await request('sales/tranches', {
      customerId, invoiceId: inv1.invoiceId, businessUnitId: unitB.id, paymentDate: today,
      amountMajor: '5000.00', paymentMode: 'cash', allocationMode: 'pro_rata',
    }, idemKey);

    expect(r1Res.status).toBe(201);
    const r1 = await r1Res.json() as { receiptId: string; voucherNo: string };

    expect(await sliceRemaining(inv1.invoiceId, unitA?.id ?? '')).toBe(toMinor('5000'));
    expect(await sliceRemaining(inv1.invoiceId, unitB.id)).toBe(toMinor('3000'));

    /* Same idempotency key with different businessUnitId returns 409 */
    const conflictRes = await request('sales/tranches', {
      customerId, invoiceId: inv1.invoiceId, businessUnitId: unitA?.id, paymentDate: today,
      amountMajor: '5000.00', paymentMode: 'cash', allocationMode: 'pro_rata',
    }, idemKey);

    expect(conflictRes.status).toBe(409);

    /* Multi-invoice FIFO for Panels only: 8000 settles inv1 (3000) + inv2 (4000), 1000 advance, zero spillover to unitA */
    const r2Res = await request('sales/tranches', {
      customerId, businessUnitId: unitB.id, paymentDate: today,
      amountMajor: '8000.00', paymentMode: 'cash', allocationMode: 'pro_rata',
    });

    expect(r2Res.status).toBe(201);
    const r2 = await r2Res.json() as { receiptId: string };

    expect(await sliceRemaining(inv1.invoiceId, unitA?.id ?? '')).toBe(toMinor('5000'));
    expect(await sliceRemaining(inv1.invoiceId, unitB.id)).toBe(0n);
    expect(await sliceRemaining(inv2.invoiceId, unitA?.id ?? '')).toBe(toMinor('2000'));
    expect(await sliceRemaining(inv2.invoiceId, unitB.id)).toBe(0n);

    /* Receipts register exposes settled divisions and active businessUnits */
    const reg = await (await request('sales/receipts', undefined, undefined, 'GET')).json() as {
      businessUnits: Array<{ id: string; name: string }>;
      receipts: Array<{ id: string; divisions: string[]; unallocated: number }>;
    };

    expect(reg.businessUnits.map((u) => u.id)).toContain(unitB.id);
    expect(reg.receipts.find((row) => row.id === r1.receiptId)?.divisions).toEqual(['Panels & Displays']);
    expect(reg.receipts.find((row) => row.id === r2.receiptId)).toMatchObject({ divisions: ['Panels & Displays'], unallocated: 1000 });

    /* Rejections: no remaining Panels balance, manual+businessUnitId, cross-tenant businessUnitId */
    expect((await request('sales/tranches', {
      customerId, businessUnitId: unitB.id, paymentDate: today, amountMajor: '100', paymentMode: 'cash', allocationMode: 'pro_rata',
    })).status).toBe(400);
    expect((await request('sales/tranches', {
      customerId, invoiceId: inv1.invoiceId, businessUnitId: unitA?.id, paymentDate: today,
      amountMajor: '100', paymentMode: 'cash', allocationMode: 'manual',
      manualSplits: [{ businessUnitId: unitA?.id ?? '', amountMajor: '100' }],
    })).status).toBe(400);
    expect((await request('sales/tranches', {
      customerId, businessUnitId: otherUnit?.id, paymentDate: today, amountMajor: '100', paymentMode: 'cash', allocationMode: 'pro_rata',
    })).status).toBe(404);

    /* Batch receipt rows with businessUnitId settles only unitA */
    const batchRes = await request('sales/tranches/batch', {
      paymentDate: today, allowAdvance: false,
      rows: [{ customerId, businessUnitId: unitA?.id, amountMajor: '6000.00' }],
    });

    expect(batchRes.status).toBe(201);
    expect(await sliceRemaining(inv1.invoiceId, unitA?.id ?? '')).toBe(0n);
    expect(await sliceRemaining(inv2.invoiceId, unitA?.id ?? '')).toBe(toMinor('1000'));

    /* Voiding r1 restores only Panels slice on inv1 */
    expect((await request(`sales/receipts/${r1.receiptId}/void`, { voidDate: today, reason: 'Division reversal check' })).status).toBe(200);
    expect(await sliceRemaining(inv1.invoiceId, unitB.id)).toBe(toMinor('5000'));
    expect(await sliceRemaining(inv1.invoiceId, unitA?.id ?? '')).toBe(0n);

    const r1Allocs = await withTenantTx(db, orgId, (tx) => tx.select({ unitId: receiptUnitAllocations.businessUnitId })
      .from(receiptUnitAllocations).where(eq(receiptUnitAllocations.settlementId, r1.receiptId)));

    expect(r1Allocs.map((a) => a.unitId)).toEqual([unitB.id]);
  });
});
