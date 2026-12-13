import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { orgMemberPolicies, organizations, products, salesInvoiceLines, withTenantTx } from '@tezaccount/db';
import { createApp } from '../app.js';
import { ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';
import { adminDb, db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('3-decimal base currency Claims posting and listing', () => {
  it('scales partial allowance approvedAmountMajor with org baseDigits and exposes baseCurrency in GET /api/claims', async () => {
    const kwdOrg = await shop();

    await withTenantTx(db, kwdOrg.orgId, (tx) =>
      tx.update(organizations).set({ baseCurrency: 'KWD' }).where(eq(organizations.id, kwdOrg.orgId))
    );

    const sale = await kwdOrg.request('sales/invoices', {
      customerId: kwdOrg.customerId,
      invoiceDate: today,
      lines: [{ ...kwdOrg.line, qty: 1 }],
    });

    expect(sale.status, await sale.clone().text()).toBe(201);
    const { invoiceId } = (await sale.json()) as { invoiceId: string };
    const [sold] = await withTenantTx(db, kwdOrg.orgId, (tx) =>
      tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId))
    );

    const claimRes = await kwdOrg.request('claims', {
      customerId: kwdOrg.customerId,
      invoiceId,
      invoiceLineId: sold?.id,
      claimDate: today,
      qty: 1,
      resolution: 'partial_allowance',
      approvedAmountMajor: '10.00',
      surplusMode: 'unit_customer_credit',
      reason: 'KWD three-decimal partial allowance',
    });

    expect(claimRes.status, await claimRes.clone().text()).toBe(201);
    const { claimNumber } = (await claimRes.json()) as { claimNumber: string };
    const listRes = await kwdOrg.request(`claims?claimNumber=${encodeURIComponent(claimNumber)}`, undefined, undefined, 'GET');

    expect(listRes.status).toBe(200);
    const body = (await listRes.json()) as {
      baseCurrency: string;
      baseDigits: number;
      filteredApprovedTotalMinor: string;
      filteredApprovedTotalMajor: string;
      claims: Array<{ claimNumber: string; approvedAmountMinor: string; approvedAmountMajor: string }>;
    };

    expect(body.baseCurrency).toBe('KWD');
    expect(body.baseDigits).toBe(3);
    expect(body.filteredApprovedTotalMinor).toBe('10000');
    expect(body.filteredApprovedTotalMajor).toBe('10.000');
    expect(body.claims[0]).toMatchObject({
      claimNumber,
      approvedAmountMinor: '10000',
      approvedAmountMajor: '10.000',
    });

    const fixedClerkId = await ensureOrgOwnerUser(adminDb, kwdOrg.orgId, `zero-disc-${crypto.randomUUID().slice(0, 8)}@example.test`);

    await withTenantTx(db, kwdOrg.orgId, async (tx) => {
      await tx.update(orgMemberPolicies).set({ isOrgAdmin: false, fixedDiscount: true }).where(eq(orgMemberPolicies.userId, fixedClerkId));
      await tx.update(products).set({ itemDiscountBps: 1000 }).where(eq(products.id, kwdOrg.line.productId));
    });

    const clerkApp = createApp({
      db, adminDb,
      resolveSession: async () => ({
        organizationId: kwdOrg.orgId, actorId: fixedClerkId, actorRole: 'clerk',
        isOrgAdmin: false, canOverrideWarranty: false,
        permissions: { sales_invoices: ['view', 'add'] },
      }),
    });
    const zeroDiscRes = await clerkApp.request('/api/sales/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({
        customerId: kwdOrg.customerId, invoiceDate: today,
        lines: [{ ...kwdOrg.line, qty: 1, discountPct: 0 }],
      }),
    });

    expect(zeroDiscRes.status, await zeroDiscRes.clone().text()).toBe(403);
    expect(await zeroDiscRes.json()).toMatchObject({ code: 'DISCOUNT_OVERRIDE_FORBIDDEN' });
  });
});
