import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { claims, orgMemberPolicies, products, salesInvoiceLines, withTenantTx } from '@tezaccount/db';
import { createApp } from '../app.js';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { ensureOrgOwnerUser } from '../modules/tenant/bootstrap-tenant.js';
import { adminDb, db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('GET /api/claims tenant-scoped claims register', () => {
  it('returns exact minor amounts, filters customer claims cleanly, enforces terminal immutability, and sells service items in POS', async () => {
    const orgA = await shop();
    const orgB = await shop();
    const sale = await orgA.request('sales/invoices', {
      customerId: orgA.customerId,
      invoiceDate: today,
      lines: [{ ...orgA.line, qty: 2 }],
      inlineReceipt: { amountMajor: '2000', paymentMode: 'cash', bankAccountCode: NOMINAL_CODES.CASH_ON_HAND },
    });

    expect(sale.status, await sale.clone().text()).toBe(201);
    const { invoiceId, invoiceNumber } = (await sale.json()) as { invoiceId: string; invoiceNumber: string };
    const [sold] = await withTenantTx(db, orgA.orgId, (tx) =>
      tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId))
    );

    const claimRes = await orgA.request('claims', {
      customerId: orgA.customerId, invoiceId, invoiceLineId: sold?.id, claimDate: today, qty: 1,
      resolution: 'partial_allowance', approvedAmountMajor: '250.50', surplusMode: 'unit_customer_credit', reason: 'Flickering screen',
    });

    expect(claimRes.status, await claimRes.clone().text()).toBe(201);
    const { claimId: settledId, claimNumber } = (await claimRes.json()) as { claimId: string; claimNumber: string };

    const openClaimRes = await orgA.request('claims', {
      customerId: orgA.customerId, invoiceId, invoiceLineId: sold?.id, claimDate: today, qty: 1,
      resolution: 'invoice_credit', surplusMode: 'unit_customer_credit', reason: 'Dead pixel cluster',
    });

    expect(openClaimRes.status, await openClaimRes.clone().text()).toBe(201);

    await withTenantTx(db, orgA.orgId, async (tx) => {
      const [base] = await tx.select().from(claims).where(eq(claims.id, settledId));

      if (!base) {
        throw new Error('Expected base claim row');
      }

      await tx.insert(claims).values([
        { ...base, id: crypto.randomUUID(), claimNumber: 'CLM-REJ-1', claimStatus: 'rejected', approvedAmountMinor: 0n, customerCreditLeftoverMinor: 0n, cashRefundMinor: 0n },
        { ...base, id: crypto.randomUUID(), claimNumber: 'RMA-SUP-1', direction: 'supplier_rma', claimStatus: 'logged', approvedAmountMinor: 0n, customerCreditLeftoverMinor: 0n, cashRefundMinor: 0n },
      ]);
    });

    const terminalErr = await withTenantTx(db, orgA.orgId, (tx) =>
      tx.update(claims).set({ reason: 'Mutated' }).where(eq(claims.id, settledId))
    ).catch((err: { cause?: { message?: string }; message?: string }) => err.cause?.message ?? err.message ?? '');

    expect(terminalErr).toMatch(/terminal status/i);

    const listRes = await orgA.request(`claims?limit=500&q=${encodeURIComponent(claimNumber)}`, undefined, undefined, 'GET');

    expect(listRes.status).toBe(200);
    const body = (await listRes.json()) as {
      claims: Array<{ claimNumber: string; sourceInvoiceNumber: string; resolution: string; approvedAmountMinor: string; approvedAmountMajor: string }>;
      totalClaims: number;
      allClaimsCount: number;
      openClaimsCount: number;
      filteredApprovedTotalMinor: string;
      limit: number;
    };

    expect(body.limit).toBe(500);
    expect(body.totalClaims).toBe(1);
    expect(body.allClaimsCount).toBe(3);
    expect(body.openClaimsCount).toBe(1);
    expect(body.filteredApprovedTotalMinor).toBe('25050');
    expect(body.claims[0]).toMatchObject({
      claimNumber, sourceInvoiceNumber: invoiceNumber, resolution: 'partial_allowance',
      approvedAmountMinor: '25050', approvedAmountMajor: '250.50',
    });

    const openBody = (await (await orgA.request('claims?status=open', undefined, undefined, 'GET')).json()) as { totalClaims: number; openClaimsCount: number };
    const settledBody = (await (await orgA.request('claims?status=settled', undefined, undefined, 'GET')).json()) as { totalClaims: number; claims: Array<{ claimNumber: string }> };
    const rejBody = (await (await orgA.request('claims?status=rejected', undefined, undefined, 'GET')).json()) as { totalClaims: number; claims: Array<{ id: string; claimNumber: string }> };
    const exactBody = (await (await orgA.request(`claims?claimNumber=${encodeURIComponent(claimNumber)}`, undefined, undefined, 'GET')).json()) as { totalClaims: number; claims: Array<{ claimNumber: string }> };

    expect(openBody).toMatchObject({ totalClaims: 1, openClaimsCount: 1 });
    expect(settledBody.totalClaims).toBe(1);
    expect(settledBody.claims[0]?.claimNumber).toBe(claimNumber);
    expect(rejBody.totalClaims).toBe(1);
    expect(rejBody.claims[0]?.claimNumber).toBe('CLM-REJ-1');
    expect(exactBody.totalClaims).toBe(1);
    expect(exactBody.claims[0]?.claimNumber).toBe(claimNumber);

    const rejId = rejBody.claims[0]?.id ?? '';
    const deleteTerminalErr = await withTenantTx(db, orgA.orgId, (tx) =>
      tx.delete(claims).where(eq(claims.id, rejId))
    ).catch((err: { cause?: { message?: string }; message?: string }) => err.cause?.message ?? err.message ?? '');

    expect(deleteTerminalErr).toMatch(/terminal status/i);

    const orgBBody = (await (await orgB.request('claims', undefined, undefined, 'GET')).json()) as {
      claims: unknown[];
      totalClaims: number;
      allClaimsCount: number;
      openClaimsCount: number;
      filteredApprovedTotalMinor: string;
    };

    expect(orgBBody).toMatchObject({ totalClaims: 0, allClaimsCount: 0, openClaimsCount: 0, filteredApprovedTotalMinor: '0' });
    expect(orgBBody.claims).toHaveLength(0);

    const svcRes = await orgA.request('masters/products', {
      code: 'SRV-LAB', name: 'Fitting Service', productType: 'service', salePriceMajor: '500',
    });

    expect(svcRes.status, await svcRes.clone().text()).toBe(201);
    const { product: svcProduct } = (await svcRes.json()) as { product: { id: string } };
    const posBody = (await (await orgA.request('masters/search?type=products&q=SRV-LAB&posSellable=1', undefined, undefined, 'GET')).json()) as { items: Array<{ code: string }> };

    expect(posBody.items.some((item) => item.code === 'SRV-LAB')).toBe(true);

    const posCheckout = await orgA.request('pos/checkout', {
      saleDate: today,
      paymentMode: 'cash',
      bankAccountCode: NOMINAL_CODES.CASH_ON_HAND,
      lines: [{ productId: svcProduct.id, qty: 1, taxRatePct: 0 }],
    });

    expect(posCheckout.status, await posCheckout.clone().text()).toBe(201);

    const claimsClerkApp = createApp({
      db, adminDb,
      resolveSession: async () => ({
        organizationId: orgA.orgId, actorId: crypto.randomUUID(), actorRole: 'clerk',
        isOrgAdmin: false, canOverrideWarranty: false,
        permissions: { customer_claims: ['view', 'add'] },
      }),
    });
    const forbiddenClerkApp = createApp({
      db, adminDb,
      resolveSession: async () => ({
        organizationId: orgA.orgId, actorId: crypto.randomUUID(), actorRole: 'clerk',
        isOrgAdmin: false, canOverrideWarranty: false,
        permissions: { products: ['view'] },
      }),
    });
    const invoiceOnlyClerkApp = createApp({
      db, adminDb,
      resolveSession: async () => ({
        organizationId: orgA.orgId, actorId: crypto.randomUUID(), actorRole: 'clerk',
        isOrgAdmin: false, canOverrideWarranty: false,
        permissions: { sales_invoices: ['view'] },
      }),
    });
    const claimableRes = await claimsClerkApp.request(`/api/sales/returnable-lines?invoiceId=${encodeURIComponent(invoiceId)}`);
    const deniedRes = await forbiddenClerkApp.request(`/api/sales/returnable-lines?invoiceId=${encodeURIComponent(invoiceId)}`);
    const claimsListAllowed = await claimsClerkApp.request('/api/claims');
    const claimsListDenied = await invoiceOnlyClerkApp.request('/api/claims');

    expect(claimableRes.status).toBe(200);
    expect(deniedRes.status).toBe(403);
    expect(claimsListAllowed.status).toBe(200);
    expect(claimsListDenied.status).toBe(403);

    const fixedClerkId = await ensureOrgOwnerUser(adminDb, orgA.orgId, `fixed-${crypto.randomUUID().slice(0, 8)}@example.test`);

    await withTenantTx(db, orgA.orgId, async (tx) => {
      await tx.update(orgMemberPolicies).set({ isOrgAdmin: false, fixedDiscount: true }).where(eq(orgMemberPolicies.userId, fixedClerkId));
      await tx.update(products).set({ itemDiscountBps: 1000, salePriceMinor: 10000n }).where(eq(products.id, orgA.line.productId));
    });

    const prodBRes = await orgA.request('masters/products', { code: 'HI-B', name: 'High B', productType: 'service', salePriceMajor: '10000' });
    const prodBId = ((await prodBRes.json()) as { product: { id: string } }).product.id;
    const fixedClerkApp = createApp({
      db, adminDb,
      resolveSession: async () => ({
        organizationId: orgA.orgId, actorId: fixedClerkId, actorRole: 'clerk',
        isOrgAdmin: false, canOverrideWarranty: false,
        permissions: { pos_counter: ['view', 'add'] },
      }),
    });
    const pennyFlatRes = await fixedClerkApp.request('/api/pos/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({
        saleDate: today, paymentMode: 'cash', bankAccountCode: NOMINAL_CODES.CASH_ON_HAND,
        discountType: 'amount', discountValue: 0.01,
        lines: [{ productId: orgA.line.productId, qty: 1, taxRatePct: 0 }, { productId: prodBId, qty: 1, taxRatePct: 0 }],
      }),
    });

    expect(pennyFlatRes.status, await pennyFlatRes.clone().text()).toBe(403);
    expect(await pennyFlatRes.json()).toMatchObject({ code: 'DISCOUNT_OVERRIDE_FORBIDDEN' });

    const bigLimitRes = await orgA.request('masters/customers', {
      accountNumber: 'BIG1', businessName: 'Mega Limit Corp', termDays: 30, creditLimitMajor: '90000000000001.00',
    });

    expect(bigLimitRes.status, await bigLimitRes.clone().text()).toBe(201);
    const searchBig = (await (await orgA.request('masters/search?type=customers&q=BIG1', undefined, undefined, 'GET')).json()) as {
      items: Array<{ accountNumber: string; creditLimitMinor?: string }>;
    };

    expect(searchBig.items.find((c) => c.accountNumber === 'BIG1')?.creditLimitMinor).toBe('9000000000000100');
  });
});
