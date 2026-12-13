import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { customers, products, salesOrders, withTenantTx } from '@tezaccount/db';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Quotation wholesale overrideDiscounts & quantity bounds', () => {
  it('suppresses customer and product default discounts on create, edit, and approval when price list overrideDiscounts is true', async () => {
    const { orgId, request, customerId, line } = await shop();
    const productId = line.productId;

    await withTenantTx(db, orgId, async (tx) => {
      await tx.update(customers).set({ defaultDiscountBps: 1000 }).where(eq(customers.id, customerId));
      await tx.update(products).set({ itemDiscountBps: 500 }).where(eq(products.id, productId));
    });

    const tierRes = await request('inventory/price-lists', {
      name: 'Wholesale Net',
      customerIds: [customerId],
      items: [{ productId, customPriceMajor: '80', overrideDiscounts: true }],
    });

    expect(tierRes.status, await tierRes.clone().text()).toBe(201);

    const createRes = await request('sales/pipeline', {
      docType: 'SQ',
      customerId,
      docDate: today,
      lines: [{ productId, qty: 1, itemDiscountPct: 0, taxPct: 0 }],
    });

    expect(createRes.status, await createRes.clone().text()).toBe(201);
    const created = (await createRes.json()) as {
      document: { id: string; version: number; totalMinor: string; lines: Array<{ discountBps: number; lineTotalMinor: string }> };
    };

    expect(created.document.totalMinor).toBe('8000');
    expect(created.document.lines[0]?.discountBps).toBe(0);

    const editRes = await request(
      `sales/quotes/${created.document.id}`,
      {
        expectedVersion: created.document.version,
        customerId,
        docDate: today,
        lines: [{ productId, qty: 1, discountPct: 0, taxRatePct: 0 }],
      },
      crypto.randomUUID(),
      'PATCH'
    );

    expect(editRes.status, await editRes.clone().text()).toBe(200);
    const edited = (await editRes.json()) as {
      quotation: { version: number; totalMinor: string; lines: Array<{ discountBps: number }> };
    };

    expect(edited.quotation.totalMinor).toBe('8000');
    expect(edited.quotation.lines[0]?.discountBps).toBe(0);

    const approveRes = await request(`sales/quotes/${created.document.id}/approve`, {
      expectedVersion: edited.quotation.version,
      invoiceDate: today,
    });

    expect(approveRes.status, await approveRes.clone().text()).toBe(201);
    const approved = (await approveRes.json()) as { invoice: { total: number } };

    expect(approved.invoice.total).toBe(80);
  });

  it('respects explicit line discounts over product defaults and enforces consistent safe quantity bounds', async () => {
    const { orgId, request, customerId, line } = await shop();
    const productId = line.productId;

    await withTenantTx(db, orgId, (tx) => tx.update(products).set({ itemDiscountBps: 500 }).where(eq(products.id, productId)));

    const explicitRes = await request('sales/pipeline', {
      docType: 'SQ',
      customerId,
      docDate: today,
      lines: [
        { productId, qty: 1, unitPriceMajor: '100', itemDiscountPct: 0, taxPct: 0 },
        { productId, qty: 1, unitPriceMajor: '100', itemDiscountPct: 2, taxPct: 0 },
      ],
    });

    expect(explicitRes.status, await explicitRes.clone().text()).toBe(201);
    const explicit = (await explicitRes.json()) as {
      document: { totalMinor: string; lines: Array<{ discountBps: number }> };
    };

    expect(explicit.document.lines[0]?.discountBps).toBe(500);
    expect(explicit.document.lines[1]?.discountBps).toBe(200);
    expect(explicit.document.totalMinor).toBe('19300');

    await withTenantTx(db, orgId, (tx) => tx.update(products).set({ itemDiscountBps: 0 }).where(eq(products.id, productId)));

    const largeRes = await request('sales/pipeline', {
      docType: 'SQ',
      customerId,
      docDate: today,
      lines: [{ productId, qty: 1_000_000_000, unitPriceMajor: '0.01', itemDiscountPct: 0, taxPct: 0 }],
    });

    expect(largeRes.status, await largeRes.clone().text()).toBe(201);
    const large = (await largeRes.json()) as { document: { totalMinor: string } };

    expect(large.document.totalMinor).toBe('1000000000');

    const overflowRes = await request('sales/pipeline', {
      docType: 'SQ',
      customerId,
      docDate: today,
      lines: [{ productId, qty: 95_000_000_000_001, unitPriceMajor: '0.01', itemDiscountPct: 0, taxPct: 0 }],
    });

    expect(overflowRes.status).toBe(400);
  });

  it('rejects creating an approved Sales Order with 412 when server-side implicit discounts differ from the expected snapshot', async () => {
    const { orgId, request, customerId, line } = await shop();
    const productId = line.productId;

    await withTenantTx(db, orgId, (tx) => tx.update(products).set({ itemDiscountBps: 1000 }).where(eq(products.id, productId)));

    const staleSo = await request('sales/pipeline', {
      docType: 'SO',
      customerId,
      docDate: today,
      expectedTotalMinor: '10000',
      expectedLines: [{
        productId, qtyOrdered: '1.0000', unitPriceMinor: '10000', discountBps: 0, taxBps: 0, lineTotalMinor: '10000',
      }],
      lines: [{ productId, qty: 1, unitPriceMajor: '100', itemDiscountPct: 0, taxPct: 0 }],
    });

    expect(staleSo.status, await staleSo.clone().text()).toBe(412);
    expect(await staleSo.json()).toMatchObject({ code: 'PIPELINE_PRICE_CHANGED' });

    const persistedOrders = await withTenantTx(db, orgId, (tx) => tx.select({ id: salesOrders.id }).from(salesOrders));

    expect(persistedOrders).toHaveLength(0);

    const acceptedSo = await request('sales/pipeline', {
      docType: 'SO',
      customerId,
      docDate: today,
      expectedTotalMinor: '9000',
      expectedLines: [{
        productId, qtyOrdered: '1.0000', unitPriceMinor: '10000', discountBps: 1000, taxBps: 0, lineTotalMinor: '9000',
      }],
      lines: [{ productId, qty: 1, unitPriceMajor: '100', itemDiscountPct: 0, taxPct: 0 }],
    });

    expect(acceptedSo.status, await acceptedSo.clone().text()).toBe(201);
    expect(await acceptedSo.json()).toMatchObject({ document: { docType: 'SO', status: 'approved', totalMinor: '9000' } });
  });

  it('rejects Sales Orders when default Business Unit changed and enforces bigint bounds on quotation edits', async () => {
    const { orgId, request, customerId, line } = await shop();
    const productId = line.productId;
    const buRes = await request('masters/business-units', { code: 'DIV2', name: 'Division Two', colorHex: '#2563EB' });

    expect(buRes.status, await buRes.clone().text()).toBe(201);
    const bu2Id = ((await buRes.json()) as { businessUnit: { id: string } }).businessUnit.id;
    const [prodRow] = await withTenantTx(db, orgId, (tx) => tx.select({ bu: products.defaultBusinessUnitId }).from(products).where(eq(products.id, productId)));
    const bu1Id = prodRow?.bu ?? '';

    await withTenantTx(db, orgId, (tx) => tx.update(products).set({ defaultBusinessUnitId: bu2Id }).where(eq(products.id, productId)));

    const staleBuSo = await request('sales/pipeline', {
      docType: 'SO',
      customerId,
      docDate: today,
      expectedTotalMinor: '100000',
      expectedLines: [{
        productId, businessUnitId: bu1Id, qtyOrdered: '1.0000', unitPriceMinor: '100000', discountBps: 0, taxBps: 0, lineTotalMinor: '100000',
      }],
      lines: [{ productId, qty: 1, unitPriceMajor: '1000', itemDiscountPct: 0, taxPct: 0 }],
    });

    expect(staleBuSo.status, await staleBuSo.clone().text()).toBe(412);
    expect(await staleBuSo.json()).toMatchObject({ code: 'PIPELINE_PRICE_CHANGED' });

    const quoteRes = await request('sales/pipeline', {
      docType: 'SQ', customerId, docDate: today, lines: [{ productId, qty: 1, unitPriceMajor: '100', itemDiscountPct: 0, taxPct: 0 }],
    });
    const quoteDoc = ((await quoteRes.json()) as { document: { id: string; version: number } }).document;
    const overflowEdit = await request(
      `sales/quotes/${quoteDoc.id}`,
      {
        expectedVersion: quoteDoc.version,
        customerId,
        docDate: today,
        lines: [{ productId, qty: 1_000_000_000, unitPriceMajor: '100000000', discountPct: 0, taxRatePct: 0 }],
      },
      crypto.randomUUID(),
      'PATCH'
    );

    expect(overflowEdit.status, await overflowEdit.clone().text()).toBe(400);
    expect(await overflowEdit.json()).toMatchObject({ code: 'AMOUNT_OUT_OF_RANGE' });

    const discountedGrossOverflow = await request('sales/pipeline', {
      docType: 'SO',
      customerId,
      docDate: today,
      lines: [{ productId, qty: 1_000_000_000, unitPriceMajor: '100000000', itemDiscountPct: 50, taxPct: 0 }],
    });

    expect(discountedGrossOverflow.status, await discountedGrossOverflow.clone().text()).toBe(400);
    expect(await discountedGrossOverflow.json()).toMatchObject({ code: 'AMOUNT_OUT_OF_RANGE' });
  });
});
