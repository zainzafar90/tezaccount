import { and, eq, inArray, ne } from 'drizzle-orm';
import {
  businessUnits, invoiceUnitSlices, supplierBills, suppliers, withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import { CURRENCY_BY_CODE, minorToNumber, type StatementLineItemDto } from '@tezaccount/shared';
import { NotFoundError } from '../../infra/errors.js';
import { queryPartyStatementFromLedgerTx } from '../ledger/party-ledger.query.js';
import { loadOrgLetterheadTx } from '../pdf/pdf-letterhead.query.js';
import { reportItemsTx } from '../reports/report-items.query.js';
import { loadSupplierStatementPaymentsTx } from './supplier-statement-payments.helper.js';

async function loadSupplierStatementItemsTx(
  tx: TezAccountTx,
  organizationId: string,
  supplierId: string,
  entries: Array<{ journalId: string; docType: string }>
): Promise<Map<string, StatementLineItemDto[]>> {
  const byJournal = new Map<string, StatementLineItemDto[]>();
  const billJournalIds = entries.filter((row) => row.docType === 'VI' || row.docType === 'VC').map((row) => row.journalId);

  if (billJournalIds.length === 0) {
    return byJournal;
  }

  const docs = await tx
    .select({ id: supplierBills.id, journalId: supplierBills.journalEntryId })
    .from(supplierBills)
    .where(and(
      eq(supplierBills.organizationId, organizationId),
      eq(supplierBills.supplierId, supplierId),
      ne(supplierBills.origin, 'opening_balance'),
      inArray(supplierBills.journalEntryId, billJournalIds)
    ));
  const itemsByBill = await reportItemsTx(tx, organizationId, false, docs.map((doc) => doc.id));

  for (const doc of docs) {
    if (!doc.journalId) {
      continue;
    }

    const lines = itemsByBill.get(doc.id);

    if (!lines || lines.length === 0) {
      continue;
    }

    byJournal.set(doc.journalId, lines.map((line) => ({
      kind: 'bill_line',
      productCode: line.code,
      productName: line.product,
      qty: line.qty === null ? null : minorToNumber(line.qty, 4),
      lineTotal: minorToNumber(line.amount),
      lineTotalMinor: line.amount.toString(),
    })));
  }

  return byJournal;
}

export async function getSupplierStatement(
  db: TezAccountDb,
  organizationId: string,
  supplierId: string,
  dateRange?: { fromDate?: string; toDate?: string; detailed?: boolean }
) {
  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const [org, [sup], billRows, unitRows, ledger] = await Promise.all([
        loadOrgLetterheadTx(tx, organizationId),
        tx.select().from(suppliers).where(and(eq(suppliers.id, supplierId), eq(suppliers.organizationId, organizationId))).limit(1),
        dateRange?.toDate ? [] : tx.select({
          id: supplierBills.id, docType: supplierBills.docType, status: supplierBills.status,
          currencyCode: supplierBills.currencyCode, balanceDueMinor: supplierBills.balanceDueMinor,
          balanceDueTxnMinor: supplierBills.balanceDueTxnMinor,
        }).from(supplierBills).where(and(eq(supplierBills.supplierId, supplierId), eq(supplierBills.organizationId, organizationId))),
        dateRange?.toDate ? [] : tx.select({ id: businessUnits.id, name: businessUnits.name }).from(businessUnits).where(eq(businessUnits.organizationId, organizationId)),
        queryPartyStatementFromLedgerTx(tx, organizationId, 'supplier', supplierId, dateRange),
      ]);

      if (!sup) {
        throw new NotFoundError('Supplier not found');
      }

      const activeBills = billRows.filter((b) => b.docType === 'VI' && b.status !== 'voided' && b.status !== 'draft');
      const activeBillIds = activeBills.map((b) => b.id);
      const paymentJournalIds = ledger.rows
        .filter((r) => r.docType === 'VP' || r.docType === 'VPW')
        .map((r) => r.journalId);
      const [sliceRows, paymentDetails, itemsByJournal] = await Promise.all([
        activeBillIds.length > 0
          ? tx.select().from(invoiceUnitSlices).where(and(eq(invoiceUnitSlices.organizationId, organizationId), eq(invoiceUnitSlices.documentType, 'VI'), inArray(invoiceUnitSlices.documentId, activeBillIds)))
          : Promise.resolve([]),
        loadSupplierStatementPaymentsTx(tx, organizationId, paymentJournalIds, supplierId),
        dateRange?.detailed ? loadSupplierStatementItemsTx(tx, organizationId, supplierId, ledger.rows) : Promise.resolve(undefined),
      ]);
      const unitById = new Map(unitRows.map((u) => [u.id, u.name]));
      const openByUnitMap = new Map<string, bigint>();

      for (const s of sliceRows) {
        if (s.remainingAmountMinor > 0n) {
          openByUnitMap.set(s.businessUnitId, (openByUnitMap.get(s.businessUnitId) ?? 0n) + s.remainingAmountMinor);
        }
      }

      const openByCcy = new Map<string, { txn: bigint; base: bigint }>();

      for (const b of activeBills) {
        if (b.balanceDueMinor <= 0n && b.balanceDueTxnMinor <= 0n) {
          continue;
        }

        const ccy = b.currencyCode.toUpperCase();
        const prev = openByCcy.get(ccy) ?? { txn: 0n, base: 0n };
        const txnAmt = b.balanceDueTxnMinor > 0n ? b.balanceDueTxnMinor : b.balanceDueMinor;

        openByCcy.set(ccy, { txn: prev.txn + txnAmt, base: prev.base + b.balanceDueMinor });
      }

      return {
        org,
        fromDate: dateRange?.fromDate ?? null,
        toDate: dateRange?.toDate ?? null,
        detailed: Boolean(dateRange?.detailed),
        supplier: { id: sup.id, accountNumber: sup.accountNumber, name: sup.businessName, phone: sup.phone ?? '', termDays: sup.termDays, currencyCode: sup.currencyCode },
        ...ledger,
        rows: ledger.rows.map((r) => ({
          ...r,
          paymentDetail: paymentDetails.get(r.journalId),
          items: itemsByJournal ? itemsByJournal.get(r.journalId) ?? [] : undefined,
        })),
        openByUnit: [...openByUnitMap.entries()].map(([unitId, amt]) => ({ unitId, unitName: unitById.get(unitId) ?? 'General', remaining: minorToNumber(amt) })),
        openByCurrency: [...openByCcy.entries()].map(([currencyCode, sums]) => {
          const digits = CURRENCY_BY_CODE.get(currencyCode)?.minorDigits ?? 2;

          return { currencyCode, remainingTxn: minorToNumber(sums.txn, digits), remainingBase: minorToNumber(sums.base) };
        }),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
