import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '@tezaccount/db';
import {
  createPgPool, customers, fiscalOutboxEvents, organizations, salesInvoices, users,
  withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { describe, expect, it, vi } from 'vitest';
import { loadApiConfig } from '../config/env.js';
import { createReviewDatabaseProvider, reviewDatabaseUrl } from '../infra/review-database.js';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { bootstrapTenantOrg, ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';
import { admin } from './report-cutoff.fixture.js';
import { createReviewOwner } from './review-owner.fixture.js';
import { db, today } from './workflow-shop.fixture.js';

const template = process.env.REVIEW_TEST_TEMPLATE;

async function seedDemo(owner: TezAccountDb, id: string, actorId: string, email: string) {
  await owner.transaction(async tx => {
    await tx.execute(sql`SELECT set_config('test.review_org', ${id}, true)`);
    await tx.execute(sql`ALTER TABLE organizations ALTER COLUMN id SET DEFAULT current_setting('test.review_org')::uuid`);
    await bootstrapTenantOrg(tx, { name: 'Isolated demo', slug: 'isolated' });
    await tx.execute(sql`ALTER TABLE organizations ALTER COLUMN id SET DEFAULT gen_random_uuid()`);
    await tx.insert(users).values({ id: actorId, email, name: 'Reviewer' });
    await ensureOrgOwnerUser(tx, id, email);
    await tx.execute(sql`CREATE TABLE demo_binding (organization_id uuid, owner_id uuid, cutoff date)`);
    await tx.execute(sql`INSERT INTO demo_binding VALUES (${id}, ${actorId}, ${today})`);
    await tx.execute(sql`
      CREATE FUNCTION public.isolated_demo_matches(uuid, uuid, date) RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog SET row_security = off AS $$
        SELECT (SELECT count(*) = 1 FROM public.organizations)
          AND EXISTS (SELECT FROM public.demo_binding WHERE organization_id = $1 AND owner_id = $2 AND cutoff = $3)
      $$
    `);
    await tx.execute(sql`
      CREATE FUNCTION public.demo_contact() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN NEW.portal_enabled := false; NEW.live_khata_token := NULL; RETURN NEW; END;
      $$
    `);
    await tx.execute(sql`
      CREATE TRIGGER demo_contact BEFORE INSERT OR UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION public.demo_contact()
    `);
  });
}

function changeMode(id: string, actorId: string, isolatedDemo: boolean) {
  return admin.update(organizations)
    .set({ migrationHold: true, reviewAsOf: today, reviewOwnerId: actorId, isolatedDemo }).where(eq(organizations.id, id));
}

it('keeps demo and review clients distinct even for an identical Organization', () => {
  const id = crypto.randomUUID();
  const base = 'postgresql://localhost/main?sslmode=require&options=-c%20jit%3Doff';
  const demo = new URL(reviewDatabaseUrl(base, id, 'demo'));

  expect(demo.pathname).toBe('/demo_' + id.replaceAll('-', ''));
  expect(demo.searchParams.get('sslmode')).toBe('require');
  expect(demo.searchParams.get('options')).toBe('-c jit=off');
  expect(new URL(reviewDatabaseUrl(base, id)).searchParams.get('options')).toContain('default_transaction_read_only=on');
});

describe.skipIf(!process.env.RUN_PG_TESTS)('Isolated demo routing', () => {
  it('does not accept requested mode, fallback identity or a missing or primary database', async () => {
    const { app, id, actorId } = await createReviewOwner();
    const other = await ensureOrgOwnerUser(admin, id, crypto.randomUUID() + '@example.test');
    const lookup = vi.fn(() => db);

    const staleDemo = await app(lookup).request('/api/pos/checkout', {
      method: 'POST', headers: { 'X-TezAccount-Demo': '1' },
    });

    expect(staleDemo.status).toBe(409);
    expect(await staleDemo.json()).toMatchObject({ code: 'STALE_DEMO_MODE' });
    await changeMode(id, actorId, false);
    expect((await app(lookup).request('/api/pos/checkout?isolatedDemo=true', { method: 'POST' })).status).toBe(409);
    await changeMode(id, actorId, true);

    for (const marker of [undefined, '0']) {
      const stale = await app(lookup).request('/api/pos/checkout', {
        method: 'POST', headers: marker ? { 'X-TezAccount-Demo': marker } : {},
      });

      expect(stale.status).toBe(409);
      expect(await stale.json()).toMatchObject({ code: 'STALE_DEMO_MODE' });
    }

    expect((await app(lookup, other).request('/api/masters')).status).toBe(403);
    expect(lookup).not.toHaveBeenCalled();
    expect((await app().request('/api/masters')).status).toBe(503);
    expect((await app(lookup).request('/api/masters')).status).toBe(503);
    expect(lookup).toHaveBeenCalledExactlyOnceWith(id, 'demo');
  });

  it.skipIf(!template)('posts, settles, prints, voids and uses POS only in the separate database', async () => {
    const { app, id, actorId, email, token } = await createReviewOwner();
    const name = 'demo_' + id.replaceAll('-', '');
    const config = loadApiConfig();
    const url = new URL(config.databaseAdminUrl);
    const provider = createReviewDatabaseProvider(config.databaseUrl);
    const writer = provider(id, 'demo');
    const reader = provider(id);

    expect(writer).not.toBe(reader);
    url.pathname = '/' + name;
    await admin.execute(sql`CREATE DATABASE ${sql.identifier(name)} TEMPLATE ${sql.identifier(template ?? '')}`);

    const pool = createPgPool(url.toString());

    try {
      const owner = drizzle(pool, { schema });
      const server = app(provider);
      const send = (path: string, body?: object, key = crypto.randomUUID(), method = body ? 'POST' : 'GET') =>
        server.request('/api/' + path, {
          method, headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, 'X-TezAccount-Demo': '1' }, body: JSON.stringify(body),
        });
      const post = async <T>(path: string, body: object, key?: ReturnType<typeof crypto.randomUUID>) => {
        const response = await send(path, body, key);

        expect(response.ok, await response.clone().text()).toBe(true);

        return await response.json() as T;
      };

      expect(await owner.select({ id: organizations.id }).from(organizations)).toEqual([]);
      await changeMode(id, actorId, true);
      expect((await send('masters')).status).toBe(503);
      await seedDemo(owner, id, actorId, email);
      expect(await (await send('settings/organization')).text()).toContain('Isolated demo');
      expect((await send('public/khata/' + token)).status).toBe(404);

      const report = await server.request('/api/reports/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ engineId: 'inventory_valuation' }),
      });

      expect(report.status).toBe(200);

      for (const path of [
        'tax/fiscal-outbox/enqueue', 'platform/messages', 'platform/integrations', 'platform/messaging/entries',
        'governance/members', 'recurring/run-due', 'platform/import',
      ]) {
        expect((await send(path, {})).status, path).toBe(403);
      }

      expect((await send('settings/organization', { fiscalMode: 'sandbox' }, undefined, 'PATCH')).status).toBe(403);
      expect((await send('settings/organization', { fbrPosId: '123' }, undefined, 'PATCH')).status).toBe(403);
      const profile = { legalName: 'Demo shop', fiscalMode: 'off', fbrPosId: null };

      expect((await send('settings/organization', profile, undefined, 'PATCH')).status).toBe(200);
      expect(await (await send('settings/organization')).json()).toMatchObject({ legalName: profile.legalName, fiscalMode: 'off' });
      expect((await send('settings/smart/favourites/toggle', { reportKey: 'inventory_valuation' })).status).toBe(200);
      expect((await send('tax/overview')).status).toBe(200);
      const { businessUnit } = await post<{ businessUnit: { id: string } }>('masters/business-units', {
        code: 'GEN', name: 'General', colorHex: '#0F766E', priorityRank: 1, isDefault: true,
      });
      const { customer } = await post<{ customer: { id: string } }>('masters/customers', {
        businessName: 'Demo customer', termDays: 30, portalEnabled: true,
      });
      const { supplier } = await post<{ supplier: { id: string } }>('masters/suppliers', { businessName: 'Supplier', termDays: 30 });
      const { product } = await post<{ product: { id: string } }>('masters/products', {
        code: 'SKU', name: 'Display', defaultBusinessUnitId: businessUnit.id, productType: 'stock',
        purchaseCostMajor: '200', salePriceMajor: '1000', warrantyCapPolicy: 'sale_relative', defaultCustomerWarrantyDays: 30,
      });
      const customerId = customer.id;
      const productId = product.id;

      await post('purchases/bills', {
        supplierId: supplier.id, billDate: today, lines: [{ productId, qty: 10, unitCostMajor: '200', taxRatePct: 0 }],
      });

      const invoice = { customerId, invoiceDate: today, lines: [{ productId, qty: 1, unitPriceMajor: '1000' }] };
      const key = crypto.randomUUID();
      const { invoiceId } = await post<{ invoiceId: string }>('sales/invoices', invoice, key);

      expect(await post('sales/invoices', invoice, key)).toMatchObject({ invoiceId });
      expect((await send('sales/invoices/' + invoiceId + '/pdf')).status).toBe(200);
      expect((await send('sales/line-context?productId=' + productId)).status).toBe(200);
      expect((await send('drafts/invoice')).status).toBe(200);

      const receipt = await post<{ receiptId: string }>('sales/tranches', {
        customerId, invoiceId, amountMajor: '125', paymentDate: today, paymentMode: 'bank_transfer',
        bankAccountCode: NOMINAL_CODES.CURRENT_BANK,
      });

      await post('sales/receipts/' + receipt.receiptId + '/void', { reason: 'Replace incorrect settlement', voidDate: today });
      await post('pos/checkout', {
        customerId, saleDate: today, saleType: 'credit', paymentMode: 'cash',
        clientOfflineId: crypto.randomUUID(), lines: [{ productId, qty: 1, taxRatePct: 0 }],
      });
      expect(await (await send('accounting/statements')).json()).toMatchObject({ trialBalance: { isBalanced: true } });
      expect(await owner.select().from(salesInvoices)).toHaveLength(2);
      expect(await owner.select().from(fiscalOutboxEvents)).toHaveLength(0);
      expect(await owner.select().from(customers)).toMatchObject([{ portalEnabled: false, liveKhataToken: null }]);
      expect(await withTenantTx(db, id, tx => tx.select().from(salesInvoices))).toHaveLength(0);
      expect(await withTenantTx(db, id, tx => tx.select().from(customers))).toMatchObject([{ businessName: 'Primary only' }]);

      await owner.execute(sql`UPDATE demo_binding SET owner_id = gen_random_uuid()`);
      expect((await send('sales/invoices', invoice)).status).toBe(503);
      expect(await owner.select().from(salesInvoices)).toHaveLength(2);
      await changeMode(id, actorId, false);
      expect((await send('sales/invoices', invoice)).status).toBe(409);
    } finally {
      await Promise.all([pool.end(), writer.$client.end(), reader.$client.end()]);
      await admin.execute(sql`DROP DATABASE ${sql.identifier(name)}`);
    }
  }, 30000);
});
