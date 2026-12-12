import { describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createDb, quotationBillings, salesOrderLines, withTenantTx } from '@tezaccount/db';
import { defaultBillingPolicy, type BillingTerms, type BillingPolicy } from '@tezaccount/shared';
import { loadApiConfig } from '../config/env.js';
import { ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';
import { reviewQuoteBilling } from '../modules/sales/quotation-billing.service.js';
import type { ReportExecutionResult } from '../modules/reports/report-types.js';
import { settlementShop } from './settlement-history.fixture.js';
import { db, today } from './workflow-shop.fixture.js';
import { assertTenantInvariants } from './tenant-invariants.oracle.js';

const settingsPath = 'sales/quotation-policy';
const report = { engineId: 'order_pipeline', presetName: 'sq_overbilled' };
const warning = { mode: 'warning', toleranceBps: 0 };
const approval = { mode: 'approval', toleranceBps: 0 };

async function setup(duplicate = false) {
  const fixture = await settlementShop();
  const { orgId, customerId, line, post, request, past } = fixture;
  const { document } = await post<{ document: { id: string } }>('sales/pipeline', {
    docType: 'SQ', docDate: past, customerId, lines: [{ ...line, qty: 2 }, ...duplicate ? [line] : []],
  });
  const quote = 'sales/quotes/' + document.id;
  const path = quote + '/billing';
  const terms = async () => {
    const response = await request(path);

    expect(response.status, await response.clone().text()).toBe(200);

    return response.json() as Promise<{ quoteVersion: number; lines: BillingTerms[]; policy: BillingPolicy }>;
  };
  const detail = await terms();
  const increase = (qty = '3', unitPrice = '1000.00', version = 1) => ({
    action: 'request' as const, policyVersion: version, quoteVersion: detail.quoteVersion, acknowledged: true, reason: 'Customer increased order',
    lines: detail.lines.map((item, i) => ({ lineId: item.lineId, qty: i ? item.qty : qty, unitPrice: i ? item.unitPrice : unitPrice })),
  });
  const run = async (extra = {}) => (await post<{ report: ReportExecutionResult }>('reports/run', { ...report, ...extra })).report;
  const original = () => withTenantTx(db, orgId, tx => tx.select({ qty: salesOrderLines.qtyOrdered, price: salesOrderLines.unitPriceMinor })
    .from(salesOrderLines).where(eq(salesOrderLines.orderId, document.id)));
  const enable = (price = warning, quantity = warning) => post(settingsPath, { version: 0, quantity, price });
  const submit = async (data = increase()) => (await post<{ id: string }>(path, data)).id;

  return { ...fixture, quote, path, terms, increase, run, original, enable, submit };
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Quotation billing authorization', () => {
  it('defaults to strict, checks both controls, protects stale terms and blocks unknown links', async () => {
    const { path, request, increase, terms, post, enable, submit, run } = await setup();

    expect((await terms()).policy).toEqual(defaultBillingPolicy);
    expect((await request(path, increase('2.0001', '1000', 0))).status).toBe(409);
    expect((await request(path, increase('2', '1000.01', 0))).status).toBe(409);
    await enable({ ...defaultBillingPolicy.price, toleranceBps: 100 });
    expect((await request(settingsPath, defaultBillingPolicy)).status).toBe(409);
    expect((await request(path, increase('2', '1010.01'))).status).toBe(409);
    expect((await request(path, { ...increase(), acknowledged: false })).status).toBe(400);

    const requestId = await submit(increase('2', '1010'));
    const act = { action: 'invoice', requestId, invoiceDate: today };

    expect((await (await setup()).request(path, act)).status).toBe(404);
    await post(settingsPath, { version: 1, quantity: warning, price: warning });
    expect((await request(path, act)).status).toBe(409);
    expect((await run()).rows).toEqual([]);
    expect((await submit(increase('2', '1020', 2)))).not.toEqual(requestId);
    expect((await request(path, act)).status).toBe(409);
  });

  it('posts exactly once with a warning, preserves original terms and reports only live linked billing', async () => {
    const { path, quote, customerId, orgId, line, request, run, post, original, enable, submit, increase, past } = await setup(true);
    const before = await original();

    await enable();
    const requestId = await submit(increase('3', '1100'));
    const input = { action: 'invoice', requestId, invoiceDate: today };
    const key = crypto.randomUUID();

    expect((await request(quote + '/approve', { invoiceDate: today })).status).toBe(409);

    const responses = await Promise.all([request(path, input, key), request(path, input, key)]);

    for (const response of responses) {
      expect(response.status, await response.clone().text()).toBe(201);
    }

    const { invoice } = await responses[0]?.json() as { invoice: { id: string; total: number } };

    const counters = () => withTenantTx(db, orgId, tx => tx.select({ qty: salesOrderLines.qtyInvoiced }).from(salesOrderLines)
      .where(eq(salesOrderLines.orderId, quote.split('/')[2] ?? '')).orderBy(salesOrderLines.lineNo));

    expect(invoice.total).toBe(4300);
    expect(await counters()).toEqual([{ qty: '3.0000' }, { qty: '1.0000' }]);
    await expect(withTenantTx(db, orgId, tx => tx.update(salesOrderLines).set({ qtyInvoiced: '5' }))).rejects.toThrow();
    expect(await (await request(quote)).json()).toMatchObject({ lines: [{ qty: 2, billedQty: '3.0000' }, { qty: 1, billedQty: '1.0000' }] });
    expect(await original()).toEqual(before);
    expect((await request(path, input)).status).toBe(409);
    const selected = await run({ customerIds: [customerId], productIds: [line.productId], fromDate: past, toDate: past, status: 'invoiced' });

    expect(selected.rows).toMatchObject([{
      quoted: 2, invoiced: 3, billed: 3, price: 1100, extraRate: 100, excess: 1, extraGross: 1300, invoiceId: invoice.id,
      outcome: 'warning', reason: 'Customer increased order',
    }]);
    expect((await run({ status: 'ordered' })).rows).toHaveLength(0);
    expect((await run({ productIds: [crypto.randomUUID()] })).rows).toHaveLength(0);
    expect((await run({ customerIds: [crypto.randomUUID()] })).rows).toHaveLength(0);
    expect((await run({ categoryIds: [crypto.randomUUID()] })).rows).toHaveLength(0);

    for (const format of ['csv', 'xlsx', 'pdf']) {
      const result = await request('reports/export', { ...report, format, locale: 'roman' });

      expect(result.status, format).toBe(200);
      expect((await result.arrayBuffer()).byteLength).toBeGreaterThan(100);
    }

    await expect(withTenantTx(db, orgId, tx => tx.update(quotationBillings).set({ quotedQty: '100' }))).rejects.toThrow();
    await post('sales/invoices/' + invoice.id + '/void', { reason: 'Customer returned delivery', voidDate: today });
    expect((await run()).rows).toEqual([]);
    expect((await request(path, input)).status).toBe(409);
    expect(await counters()).toEqual([{ qty: '0.0000' }, { qty: '0.0000' }]);
    await assertTenantInvariants(db, orgId, 'quotation billing direct');
  });

  it('allows a different manager to decline an unused automatic authorization', async () => {
    const { path, quote, orgId, request, post, run, enable, submit } = await setup();

    await enable();
    const requestId = await submit();
    const admin = createDb(loadApiConfig().databaseAdminUrl);
    const actorId = await ensureOrgOwnerUser(admin, orgId, crypto.randomUUID() + '@example.test');
    const actor = { organizationId: orgId, actorId, actorRole: 'manager', canOverrideWarranty: false } as const;

    await reviewQuoteBilling(db, actor, quote.split('/')[2] ?? '', { action: 'reject', requestId }, crypto.randomUUID());
    expect((await request(path, { action: 'order', requestId })).status).toBe(409);
    await post(quote + '/approve', { invoiceDate: today });
    expect((await run()).rows).toHaveLength(0);
  });

  it('distinguishes gross unauthorized attempts, approved terms and credited units', async () => {
    const { path, orgId, request, post, line, run, enable, submit, increase } = await setup();

    await enable();
    const rejected = await submit(increase('13'));
    const snapshot = () => withTenantTx(db, orgId, tx => tx.select().from(quotationBillings));

    expect((await request(path, { action: 'invoice', requestId: rejected, invoiceDate: today })).ok).toBe(false);
    expect(await snapshot()).toEqual([]);
    await post(path, { action: 'withdraw', requestId: rejected });
    const requestId = await submit(increase('3'));
    const { invoice } = await post<{ invoice: { id: string } }>(path, { action: 'invoice', requestId, invoiceDate: today });

    await post('sales/credits', {
      invoiceId: invoice.id, creditDate: today, restockType: 'good_stock', lines: [{ productId: line.productId, qty: 1 }],
    });
    expect((await run()).rows).toMatchObject([{ line: 1, quoted: 2, billed: 3, excess: 1, credited: 1, retained: 2 }]);
    await assertTenantInvariants(db, orgId, 'quotation billing returns');
  });

  it('requires review for an editor warning and rejects unauthorized price changes', async () => {
    const { quote, orgId, enable, increase } = await setup();

    await enable();
    const admin = createDb(loadApiConfig().databaseAdminUrl);
    const actorId = await ensureOrgOwnerUser(admin, orgId, crypto.randomUUID() + '@example.test');
    const actor = { organizationId: orgId, actorId, actorRole: 'clerk' as const, canOverrideWarranty: false, permissions: { sales_quotations: ['modify'] } };
    const send = (price: string) => reviewQuoteBilling(db, actor, quote.split('/')[2] ?? '', increase('3', price), crypto.randomUUID());

    await expect(send('1100')).rejects.toThrow('Price override permission required');
    expect(await send('1000')).toMatchObject({ state: 'pending' });
  });

  it('requires a different approver and consumes one authorization cumulatively across dispatches', async () => {
    const { path, quote, orgId, request, post, run, enable, submit } = await setup();

    await enable(warning, approval);
    const requestId = await submit();
    const decision = { action: 'approve', requestId } as const;
    const invoice = { action: 'order', requestId };

    expect((await request(path, decision)).status).toBe(403);
    expect((await request(path, invoice)).status).toBe(409);
    expect((await request(quote + '/convert', {})).status).toBe(409);

    const admin = createDb(loadApiConfig().databaseAdminUrl);
    const actorId = await ensureOrgOwnerUser(admin, orgId, crypto.randomUUID() + '@example.test');
    const actor = { organizationId: orgId, actorId, actorRole: 'manager', canOverrideWarranty: false } as const;

    await reviewQuoteBilling(db, actor, quote.split('/')[2] ?? '', decision, crypto.randomUUID());

    const { order } = await post<{ order: { id: string; total: number } }>(path, invoice);
    const route = 'sales/orders/' + order.id;
    const [first] = await withTenantTx(db, orgId, tx => tx.select().from(salesOrderLines)
      .where(and(eq(salesOrderLines.organizationId, orgId), eq(salesOrderLines.orderId, order.id))));
    const dispatch = (expectedVersion: number, qty: number) =>
      post(route + '/dispatch', { expectedVersion, docDate: today, lines: [{ orderLineId: first?.id, qty }] });
    const bill = (expectedVersion: number) => post<{ invoiceId: string }>(route + '/invoice', { invoiceDate: today, expectedVersion });

    expect(order.total).toBe(3000);
    await dispatch(1, 1.5);
    await bill(2);
    expect((await run()).rows).toHaveLength(0);
    await dispatch(3, 1.5);
    const last = await bill(4);

    expect((await run()).rows).toMatchObject([
      { billed: 1.5, excess: 0, orderId: order.id },
      { billed: 3, excess: 1, extraGross: 1000, invoiceId: last.invoiceId, outcome: 'approval', reviewer: 'Shop Owner' },
    ]);
    expect((await request(route + '/invoice', { invoiceDate: today, expectedVersion: 5 })).status).toBe(409);
    await post('sales/invoices/' + last.invoiceId + '/void', { reason: 'Returned final dispatch', voidDate: today });
    expect((await run()).rows).toHaveLength(0);
    await assertTenantInvariants(db, orgId, 'cumulative quotation billing');
  });
});
