import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { businessUnits, salesInvoiceLines, salesInvoices, supplierBills, withTenantTx } from '@tezaccount/db';
import { postJournalInTx } from '../modules/ledger/journal-writer.js';
import { NOMINAL_CODES as codes } from '../modules/ledger/nominal-codes.js';
import { db, shop, today } from './workflow-shop.fixture.js';

it.skipIf(!process.env.RUN_PG_TESTS)('keeps imported Sales Invoices readable without authorizing stock or credit reversals', async () => {
  const { orgId, request, customerId, line } = await shop();
  const invoiceId = crypto.randomUUID();
  const invoiceLineId = crypto.randomUUID();

  await withTenantTx(db, orgId, async tx => {
    const [unit] = await tx.select().from(businessUnits).where(eq(businessUnits.organizationId, orgId));
    const [bill] = await tx.select().from(supplierBills).where(eq(supplierBills.organizationId, orgId));

    if (!bill?.branchId || !unit) {
      throw new Error('Missing fixture Branch');
    }

    const branchId = bill.branchId;
    const journal = await postJournalInTx(tx, {
      organizationId: orgId, branchId, voucherType: 'SI', entryDate: today,
      sourceEntityType: 'octal_history', sourceEntityId: invoiceId,
      lines: [
        { accountCode: codes.DEBTORS, partyId: customerId, partyType: 'customer', debitBaseMinor: 900n, creditBaseMinor: 0n },
        { accountCode: codes.SALES_INCOME, debitBaseMinor: 0n, creditBaseMinor: 900n },
      ],
    });

    await tx.insert(salesInvoices).values({
      id: invoiceId, organizationId: orgId, customerId, branchId, invoiceNumber: journal.voucherNo,
      invoiceDate: today, dueDate: today, journalEntryId: journal.id, status: 'approved',
      subtotalMinor: 1000n, discountMinor: 100n, totalMinor: 900n, balanceDueMinor: 900n,
    });
    await tx.insert(salesInvoiceLines).values({
      organizationId: orgId, id: invoiceLineId, invoiceId, businessUnitId: unit.id, productId: line.productId, lineNo: 1,
      qtyBase: '1', qtyUom: '1', unitPriceMinor: 1000n, lineTotalMinor: 1000n,
    });
  });

  const detail = () => request('sales/invoices/' + invoiceId + '/detail');

  expect(await (await detail()).json()).toMatchObject({ invoice: { historical: true } });
  expect(await (await request('sales/returnable-lines?lineId=' + invoiceLineId)).json()).toMatchObject({ lines: [], historical: true });
  expect(await (await request('sales/returnable-lines?q=NoSuchItem')).json()).toEqual({ lines: [] });

  const credit = () => request('sales/credits', {
    invoiceId, creditDate: today, restockType: 'good_stock', lines: [{ invoiceLineId, productId: line.productId, qty: 1 }],
  });
  const attempts = await Promise.all([
    credit(), credit(),
    request('claims', {
      customerId, invoiceId, invoiceLineId, claimDate: today, qty: 1, resolution: 'invoice_credit',
      reason: 'Broken display', surplusMode: 'cash_refund', managerOverrideExpired: true,
    }),
    request('sales/invoices/' + invoiceId + '/void', { reason: 'Incorrect document' }),
  ]);

  for (const result of attempts) {
    expect(result.status, await result.clone().text()).toBe(409);
    expect(await result.text()).toContain('HISTORICAL_DOCUMENT_RESTRICTED');
  }

  const [unchanged] = await withTenantTx(db, orgId, tx => tx.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId)));

  expect(unchanged).toMatchObject({ status: 'approved', creditedMinor: 0n, balanceDueMinor: 900n });
  const native = await request('sales/invoices', { customerId, invoiceDate: today, lines: [line] });

  expect(native.status).toBe(201);
  expect(await (await request('sales/returnable-lines?customerId=' + customerId)).json())
    .toMatchObject({ lines: [{ productId: line.productId, returnableQty: 1 }] });
});
