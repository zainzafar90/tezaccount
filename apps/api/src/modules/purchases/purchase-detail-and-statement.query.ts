import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  accounts, businessUnits, invoiceUnitSlices, journalLines, receiptUnitAllocations, supplierBillExpenseLines, supplierBills, supplierPayments, suppliers,
  withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import { CURRENCY_BY_CODE, minorToNumber } from '@tezaccount/shared';
import { NotFoundError } from '../../infra/errors.js';
import { assertActorPermission } from '../../infra/tenant-context.js';
import { loadOrgLetterheadTx } from '../pdf/pdf-letterhead.query.js';
import { historicalBillDetail } from './history-bill-lines.query.js';
import { supplierDocumentStockLinesTx } from './supplier-credit-stock.js';

const READ_ONLY = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;
const txnDigits = (currency: string) => CURRENCY_BY_CODE.get(currency.toUpperCase())?.minorDigits ?? 2;

function mapSupplier(sup?: typeof suppliers.$inferSelect) {
  return {
    id: sup?.id ?? '', name: sup?.businessName ?? 'Supplier', accountNumber: sup?.accountNumber ?? '',
    phone: sup?.phone ?? '', address: sup?.billingAddress ?? '',
  };
}

function mapJournalLines(rows: Array<typeof journalLines.$inferSelect>, acctById: Map<string, { code: string; name: string }>) {
  return rows.map((jl) => {
    const acct = acctById.get(jl.accountId);

    return { code: acct?.code ?? '', account: acct?.name ?? '', description: jl.description ?? '', debit: minorToNumber(jl.debitBaseMinor), credit: minorToNumber(jl.creditBaseMinor) };
  });
}

function selectJournalLines(tx: TezAccountTx, organizationId: string, journalEntryId: string | null) {
  return journalEntryId
    ? tx.select().from(journalLines).where(and(eq(journalLines.journalEntryId, journalEntryId), eq(journalLines.organizationId, organizationId))).orderBy(asc(journalLines.lineNo))
    : Promise.resolve([]);
}

function selectAccounts(tx: TezAccountTx, organizationId: string, ids: string[]) {
  return ids.length > 0
    ? tx.select({ id: accounts.id, code: accounts.code, name: accounts.name }).from(accounts).where(and(eq(accounts.organizationId, organizationId), inArray(accounts.id, ids)))
    : Promise.resolve([]);
}

function selectUnits(tx: TezAccountTx, organizationId: string, ids: string[]) {
  return ids.length > 0
    ? tx.select({ id: businessUnits.id, name: businessUnits.name }).from(businessUnits).where(and(eq(businessUnits.organizationId, organizationId), inArray(businessUnits.id, ids)))
    : Promise.resolve([]);
}

export async function getSupplierBillDetail(
  db: TezAccountDb,
  organizationId: string,
  billId: string,
  actor?: { isOrgAdmin?: boolean; permissions?: Record<string, string[]> }
) {
  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const [org, [bill]] = await Promise.all([
        loadOrgLetterheadTx(tx, organizationId),
        tx.select().from(supplierBills).where(and(eq(supplierBills.id, billId), eq(supplierBills.organizationId, organizationId))).limit(1),
      ]);

      if (!bill) {
        throw new NotFoundError('Supplier bill not found');
      }

      if (actor) {
        assertActorPermission(actor.permissions, actor.isOrgAdmin, bill.docType === 'VC' ? 'supplier_credits' : 'supplier_bills', 'view');
      }

      const [[sup], lines, expRows, sliceRows, jLines] = await Promise.all([
        tx.select().from(suppliers).where(and(eq(suppliers.id, bill.supplierId), eq(suppliers.organizationId, organizationId))).limit(1),
        supplierDocumentStockLinesTx(tx, organizationId, bill),
        tx.select().from(supplierBillExpenseLines).where(and(eq(supplierBillExpenseLines.organizationId, organizationId), eq(supplierBillExpenseLines.billId, bill.id))),
        tx.select().from(invoiceUnitSlices).where(and(eq(invoiceUnitSlices.organizationId, organizationId), eq(invoiceUnitSlices.documentType, bill.docType), eq(invoiceUnitSlices.documentId, bill.id))),
        selectJournalLines(tx, organizationId, bill.journalEntryId),
      ]);
      const [unitRows, acctRows] = await Promise.all([
        selectUnits(tx, organizationId, [...new Set(sliceRows.map((s) => s.businessUnitId))]),
        selectAccounts(tx, organizationId, [...new Set([...expRows.map((e) => e.accountId), ...jLines.map((jl) => jl.accountId)])]),
      ]);
      const unitById = new Map(unitRows.map((u) => [u.id, u.name]));
      const acctById = new Map(acctRows.map((a) => [a.id, a]));
      const creditedMinor = bill.totalMinor > bill.paidMinor + bill.balanceDueMinor
        ? bill.totalMinor - bill.paidMinor - bill.balanceDueMinor
        : 0n;
      const history = lines.length || expRows.length ? undefined : await historicalBillDetail(tx, organizationId, bill.id);

      return {
        org,
        bill: {
          id: bill.id, docType: bill.docType, billNumber: bill.billNumber, billDate: bill.billDate,
          dueDate: bill.dueDate, status: bill.status,
          currencyCode: bill.currencyCode, exchangeRate: Number(bill.exchangeRate), shipmentRef: bill.shipmentRef,
          reference: bill.reference ?? '', notes: bill.notes ?? '',
          totalTxn: minorToNumber(bill.totalTxnMinor || bill.totalMinor, txnDigits(bill.currencyCode)),
          balanceDueTxn: minorToNumber(bill.balanceDueMinor === 0n ? 0n : (bill.balanceDueTxnMinor || bill.balanceDueMinor), txnDigits(bill.currencyCode)),
          subtotal: minorToNumber(bill.subtotalMinor), tax: minorToNumber(bill.taxMinor),
          total: minorToNumber(bill.totalMinor), paid: minorToNumber(bill.paidMinor),
          credited: minorToNumber(creditedMinor), balanceDue: minorToNumber(bill.balanceDueMinor),
        },
        supplier: mapSupplier(sup),
        lines: history?.lines ?? lines,
        expenseLines: history?.expenseLines ?? expRows.map((e) => {
          const acct = acctById.get(e.accountId);

          return {
            accountCode: acct?.code ?? '', accountName: acct?.name ?? 'Expense',
            description: e.description, amount: minorToNumber(e.amountMinor), tax: minorToNumber(e.taxMinor),
          };
        }),
        slices: sliceRows.map((s) => ({
          unitName: unitById.get(s.businessUnitId) ?? 'General',
          original: minorToNumber(s.originalAmountMinor), paid: minorToNumber(s.paidAmountMinor),
          remaining: minorToNumber(s.remainingAmountMinor),
        })),
        journalLines: mapJournalLines(jLines, acctById),
      };
    },
    READ_ONLY
  );
}

