import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  accounts, journalEntries, journalLines, products, salesInvoiceLines, salesInvoices, salesReceipts, withTenantTx, type TezAccountTx,
} from '@tezaccount/db';
import { queryDashboardAgingAndTopSqlTx } from '../modules/dashboard/dashboard-metrics-sql.helper.js';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { db, shop, today } from './workflow-shop.fixture.js';

type Shop = Awaited<ReturnType<typeof shop>>;
type DocType = 'SI' | 'SC' | 'SR';

function document({ orgId: organizationId, customerId }: Shop, docType: DocType) {
  const id = crypto.randomUUID();
  const journalEntryId = crypto.randomUUID();
  const voucherNo = docType + '-' + id.slice(0, 10);
  const common = { id, customerId, organizationId, docType, journalEntryId };

  return {
    journal: {
      id: journalEntryId, organizationId, entryDate: today, voucherType: docType, voucherNo,
      sourceEntityType: 'octal_history', sourceEntityId: id,
    },
    invoice: {
      ...common, invoiceDate: today, invoiceNumber: voucherNo, subtotalMinor: 100n, totalMinor: 100n,
      dueDate: null, importedMissingDue: true, balanceDueMinor: 100n,
    },
    receipt: {
      ...common, voucherNo, receiptDate: today, bankAccountId: null, importedNoCash: true,
      paymentMode: 'discount', totalSettledMinor: 100n, cashAmountMinor: 0n,
    },
  };
}

async function post(tx: TezAccountTx, doc: ReturnType<typeof document>, cash = false) {
  const { id: journalEntryId, organizationId, voucherType } = doc.journal;
  const rows = await tx.select().from(accounts).where(eq(accounts.organizationId, organizationId));
  const getId = (code: string) => {
    const account = rows.find(r => r.code === code);

    if (!account) {
      throw new Error('Account missing');
    }

    return account.id;
  };
  const debtors = getId(NOMINAL_CODES.DEBTORS);
  const adjustment = getId(cash ? NOMINAL_CODES.CASH_ON_HAND : NOMINAL_CODES.SALES_RETURNS);
  const sale = voucherType === 'SI';
  const common = { organizationId, journalEntryId };

  await tx.insert(journalLines).values([
    { ...common, lineNo: 1, accountId: sale ? debtors : adjustment, debitBaseMinor: 100n, debitTxnMinor: 100n },
    { ...common, lineNo: 2, accountId: sale ? getId(NOMINAL_CODES.SALES_INCOME) : debtors, creditBaseMinor: 100n, creditTxnMinor: 100n },
  ]);
  await tx.update(journalEntries).set({ status: 'posted' }).where(eq(journalEntries.id, journalEntryId));
}

