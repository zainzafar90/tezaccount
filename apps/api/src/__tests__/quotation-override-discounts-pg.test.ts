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
});
