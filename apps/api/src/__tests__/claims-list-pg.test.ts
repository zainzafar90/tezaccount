import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { salesInvoiceLines, withTenantTx } from '@tezaccount/db';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('GET /api/claims tenant-scoped claims register', () => {
  it('returns newly logged claims with resolution, approved amount, filters, and strict tenant isolation', async () => {
    const orgA = await shop();
    const orgB = await shop();
    const sale = await orgA.request('sales/invoices', {
      customerId: orgA.customerId,
      invoiceDate: today,
      lines: [orgA.line],
      inlineReceipt: { amountMajor: '1000', paymentMode: 'cash', bankAccountCode: NOMINAL_CODES.CASH_ON_HAND },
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
    const { claimNumber } = (await claimRes.json()) as { claimNumber: string };

    const listRes = await orgA.request(`claims?q=${encodeURIComponent(claimNumber)}`, undefined, undefined, 'GET');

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
    };

    expect(body.totalClaims).toBe(1);
    expect(body.allClaimsCount).toBe(1);
    expect(body.claims[0]).toMatchObject({
      claimNumber,
      sourceInvoiceNumber: invoiceNumber,
      resolution: 'partial_allowance',
      approvedAmount: 250.5,
    });

    const orgBList = await orgB.request('claims', undefined, undefined, 'GET');

    expect(orgBList.status).toBe(200);
    const orgBBody = (await orgBList.json()) as { claims: unknown[]; totalClaims: number };

    expect(orgBBody.totalClaims).toBe(0);
    expect(orgBBody.claims).toHaveLength(0);
  });
});
