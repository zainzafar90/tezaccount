import { and, eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { inventoryCostLayers, products, salesInvoices, withTenantTx } from '@tezaccount/db';
import { db, shop, today } from './workflow-shop.fixture.js';

async function createStockedProduct(
  org: Awaited<ReturnType<typeof shop>>,
  code: string,
  salePriceMajor: string,
  qty: number
): Promise<string> {
  const created = await org.request('masters/products', {
    code, name: `Item ${code}`, productType: 'stock', purchaseCostMajor: '200', salePriceMajor,
  });

  expect(created.status, await created.clone().text()).toBe(201);
  const productId = ((await created.json()) as { product: { id: string } }).product.id;

  if (qty > 0) {
    const stocked = await org.request('inventory/adjustments', {
      productId, direction: 'in', qty, date: today, unitCostMajor: '200',
    });

    expect(stocked.status, await stocked.clone().text()).toBe(201);
  }

  return productId;
}

function cashPayload(productId: string, unitMinor: string, clientOfflineId: string, capturedOffline: boolean) {
  return {
    saleDate: today,
    paymentMode: 'cash',
    saleType: 'paid',
    clientOfflineId,
    ...(capturedOffline ? { capturedOffline: true as const } : {}),
    tenderedMinor: unitMinor,
    acceptedQuote: {
      priceListId: null,
      totalMinor: unitMinor,
      lines: [{ productId, unitPriceMinor: unitMinor, discountMinor: '0', lineTotalMinor: unitMinor }],
    },
    lines: [{ productId, qty: 1, taxRatePct: 0 }],
  };
}

async function remainingStock(orgId: string, productId: string): Promise<number> {
  const [row] = await withTenantTx(db, orgId, (tx) =>
    tx
      .select({ qty: sql<string>`COALESCE(SUM(${inventoryCostLayers.qtyRemainingBase}), 0)` })
      .from(inventoryCostLayers)
      .where(and(eq(inventoryCostLayers.organizationId, orgId), eq(inventoryCostLayers.productId, productId)))
  );

  return Number(row?.qty ?? 0);
}

describe.skipIf(!process.env.RUN_PG_TESTS)('POS offline & online stock concurrency guarantees', () => {
  it('allows only one of two offline phones selling the last unit, replays safely, and preserves subsequent queue items', async () => {
    const org = await shop();
    const lastUnitId = await createStockedProduct(org, 'LAST-1', '550', 1);
    const syncCursorRes = await org.request('masters/sync?type=products&limit=500');
    const syncCursor = ((await syncCursorRes.json()) as { serverTime: string }).serverTime;

    /* Both phones captured an offline cash sale for the exact same single unit */
    const phoneAKey = `phone-a-${crypto.randomUUID()}`;
    const phoneBKey = `phone-b-${crypto.randomUUID()}`;
    const phoneAPayload = cashPayload(lastUnitId, '55000', phoneAKey, true);
    const phoneBPayload = cashPayload(lastUnitId, '55000', phoneBKey, true);
    const [resA, resB] = await Promise.all([
      org.request('pos/checkout', phoneAPayload, phoneAKey),
      org.request('pos/checkout', phoneBPayload, phoneBKey),
    ]);
    const results = [
      { key: phoneAKey, payload: phoneAPayload, status: resA.status, body: (await resA.json()) as Record<string, unknown> },
      { key: phoneBKey, payload: phoneBPayload, status: resB.status, body: (await resB.json()) as Record<string, unknown> },
    ];
    const winner = results.find((r) => r.status === 201);
    const loser = results.find((r) => r.status !== 201);

    expect(winner).toBeDefined();
    expect(loser).toBeDefined();
    expect(loser?.status).toBe(400);
    expect(loser?.body).toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    expect(String(loser?.body.error ?? '')).toMatch(/requested 1, available 0/i);
    expect(await remainingStock(org.orgId, lastUnitId)).toBe(0);

    /* Winner disconnecting mid-response and replaying the exact same key succeeds idempotently */
    const replayRes = await org.request('pos/checkout', winner?.payload, winner?.key);
    const replayBody = (await replayRes.json()) as { receipt: { invoiceId: string; invoiceNumber: string } };
    const winnerReceipt = winner?.body.receipt as { invoiceId: string; invoiceNumber: string };

    expect(replayRes.status).toBe(201);
    expect(replayBody.receipt.invoiceId).toBe(winnerReceipt.invoiceId);
    expect(replayBody.receipt.invoiceNumber).toBe(winnerReceipt.invoiceNumber);

    /* Delta sync immediately reports 0 stock and inStockFirst keeps the sold-out SKU visible at the end */
    const deltaRes = await org.request(`masters/sync?type=products&limit=500&updatedAfter=${encodeURIComponent(syncCursor)}`);
    const deltaBody = (await deltaRes.json()) as { items: Array<{ id: string; stockOnHand: number }> };
    const searchRes = await org.request('masters/search?type=products&q=&inStockFirst=1&limit=20');
    const searchBody = (await searchRes.json()) as { items: Array<{ id: string; stockOnHand: number }> };

    expect(deltaBody.items.find((item) => item.id === lastUnitId)?.stockOnHand).toBe(0);
    expect(searchBody.items.map((item) => item.id)).toEqual([org.line.productId, lastUnitId]);
    expect(searchBody.items[1]?.stockOnHand).toBe(0);

    /* Subsequent offline sale in Phone B's queue for another stocked item still syncs cleanly */
    const nextSaleKey = `phone-b-next-${crypto.randomUUID()}`;
    const nextSaleRes = await org.request('pos/checkout', cashPayload(org.line.productId, '100000', nextSaleKey, true), nextSaleKey);

    expect(nextSaleRes.status, await nextSaleRes.clone().text()).toBe(201);
  });

  it('rejects offline price drift with 412, honors archived offline cash sales, and serializes concurrent credit sales', async () => {
    const org = await shop();
    const repricedId = await createStockedProduct(org, 'PRICE-1', '500', 2);
    const archivedId = await createStockedProduct(org, 'ARCH-1', '400', 2);
    const creditRaceId = await createStockedProduct(org, 'CRED-1', '750', 1);

    /* Price changes on web while phone is offline -> 412 POS_QUOTE_CHANGED with zero stock consumed */
    await withTenantTx(db, org.orgId, (tx) =>
      tx.update(products).set({ salePriceMinor: 65_000n }).where(eq(products.id, repricedId))
    );

    const stalePriceKey = `stale-price-${crypto.randomUUID()}`;
    const stalePriceRes = await org.request('pos/checkout', cashPayload(repricedId, '50000', stalePriceKey, true), stalePriceKey);
    const stalePriceBody = (await stalePriceRes.json()) as { code?: string; error?: string };

    expect(stalePriceRes.status).toBe(412);
    expect(stalePriceBody.code).toBe('POS_QUOTE_CHANGED');
    expect(stalePriceBody.error).toContain('650.00');
    expect(await remainingStock(org.orgId, repricedId)).toBe(2);

    /* Product archived while phone was offline: offline cash sale is honored, online sale is blocked */
    await withTenantTx(db, org.orgId, (tx) =>
      tx.update(products).set({ status: 'inactive' }).where(eq(products.id, archivedId))
    );

    const offArchKey = `off-arch-${crypto.randomUUID()}`;
    const offArchRes = await org.request('pos/checkout', cashPayload(archivedId, '40000', offArchKey, true), offArchKey);
    const onArchKey = `on-arch-${crypto.randomUUID()}`;
    const onArchRes = await org.request('pos/checkout', cashPayload(archivedId, '40000', onArchKey, false), onArchKey);
    const onArchBody = (await onArchRes.json()) as { code?: string; error?: string };

    expect(offArchRes.status, await offArchRes.clone().text()).toBe(201);
    expect(onArchRes.status, JSON.stringify(onArchBody)).toBe(400);
    expect(String(onArchBody.error ?? '')).toMatch(/inactive|archived/i);
    expect(await remainingStock(org.orgId, archivedId)).toBe(1);

    /* Two online credit sales racing for the exact last unit: exactly one posts, no phantom AR invoice */
    const makeCredit = (key: string) => ({
      saleDate: today,
      paymentMode: 'cash',
      saleType: 'credit',
      customerId: org.customerId,
      clientOfflineId: key,
      tenderedMinor: '0',
      acceptedQuote: {
        priceListId: null,
        totalMinor: '75000',
        lines: [{ productId: creditRaceId, unitPriceMinor: '75000', discountMinor: '0', lineTotalMinor: '75000' }],
      },
      lines: [{ productId: creditRaceId, qty: 1, taxRatePct: 0 }],
    });
    const k1 = `cred-a-${crypto.randomUUID()}`;
    const k2 = `cred-b-${crypto.randomUUID()}`;
    const [c1, c2] = await Promise.all([
      org.request('pos/checkout', makeCredit(k1), k1),
      org.request('pos/checkout', makeCredit(k2), k2),
    ]);
    const creditResults = [
      { status: c1.status, body: (await c1.json()) as { code?: string } },
      { status: c2.status, body: (await c2.json()) as { code?: string } },
    ];
    const invoices = await withTenantTx(db, org.orgId, (tx) =>
      tx.select().from(salesInvoices).where(eq(salesInvoices.customerId, org.customerId))
    );
    const creditInvoices = invoices.filter((inv) => inv.reference === `POS:${k1}` || inv.reference === `POS:${k2}`);

    expect(creditResults.filter((r) => r.status === 201), JSON.stringify(creditResults)).toHaveLength(1);
    expect(creditResults.filter((r) => r.status === 400 && r.body.code === 'INSUFFICIENT_STOCK')).toHaveLength(1);
    expect(await remainingStock(org.orgId, creditRaceId)).toBe(0);
    expect(creditInvoices).toHaveLength(1);
  });
});