export async function getSupplierPaymentDetail(db: TezAccountDb, organizationId: string, paymentId: string) {
  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const [org, [pay]] = await Promise.all([
        loadOrgLetterheadTx(tx, organizationId),
        tx.select().from(supplierPayments).where(and(eq(supplierPayments.id, paymentId), eq(supplierPayments.organizationId, organizationId))).limit(1),
      ]);

      if (!pay) {
        throw new NotFoundError('Supplier payment not found');
      }

      const [[sup], [bank], allocRows, jLines] = await Promise.all([
        tx.select().from(suppliers).where(and(eq(suppliers.id, pay.supplierId), eq(suppliers.organizationId, organizationId))).limit(1),
        tx.select({ code: accounts.code, name: accounts.name }).from(accounts).where(and(eq(accounts.id, pay.bankAccountId), eq(accounts.organizationId, organizationId))).limit(1),
        tx.select().from(receiptUnitAllocations).where(and(eq(receiptUnitAllocations.organizationId, organizationId), eq(receiptUnitAllocations.settlementType, 'VP'), eq(receiptUnitAllocations.settlementId, pay.id))),
        selectJournalLines(tx, organizationId, pay.journalEntryId),
      ]);

      const billIds = [...new Set(allocRows.map((a) => a.documentId))];
      const unitIds = [...new Set(allocRows.map((a) => a.businessUnitId))];
      const acctIds = [...new Set(jLines.map((jl) => jl.accountId))];

      const [billRows, unitRows, acctRows] = await Promise.all([
        billIds.length > 0 ? tx.select({ id: supplierBills.id, billNumber: supplierBills.billNumber }).from(supplierBills).where(and(eq(supplierBills.organizationId, organizationId), inArray(supplierBills.id, billIds))) : Promise.resolve([]),
        selectUnits(tx, organizationId, unitIds),
        selectAccounts(tx, organizationId, acctIds),
      ]);

      const billById = new Map(billRows.map((b) => [b.id, b.billNumber]));
      const unitById = new Map(unitRows.map((u) => [u.id, u.name]));
      const acctById = new Map(acctRows.map((a) => [a.id, a]));

      return {
        org,
        payment: {
          id: pay.id, voucherNo: pay.voucherNo, docType: pay.docType, status: pay.status, paymentDate: pay.paymentDate,
          currencyCode: pay.currencyCode, exchangeRate: Number(pay.exchangeRate),
          cashAmountTxn: minorToNumber(pay.cashAmountTxnMinor || pay.cashAmountMinor, txnDigits(pay.currencyCode)),
          realizedFxGainLoss: minorToNumber(pay.realizedFxGainLossMinor),
          bankCode: bank?.code ?? '', bankName: bank?.name ?? 'Bank',
          paymentMode: pay.paymentMode, allocationMode: allocRows[0]?.allocationMode ?? 'pro_rata',
          reference: pay.reference ?? '', notes: pay.notes ?? '',
          cashAmount: minorToNumber(pay.cashAmountMinor), whtAmount: minorToNumber(pay.whtAmountMinor),
          totalSettled: minorToNumber(pay.totalSettledMinor), unallocated: minorToNumber(pay.unallocatedMinor),
        },
        supplier: mapSupplier(sup),
        allocations: allocRows.map((a) => ({
          billId: a.documentId,
          billNumber: billById.get(a.documentId) ?? 'Bill',
          unitName: unitById.get(a.businessUnitId) ?? 'General',
          allocated: minorToNumber(a.allocatedAmountMinor),
        })),
        journalLines: mapJournalLines(jLines, acctById),
      };
    },
    READ_ONLY
  );
}
