import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { claims, salesInvoiceLines, withTenantTx } from '@tezaccount/db';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('GET /api/claims tenant-scoped claims register', () => {
  it('returns newly logged claims with resolution, approved amount, filters, and strict tenant isolation', async () => {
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
      customerId: orgA.customerId,
      invoiceId,
      invoiceLineId: sold?.id,
      claimDate: today,
      qty: 1,
      resolution: 'partial_allowance',
      approvedAmountMajor: '250.50',
      surplusMode: 'unit_customer_credit',
      reason: 'Flickering screen',
    });

    expect(claimRes.status, await claimRes.clone().text()).toBe(201);
    const { claimNumber } = (await claimRes.json()) as { claimId: string; claimNumber: string };

    const openClaimRes = await orgA.request('claims', {
      customerId: orgA.customerId,
      invoiceId,
      invoiceLineId: sold?.id,
      claimDate: today,
      qty: 1,
      resolution: 'invoice_credit',
      surplusMode: 'unit_customer_credit',
      reason: 'Dead pixel cluster',
    });

    expect(openClaimRes.status, await openClaimRes.clone().text()).toBe(201);
    const { claimId: openClaimId } = (await openClaimRes.json()) as { claimId: string; claimNumber: string };

    const listRes = await orgA.request(`claims?limit=500&q=${encodeURIComponent(claimNumber)}`, undefined, undefined, 'GET');

    expect(listRes.status).toBe(200);
    const body = (await listRes.json()) as {
      claims: Array<{
        claimNumber: string;
        sourceInvoiceNumber: string;
        resolution: string;
        approvedAmount: number;
        claimStatus: string;
      }>;
      totalClaims: number;
      allClaimsCount: number;
      openClaimsCount: number;
      limit: number;
    };

    expect(body.limit).toBe(500);
    expect(body.totalClaims).toBe(1);
    expect(body.allClaimsCount).toBe(2);
    expect(body.openClaimsCount).toBe(1);
    expect(body.claims[0]).toMatchObject({
      claimNumber,
      sourceInvoiceNumber: invoiceNumber,
      resolution: 'partial_allowance',
      approvedAmount: 250.5,
    });

    await withTenantTx(db, orgA.orgId, (tx) =>
      tx.update(claims).set({ claimStatus: 'rejected' }).where(eq(claims.id, openClaimId))
    );
    const openAfterReject = await orgA.request('claims?status=open', undefined, undefined, 'GET');
    const openBody = (await openAfterReject.json()) as { claims: unknown[]; totalClaims: number; openClaimsCount: number };

    expect(openBody.totalClaims).toBe(0);
    expect(openBody.openClaimsCount).toBe(0);
    expect(openBody.claims).toHaveLength(0);

    const orgBList = await orgB.request('claims', undefined, undefined, 'GET');

    expect(orgBList.status).toBe(200);
    const orgBBody = (await orgBList.json()) as { claims: unknown[]; totalClaims: number };

    expect(orgBBody.totalClaims).toBe(0);
    expect(orgBBody.claims).toHaveLength(0);

    const svcRes = await orgA.request('masters/products', {
      code: 'SRV-LAB', name: 'Fitting Service', productType: 'service', salePriceMajor: '500',
    });

    expect(svcRes.status, await svcRes.clone().text()).toBe(201);
    const posSearch = await orgA.request('masters/search?type=products&q=SRV-LAB&posSellable=1', undefined, undefined, 'GET');
    const posBody = (await posSearch.json()) as { items: Array<{ code: string }> };

    expect(posBody.items.some((item) => item.code === 'SRV-LAB')).toBe(true);
  });
});
