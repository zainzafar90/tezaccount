import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { claimMachine, transition } from '@tezaccount/accounting-core';
import { claims, createDb, salesInvoiceLines, withTenantTx } from '@tezaccount/db';
import { createApp } from '../app.js';
import { loadApiConfig } from '../config/env.js';
import { ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';
import { db, shop, today } from './workflow-shop.fixture.js';

interface ClaimListBody {
  claims: Array<{
    id: string; claimNumber: string; status: string; bucket: string; resolution: string; qty: number;
    approvedAmount: number; approvedAmountMinor: string;
    customer: { id: string; name: string; accountNo: string } | null;
    invoice: { id: string; number: string } | null;
    product: { name: string; code: string };
    supplierRma: { exists: boolean; status: string };
  }>;
  total: number;
  counts: { all: number; open: number; settled: number; rejected: number };
}

type Shop = Awaited<ReturnType<typeof shop>>;

async function list(store: Shop, query = '') {
  const response = await store.request('claims' + query);

  expect(response.status, await response.clone().text()).toBe(200);

  return await response.json() as ClaimListBody;
}

async function sellAndClaim(store: Shop, remedies: Array<{ resolution: string; approvedAmountMajor: string }>) {
  const sale = await store.request('sales/invoices', { customerId: store.customerId, invoiceDate: today, lines: [{ ...store.line, qty: 3 }] });

  expect(sale.status, await sale.clone().text()).toBe(201);
  const { invoiceId, invoiceNumber } = await sale.json() as { invoiceId: string; invoiceNumber: string };
  const [sold] = await withTenantTx(db, store.orgId, tx => tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId)));
  const logged: Array<{ claimId: string; claimNumber: string }> = [];

  for (const remedy of remedies) {
    const response = await store.request('claims', {
      customerId: store.customerId, invoiceId, invoiceLineId: sold?.id, claimDate: today, qty: 1, reason: 'Faulty display', ...remedy,
    });

    expect(response.status, await response.clone().text()).toBe(201);
    logged.push(await response.json() as { claimId: string; claimNumber: string });
  }

  return { invoiceId, invoiceNumber, logged };
}

