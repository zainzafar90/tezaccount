import { and, asc, eq, gt, inArray, notInArray, sql } from 'drizzle-orm';
import {
  accounts, businessUnits, customers, invoiceUnitSlices, receiptUnitAllocations, salesInvoices, salesReceipts,
  withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { NotFoundError } from '../../infra/errors.js';
import { queryPartyStatementFromLedgerTx } from '../ledger/party-ledger.query.js';
import { loadOrgLetterheadTx } from '../pdf/pdf-letterhead.query.js';
import { buildSalesReceiptsWhere, resolveSearchCustomerIdsTx, salesDocumentOrder, type SalesReceiptFilterOpts } from './sales-register-filter.helper.js';
import { loadStatementItemsTx } from './sales-statement-items.helper.js';

const MAX_UNPAGINATED_RECEIPTS_LIMIT = 500;

export async function listSalesReceiptsRegister(
  db: TezAccountDb,
  organizationId: string,
  opts?: SalesReceiptFilterOpts & { limit?: number; offset?: number }
) {
  const limit = opts?.limit !== undefined ? Math.min(Math.max(opts.limit, 1), 500) : MAX_UNPAGINATED_RECEIPTS_LIMIT;
  const offset = Math.max(opts?.offset ?? 0, 0);

  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const matchedCustomerIds = await resolveSearchCustomerIdsTx(tx, organizationId, opts?.q);
      const where = buildSalesReceiptsWhere(organizationId, { ...opts, matchedCustomerIds });
      const order = salesDocumentOrder('receipts', opts?.sortBy, opts?.sortDir);
      const page = tx.select({
        receipt: salesReceipts,
        customerName: customers.businessName,
        customerPhone: customers.phone,
        customerAccountNo: customers.accountNumber,
      }).from(salesReceipts).innerJoin(customers, and(
        eq(customers.organizationId, organizationId), eq(customers.id, salesReceipts.customerId)
      )).where(where).orderBy(...order);
      const [rcpRows, [totals], acctRows, unitRows] = await Promise.all([
        page.limit(limit).offset(offset),
        tx.select({
          count: sql<number>`COUNT(*)::int`,
          cash: sql<string>`COALESCE(SUM(${salesReceipts.cashAmountMinor}) FILTER (WHERE ${salesReceipts.status} <> 'voided'), 0)::text`,
          wht: sql<string>`COALESCE(SUM(${salesReceipts.whtAmountMinor}) FILTER (WHERE ${salesReceipts.status} <> 'voided'), 0)::text`,
        }).from(salesReceipts).where(where),
        tx.select({ id: accounts.id, code: accounts.code, name: accounts.name }).from(accounts)
          .where(and(
            eq(accounts.organizationId, organizationId),
            inArray(accounts.id, tx.select({ id: salesReceipts.bankAccountId }).from(salesReceipts)
              .where(eq(salesReceipts.organizationId, organizationId)))
          )).orderBy(asc(accounts.code)),
        tx.select({ id: businessUnits.id, code: businessUnits.code, name: businessUnits.name, status: businessUnits.status })
          .from(businessUnits).where(eq(businessUnits.organizationId, organizationId)).orderBy(asc(businessUnits.priorityRank)),
      ]);
      const pageRcpIds = rcpRows.map(({ receipt }) => receipt.id);
      const allocRows = pageRcpIds.length > 0
        ? await tx.select({
            settlementId: receiptUnitAllocations.settlementId,
            invoiceNumber: salesInvoices.invoiceNumber,
            businessUnitId: receiptUnitAllocations.businessUnitId,
          }).from(receiptUnitAllocations).innerJoin(salesInvoices, and(
            eq(salesInvoices.organizationId, organizationId), eq(salesInvoices.id, receiptUnitAllocations.documentId)
          )).where(and(
            eq(receiptUnitAllocations.organizationId, organizationId),
            eq(receiptUnitAllocations.settlementType, 'SR'),
            inArray(receiptUnitAllocations.settlementId, pageRcpIds)
          ))
        : [];

      const bankById = new Map(acctRows.map((a) => [a.id, `${a.code} · ${a.name}`]));
      const unitById = new Map(unitRows.map((u) => [u.id, u.name]));
      const invsByReceipt = new Map<string, string[]>();
      const divsByReceipt = new Map<string, string[]>();

      for (const alloc of allocRows) {
        const list = invsByReceipt.get(alloc.settlementId) ?? [];
        const num = alloc.invoiceNumber;

        if (!list.includes(num)) {
          list.push(num);
        }

        invsByReceipt.set(alloc.settlementId, list);
        const unitName = unitById.get(alloc.businessUnitId) ?? 'Unit';
        const divs = divsByReceipt.get(alloc.settlementId) ?? [];

        if (!divs.includes(unitName)) {
          divs.push(unitName);
        }

        divsByReceipt.set(alloc.settlementId, divs);
      }

      return {
        bankAccounts: acctRows,
        businessUnits: unitRows,
        totalReceipts: totals?.count ?? rcpRows.length,
        totalCollected: minorToNumber(BigInt(totals?.cash ?? '0')),
        totalWht: minorToNumber(BigInt(totals?.wht ?? '0')),
        receipts: rcpRows.map(({ receipt: r, customerName, customerPhone, customerAccountNo }) => ({
          id: r.id, voucherNo: r.voucherNo, docType: r.docType, status: r.status, receiptDate: r.receiptDate,
          customerId: r.customerId, customerName,
          customerPhone: customerPhone ?? '', customerAccountNo,
          bankName: bankById.get(r.bankAccountId ?? '') ?? '—', paymentMode: r.paymentMode, allocationMode: r.allocationMode,
          cashAmount: minorToNumber(r.cashAmountMinor), whtAmount: minorToNumber(r.whtAmountMinor),
          totalSettled: minorToNumber(r.totalSettledMinor), unallocated: minorToNumber(r.unallocatedMinor),
          reference: r.reference ?? '', notes: r.notes ?? '', allocatedInvoices: invsByReceipt.get(r.id) ?? [],
          divisions: divsByReceipt.get(r.id) ?? [],
        })),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}

async function currentOpenByUnitTx(tx: TezAccountTx, organizationId: string, customerId: string) {
  const rows = await tx.select({
    unitId: businessUnits.id, unitName: businessUnits.name, remaining: sql<string>`SUM(${invoiceUnitSlices.remainingAmountMinor})::text`,
  })
    .from(salesInvoices)
    .innerJoin(invoiceUnitSlices, eq(invoiceUnitSlices.documentId, salesInvoices.id))
    .innerJoin(businessUnits, eq(businessUnits.id, invoiceUnitSlices.businessUnitId))
    .where(and(
      eq(salesInvoices.organizationId, organizationId), eq(salesInvoices.customerId, customerId), eq(salesInvoices.docType, 'SI'),
      notInArray(salesInvoices.status, ['voided', 'draft']), eq(invoiceUnitSlices.organizationId, organizationId),
      eq(invoiceUnitSlices.documentType, 'SI'), gt(invoiceUnitSlices.remainingAmountMinor, 0n), eq(businessUnits.organizationId, organizationId)
    ))
    .groupBy(businessUnits.id, businessUnits.name)
    .orderBy(asc(businessUnits.name), asc(businessUnits.id));

  return rows.map(row => ({ unitId: row.unitId, unitName: row.unitName, remaining: minorToNumber(BigInt(row.remaining)) }));
}

export async function getCustomerStatement(
  db: TezAccountDb,
  organizationId: string,
  customerId: string,
  dateRange?: { fromDate?: string; toDate?: string; detailed?: boolean; includeClaimItems?: boolean; includeReturns?: boolean }
) {
  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const org = await loadOrgLetterheadTx(tx, organizationId);
      const [cust] = await tx.select().from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.organizationId, organizationId))).limit(1);

      if (!cust) {
        throw new NotFoundError('Customer not found');
      }

      const ledger = await queryPartyStatementFromLedgerTx(tx, organizationId, 'customer', customerId, dateRange);
      const openByUnit = dateRange?.toDate ? [] : await currentOpenByUnitTx(tx, organizationId, customerId);
      const itemsByJournal = dateRange?.detailed
        ? await loadStatementItemsTx(tx, organizationId, customerId, ledger.rows, Boolean(dateRange.includeClaimItems), dateRange.includeReturns)
        : undefined;

      return {
        org, fromDate: dateRange?.fromDate ?? null, toDate: dateRange?.toDate ?? null, detailed: Boolean(dateRange?.detailed),
        customer: {
          id: cust.id, accountNumber: cust.accountNumber, name: cust.businessName,
          phone: cust.phone ?? '', creditLimit: minorToNumber(cust.creditLimitMinor),
          creditLimitMinor: cust.creditLimitMinor.toString(), termDays: cust.termDays,
        },
        broughtForward: ledger.broughtForward, totalDebit: ledger.totalDebit, totalCredit: ledger.totalCredit,
        closingBalance: ledger.closingBalance, closingBalanceMinor: ledger.closingBalanceMinor,
        rows: ledger.rows.map((r) => ({ ...r, items: itemsByJournal ? itemsByJournal.get(r.journalId) ?? [] : undefined })),
        openByUnit,
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
