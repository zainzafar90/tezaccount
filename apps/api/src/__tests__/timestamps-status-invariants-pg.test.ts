import { describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { customers, orgMemberPolicies, productBrands, products, withTenantTx } from '@tezaccount/db';
import { handleApiError } from '../infra/errors.js';
import { extractPgErrorDetails } from '../infra/logger.js';
import { adminDb, db, shop, today } from './workflow-shop.fixture.js';

const APPEND_ONLY = [
  'audit_logs', 'depreciation_runs', 'journal_lines',
  'message_credits', 'message_outcomes', 'message_tariffs', 'quotation_billings',
];

function waitMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function expectPgErrorCode(work: Promise<unknown>, code: string) {
  let caught: unknown;

  try {
    await work;
  } catch (err) {
    caught = err;
  }

  expect(extractPgErrorDetails(caught)?.code).toBe(code);
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Schema timestamps, status CHECKs, and FK delete errors', () => {
  it('verifies created_at, updated_at, no deleted_at, and trg_zz_set_updated_at across pg_catalog', async () => {
    const tablesRes = await adminDb.execute(sql`
      SELECT c.relname AS table_name,
        EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'created_at' AND NOT a.attisdropped) AS has_created_at,
        EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'updated_at' AND NOT a.attisdropped) AS has_updated_at,
        EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'deleted_at' AND NOT a.attisdropped) AS has_deleted_at,
        EXISTS (
          SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
          WHERE t.tgrelid = c.oid AND t.tgname = 'trg_zz_set_updated_at'
            AND NOT t.tgisinternal AND t.tgenabled = 'O' AND p.proname = 'set_updated_at'
        ) AS has_updated_trigger
      FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relispartition
      ORDER BY c.relname
    `);
    const rows = tablesRes.rows as Array<{
      table_name: string; has_created_at: boolean; has_updated_at: boolean; has_deleted_at: boolean; has_updated_trigger: boolean;
    }>;

    expect(rows.length).toBeGreaterThanOrEqual(90);
    expect(rows.filter((r) => !r.has_created_at).map((r) => r.table_name)).toEqual([]);
    expect(rows.filter((r) => r.has_deleted_at).map((r) => r.table_name)).toEqual([]);
    expect(rows.filter((r) => !r.has_updated_at).map((r) => r.table_name).sort()).toEqual(APPEND_ONLY);
    expect(rows.filter((r) => r.has_updated_at !== r.has_updated_trigger).map((r) => r.table_name)).toEqual([]);
  });

  it('auto-advances updated_at via API PATCH and raw SQL and surfaces updatedAt on registers', async () => {
    const { orgId, request, customerId, line } = await shop();
    const [beforeCust] = await withTenantTx(db, orgId, (tx) => tx.select({
      createdAt: customers.createdAt, updatedAt: customers.updatedAt,
    }).from(customers).where(eq(customers.id, customerId)));

    await waitMs(25);

    const patchRes = await request(`masters/customers/${customerId}`, { contactName: 'Tariq' }, crypto.randomUUID(), 'PATCH');

    expect(patchRes.status).toBe(200);

    const [afterCust] = await withTenantTx(db, orgId, (tx) => tx.select({
      createdAt: customers.createdAt, updatedAt: customers.updatedAt,
    }).from(customers).where(eq(customers.id, customerId)));

    expect(afterCust?.createdAt.getTime()).toBe(beforeCust?.createdAt.getTime());
    expect(afterCust?.updatedAt.getTime()).toBeGreaterThan(beforeCust?.updatedAt.getTime() ?? 0);

    const [beforeProd] = await withTenantTx(db, orgId, (tx) => tx.select({
      updatedAt: products.updatedAt,
    }).from(products).where(eq(products.id, line.productId)));

    await waitMs(25);
    await withTenantTx(db, orgId, (tx) => tx.execute(
      sql`UPDATE products SET name = 'Display Pro' WHERE id = ${line.productId}`
    ));

    const [afterProd] = await withTenantTx(db, orgId, (tx) => tx.select({
      updatedAt: products.updatedAt,
    }).from(products).where(eq(products.id, line.productId)));

    expect(afterProd?.updatedAt.getTime()).toBeGreaterThan(beforeProd?.updatedAt.getTime() ?? 0);

    const brandRes = await request('masters/brands', { action: 'create', name: 'Apex', commissionRateBps: 150 });
    const brandBody = await brandRes.json() as { id: string; status: string; updatedAt: string };

    expect(brandRes.status).toBe(200);
    expect(brandBody.status).toBe('active');
    expect(Date.parse(brandBody.updatedAt)).not.toBeNaN();

    const brandsList = await (await request('masters/brands')).json() as {
      brands: Array<{ id: string; status: string; updatedAt: string }>;
    };

    expect(brandsList.brands).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: brandBody.id, status: 'active' }),
    ]));

    const quoteRes = await request('sales/pipeline', {
      docType: 'SQ', customerId, docDate: today, lines: [{ productId: line.productId, qty: 1, unitPriceMajor: '1000', itemDiscountPct: 0, taxPct: 0 }],
    });

    expect(quoteRes.status).toBe(201);

    const quotesList = await (await request('sales/quotes?sortBy=updatedAt&sortDir=desc')).json() as { quotations: Array<{ updatedAt: string }> };
    const custReg = await (await request('sales/customers?sortBy=updatedAt&sortDir=desc')).json() as { customers: Array<{ updatedAt: string }> };
    const supReg = await (await request('purchases/suppliers?sortBy=updatedAt&sortDir=desc')).json() as { suppliers: Array<{ updatedAt: string }> };
    const claimsRes = await request('claims?sortBy=updatedAt&sortDir=desc');
    const pipe = await (await request('sales/pipeline')).json() as { quotes: Array<{ updatedAt: string }> };

    expect(Date.parse(quotesList.quotations[0]?.updatedAt ?? '')).not.toBeNaN();
    expect(Date.parse(custReg.customers[0]?.updatedAt ?? '')).not.toBeNaN();
    expect(Date.parse(supReg.suppliers[0]?.updatedAt ?? '')).not.toBeNaN();
    expect(Date.parse(pipe.quotes[0]?.updatedAt ?? '')).not.toBeNaN();
    expect(claimsRes.status).toBe(200);
  });

  it('enforces DB CHECK constraints on master statuses and blocks archived Business Units on new writes', async () => {
    const { orgId, customerId, supplierId, line, request } = await shop();
    const { id: brandId } = await (await request('masters/brands', {
      action: 'create', name: 'StatusBrand', commissionRateBps: null,
    })).json() as { id: string };
    const { businessUnit: archivedUnit } = await (await request('masters/business-units', {
      code: 'ARCH', name: 'Archived Division', colorHex: '#0F766E', priorityRank: 50, isDefault: false,
    })).json() as { businessUnit: { id: string } };

    expect((await request(`masters/business-units/${archivedUnit.id}`, { status: 'inactive' }, crypto.randomUUID(), 'PATCH')).status).toBe(200);
    expect(await (await request('masters/products', {
      code: 'P-ARCH-BU', name: 'Blocked Unit Product', defaultBusinessUnitId: archivedUnit.id, productType: 'service', salePriceMajor: '100',
    })).json()).toMatchObject({ ok: false, code: 'INVALID_BUSINESS_UNIT' });
    expect(await (await request('sales/invoices', {
      customerId, invoiceDate: today, lines: [{ ...line, businessUnitId: archivedUnit.id }],
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('purchases/bills', {
      supplierId, billDate: today, lines: [{ productId: line.productId, businessUnitId: archivedUnit.id, qty: 1, unitCostMajor: '100', taxRatePct: 0 }],
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });

    await expectPgErrorCode(withTenantTx(db, orgId, (tx) => tx.update(customers)
      .set({ status: 'deleted' }).where(eq(customers.id, customerId))), '23514');
    await expectPgErrorCode(withTenantTx(db, orgId, (tx) => tx.update(productBrands)
      .set({ status: 'archived' }).where(eq(productBrands.id, brandId))), '23514');
    await expectPgErrorCode(withTenantTx(db, orgId, (tx) => tx.update(orgMemberPolicies)
      .set({ status: 'deleted' }).where(eq(orgMemberPolicies.organizationId, orgId))), '23514');

    await withTenantTx(db, orgId, (tx) => tx.update(orgMemberPolicies)
      .set({ status: 'suspended' }).where(eq(orgMemberPolicies.organizationId, orgId)));
  });

  it('returns 409 RECORD_IN_USE on FK-blocked DELETE and 400 INVALID_REFERENCE on invalid FK insert', async () => {
    const { orgId, request, customerId, line } = await shop();
    const inv = await request('sales/invoices', { customerId, invoiceDate: today, lines: [line] });

    expect(inv.status).toBe(201);

    const delCustomer = () => withTenantTx(db, orgId, (tx) => tx.delete(customers).where(eq(customers.id, customerId)));
    const insertBadRef = (docNo: string) => withTenantTx(db, orgId, (tx) => tx.execute(
      sql`INSERT INTO sales_orders (organization_id, doc_type, doc_number, customer_id, doc_date)
          VALUES (${orgId}, 'SQ', ${docNo}, ${crypto.randomUUID()}, ${today})`
    ));
    const probe = new Hono();

    probe.onError(handleApiError);
    probe.delete('/probe/customer', async (c) => {
      await delCustomer();

      return c.json({ ok: true });
    });
    probe.post('/probe/customer-delete-rpc', async (c) => {
      await delCustomer();

      return c.json({ ok: true });
    });
    probe.delete('/probe/bad-ref-on-delete', async (c) => {
      await insertBadRef('SQ-BAD-DEL');

      return c.json({ ok: true });
    });
    probe.post('/probe/bad-ref', async (c) => {
      await insertBadRef('SQ-BAD-REF');

      return c.json({ ok: true });
    });

    const delRes = await probe.request('/probe/customer', { method: 'DELETE' });

    expect(delRes.status).toBe(409);
    expect(await delRes.json()).toMatchObject({
      ok: false, code: 'RECORD_IN_USE',
      error: 'This record has transaction history — archive it instead of deleting',
    });

    const rpcDelRes = await probe.request('/probe/customer-delete-rpc', { method: 'POST' });

    expect(rpcDelRes.status).toBe(409);
    expect(await rpcDelRes.json()).toMatchObject({ ok: false, code: 'RECORD_IN_USE' });

    const delBadRefRes = await probe.request('/probe/bad-ref-on-delete', { method: 'DELETE' });

    expect(delBadRefRes.status).toBe(400);
    expect(await delBadRefRes.json()).toMatchObject({ ok: false, code: 'INVALID_REFERENCE' });

    const badRefRes = await probe.request('/probe/bad-ref', { method: 'POST' });

    expect(badRefRes.status).toBe(400);
    expect(await badRefRes.json()).toMatchObject({ ok: false, code: 'INVALID_REFERENCE' });
  });
});