async function reject(work: Promise<unknown>, code = '23514') {
  await expect(work).rejects.toSatisfy((error: { cause?: {code: string}; code?: string }) =>
    (error.cause?.code ?? error.code) === code
  );
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Historical sales evidence', () => {
  it('accepts draft → document → posted and preserves unknowns in registers, details and aging', async () => {
    const s = await shop();
    const si = document(s, 'SI');
    const sc = document(s, 'SC');
    const sr = document(s, 'SR');

    await withTenantTx(db, s.orgId, async tx => {
      const [product] = await tx.select().from(products).where(eq(products.id, s.line.productId));

      if (!product?.defaultBusinessUnitId) {
        throw new Error('Missing Business Unit');
      }

      for (const doc of [si, sc, sr]) {
        await tx.insert(journalEntries).values(doc.journal);

        if (doc === sr) {
          await tx.insert(salesReceipts).values(doc.receipt);
        } else {
          await tx.insert(salesInvoices).values(doc.invoice);
          await tx.insert(salesInvoiceLines).values({
            organizationId: s.orgId, productId: product.id, businessUnitId: product.defaultBusinessUnitId,
            invoiceId: doc.invoice.id, historicalRef: doc.invoice.invoiceNumber, lineNo: 1,
            qtyUom: '1', qtyBase: '1', unitPriceMinor: 100n, lineTotalMinor: 100n,
          });
        }

        await post(tx, doc);
      }
    });

    const read = async (url: string) => {
      const res = await s.request(url);

      expect(res.status).toBe(200);

      return res.json();
    };

    expect(await read('sales/invoices')).toMatchObject({
      invoices: expect.arrayContaining([expect.objectContaining({ id: si.invoice.id, dueDate: null, daysPastDue: null })]),
    });
    expect(await read('sales/invoices/' + sc.invoice.id + '/detail')).toMatchObject({ invoice: { dueDate: null } });
    expect(await read('sales/receipts')).toMatchObject({ receipts: [{ paymentMode: 'discount', bankName: '—' }] });
    expect(await read('sales/receipts/' + sr.receipt.id + '/detail')).toMatchObject({
      receipt: { bankCode: '', bankName: '—', cashAmount: 0, totalSettled: 1 },
    });

    const aging = await withTenantTx(db, s.orgId, tx => queryDashboardAgingAndTopSqlTx(tx, {
      organizationId: s.orgId, kind: 'ar', today,
    }));

    expect(aging.buckets).toMatchObject({ undated: 1, current: 0, d90Plus: 0, total: 1 });
    expect(aging.chart).toContainEqual(expect.objectContaining({ key: 'undated', count: 1, amount: 1 }));
    expect(aging.topDocs[0]?.dueDate).toBeNull();

    await reject(withTenantTx(db, s.orgId, tx => tx.update(salesInvoices).set({ fbrQrPayload: 'invalid' }).where(eq(salesInvoices.id, si.invoice.id))));
    await reject(withTenantTx(db, s.orgId, tx => tx.update(salesInvoices).set({ dueDate: today, importedMissingDue: false }).where(eq(salesInvoices.id, si.invoice.id))));
    await reject(withTenantTx(db, s.orgId, tx => tx.update(journalEntries).set({ status: 'reversed' }).where(eq(journalEntries.id, si.journal.id))));
  });

  it('requires import markers and matching Journal provenance through commit', async () => {
    const s = await shop();
    const si = document(s, 'SI');
    const sr = document(s, 'SR');

    await reject(withTenantTx(db, s.orgId, tx => tx.insert(salesInvoices).values({
      ...si.invoice, journalEntryId: null, importedMissingDue: false,
    })));
    await reject(withTenantTx(db, s.orgId, tx => tx.insert(salesReceipts).values({
      ...sr.receipt, journalEntryId: null, importedNoCash: false,
    })));

    for (const delta of [
      null, { sourceEntityType: 'sale' }, { sourceEntityId: crypto.randomUUID() },
      { voucherType: 'SC' }, { voucherNo: 'wrong' }, { entryDate: s.past },
    ]) {
      await reject(withTenantTx(db, s.orgId, async tx => {
        await tx.insert(journalEntries).values({ ...si.journal, ...delta });
        await tx.insert(salesInvoices).values(si.invoice);

        if (delta) {
          await post(tx, si);
        }
      }));
    }

    const foreign = await shop();

    await withTenantTx(db, foreign.orgId, async tx => {
      si.journal.organizationId = foreign.orgId;

      await tx.insert(journalEntries).values(si.journal);
      await post(tx, si);
    });
    await reject(withTenantTx(db, s.orgId, tx => tx.insert(salesInvoices).values(si.invoice)));
  });

  it('rejects cash, withholding, advances and false discount evidence', async () => {
    const s = await shop();
    const sr = document(s, 'SR');

    for (const delta of [
      { cashAmountMinor: 1n }, { whtAmountMinor: 1n }, { unallocatedMinor: 1n },
      { totalSettledMinor: 0n }, { paymentMode: 'cash' }, { docType: 'RF' }, null,
    ]) {
      await reject(withTenantTx(db, s.orgId, async tx => {
        await tx.insert(journalEntries).values(sr.journal);
        await tx.insert(salesReceipts).values({ ...sr.receipt, ...delta });
        await post(tx, sr, !delta);
      }));
    }
  });
});