describe.skipIf(!process.env.RUN_PG_TESTS)('GET /api/claims lists Customer Claims per tenant', () => {
  const adminDb = createDb(loadApiConfig().databaseAdminUrl);

  it('shows a newly logged Claim as open, scopes it to its Organization, and buckets settled and rejected Claims apart', async () => {
    const storeA = await shop();
    const storeB = await shop();
    const { invoiceNumber, logged } = await sellAndClaim(storeA, [
      { resolution: 'invoice_credit', approvedAmountMajor: '1000' },
      { resolution: 'partial_allowance', approvedAmountMajor: '250.25' },
    ]);
    const [quarantined, allowance] = logged;
    const [source] = await withTenantTx(db, storeA.orgId, tx => tx.select().from(claims).where(eq(claims.id, quarantined?.claimId ?? '')));
    const rejectedStatus = transition(claimMachine, transition(claimMachine, 'logged', 'INSPECT', {}).to, 'REJECT', {}).to;

    await adminDb.insert(claims).values({
      organizationId: storeA.orgId, claimNumber: 'CLM-REJ-' + storeA.orgId.slice(0, 6), customerId: storeA.customerId,
      sourceInvoiceId: source?.sourceInvoiceId, sourceInvoiceLineId: source?.sourceInvoiceLineId, businessUnitId: source?.businessUnitId ?? '',
      productId: source?.productId ?? '', claimDate: today, qtyBase: '1', resolution: 'invoice_credit', claimStatus: rejectedStatus,
      warrantyStatusAtClaim: 'valid', reason: 'Physical damage, not covered',
    });

    const all = await list(storeA);
    const fresh = all.claims.find(row => row.id === quarantined?.claimId);

    expect(all.counts).toEqual({ all: 3, open: 1, settled: 1, rejected: 1 });
    expect(all.total).toBe(3);
    expect(fresh).toMatchObject({
      claimNumber: quarantined?.claimNumber, status: 'approved', bucket: 'open', resolution: 'invoice_credit', qty: 1,
      approvedAmount: 1000, approvedAmountMinor: '100000',
      customer: { id: storeA.customerId, name: 'Customer One', accountNo: 'CUS1' },
      invoice: { number: invoiceNumber }, product: { name: 'Display', code: 'SKU1' },
      supplierRma: { exists: true, status: 'open_with_supplier' },
    });
    expect(all.claims.find(row => row.id === allowance?.claimId)).toMatchObject({
      status: 'settled', bucket: 'settled', approvedAmountMinor: '25025', supplierRma: { exists: false, status: 'not_required' },
    });

    const open = await list(storeA, '?status=open');

    expect(open.claims.map(row => row.id)).toEqual([quarantined?.claimId]);
    expect(open.total).toBe(1);
    expect((await list(storeA, '?status=settled')).claims.map(row => row.id)).toEqual([allowance?.claimId]);
    expect(all.claims.find(row => row.status === 'rejected')).toMatchObject({ bucket: 'rejected' });

    const settled = await storeA.request('claims/settle-rma', {
      claimId: quarantined?.claimId, supplierId: storeA.supplierId, outcome: 'supplier_credit', settledDate: today,
    });

    expect(settled.status, await settled.clone().text()).toBe(200);
    expect((await list(storeA, '?status=open')).claims).toEqual([]);
    expect((await list(storeA, '?status=settled')).claims.find(row => row.id === quarantined?.claimId)).toMatchObject({
      status: 'settled', supplierRma: { exists: true, status: 'supplier_credit' },
    });

    const foreign = await list(storeB);

    expect(foreign).toMatchObject({ claims: [], total: 0, counts: { all: 0, open: 0, settled: 0, rejected: 0 } });
    expect((await list(storeB, '?q=' + encodeURIComponent(quarantined?.claimNumber ?? ''))).total).toBe(0);
    expect((await list(storeB, '?customerId=' + storeA.customerId)).total).toBe(0);
    expect(await withTenantTx(db, storeB.orgId, tx => tx.select().from(claims).where(eq(claims.organizationId, storeA.orgId)))).toEqual([]);
  });

  it('searches by Claim number, Customer, invoice and product, pages results and validates filters', async () => {
    const store = await shop();
    const { invoiceNumber, logged } = await sellAndClaim(store, [
      { resolution: 'partial_allowance', approvedAmountMajor: '100' },
      { resolution: 'partial_allowance', approvedAmountMajor: '200' },
    ]);
    const ids = logged.map(row => row.claimId).sort();

    for (const needle of [logged[0]?.claimNumber ?? '', 'customer one', 'cus1', invoiceNumber, 'display', 'sku1']) {
      const found = await list(store, '?q=' + encodeURIComponent(needle));

      expect(found.total, needle).toBeGreaterThanOrEqual(1);
    }

    expect((await list(store, '?q=' + encodeURIComponent(logged[1]?.claimNumber ?? ''))).claims.map(row => row.id)).toEqual([logged[1]?.claimId]);
    expect((await list(store, '?q=no-such-claim')).total).toBe(0);
    expect((await list(store, '?q=100%25')).total).toBe(0);

    const first = await list(store, '?limit=1&offset=0');
    const second = await list(store, '?limit=1&offset=1');

    expect(first.total).toBe(2);
    expect(second.total).toBe(2);
    expect([first.claims[0]?.id, second.claims[0]?.id].sort()).toEqual(ids);
    expect((await list(store, '?limit=1&offset=2')).claims).toEqual([]);
    expect((await list(store, '?customerId=' + store.customerId)).total).toBe(2);

    for (const bad of ['?status=rejected', '?status=bogus', '?limit=0', '?limit=201', '?offset=-1', '?customerId=nope']) {
      expect((await store.request('claims' + bad)).status, bad).toBe(400);
    }
  });

  it('requires customer_claims:view for non-admin members', async () => {
    const store = await shop();
    const actorId = await ensureOrgOwnerUser(adminDb, store.orgId, 'claims-view-' + store.orgId.slice(0, 8) + '@example.test');
    const memberApp = (permissions: Record<string, string[]>) => createApp({
      db, adminDb,
      resolveSession: async () => ({
        organizationId: store.orgId, actorId, actorRole: 'clerk', isOrgAdmin: false, canOverrideWarranty: false, permissions,
      }),
    });

    expect((await memberApp({ sales_invoices: ['view'] }).request('/api/claims')).status).toBe(403);
    expect((await memberApp({ customer_claims: ['view'] }).request('/api/claims')).status).toBe(200);
  });
});
