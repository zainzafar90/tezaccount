import { and, eq, inArray, isNull, lte, or, gt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  accounts, customers as c, journalEntries as j, journalLines as l, receiptUnitAllocations as a,
  salesInvoices as i, salesReceipts as r, type TezAccountTx,
} from '@tezaccount/db';
import { controlCodesFor } from '../ledger/party-balances.query.js';
import { todayIsoDate } from '../../infra/tenant-context.js';
import { loadHistoricalOpenDocsTx } from './historical-aging.helper.js';
import { masterFieldFilter } from './master-field-filter.js';
import { matchesPartySelection, matchesSelection } from './report-selection.js';
import type { ReportRunRequest } from './report-types.js';

export async function varianceParties(tx: TezAccountTx, req: ReportRunRequest) {
  return tx.select({ id: c.id, account: c.accountNumber, party: c.businessName })
    .from(c).where(and(
      eq(c.organizationId, req.organizationId), masterFieldFilter(c.customFields, req),
      matchesPartySelection(c.id, req, req.customerIds),
      matchesSelection(c.salespersonId, req.salespersonId, req.salespersonIds)
    )).orderBy(c.accountNumber);
}

function controlScope(req: ReportRunRequest, ids: string[], to: string) {
  const org = req.organizationId;

  return and(
    eq(l.organizationId, org), eq(l.partyType, 'customer'), inArray(accounts.code, controlCodesFor('customer')),
    sql`${l.partyId} = any(${sql.param(ids)}::uuid[])`, inArray(j.status, ['posted', 'reversed']), lte(j.entryDate, to),
    req.branchId ? eq(j.branchId, req.branchId) : undefined
  );
}

export async function closingControl(tx: TezAccountTx, req: ReportRunRequest, ids: string[], to: string) {
  const org = req.organizationId;
  const rows = await tx.select({
    customer: l.partyId, outstanding: sql`sum(${l.debitBaseMinor} - ${l.creditBaseMinor})`.mapWith(BigInt),
  }).from(l)
    .innerJoin(j, and(eq(j.organizationId, org), eq(j.id, l.journalEntryId)))
    .innerJoin(accounts, and(eq(accounts.organizationId, org), eq(accounts.id, l.accountId)))
    .where(controlScope(req, ids, to)).groupBy(l.partyId);

  return new Map(rows.map(row => [row.customer, row.outstanding]));
}

export async function varianceMovements(tx: TezAccountTx, req: ReportRunRequest, ids: string[], to: string) {
  const org = req.organizationId;
  const original = alias(j, 'original_variance_posting');
  const source = sql<string>`coalesce(${original.voucherType}, ${j.voucherType})`;
  const detail = req.varianceDetail === true;

  return tx.select({
    customer: l.partyId, date: j.entryDate, source,
    number: detail ? j.voucherNo : sql<string>`''`, type: detail ? j.voucherType : sql<string>`''`,
    delta: sql`sum(${l.debitBaseMinor} - ${l.creditBaseMinor})`.mapWith(BigInt),
  }).from(l)
    .innerJoin(j, and(eq(j.organizationId, org), eq(j.id, l.journalEntryId)))
    .innerJoin(accounts, and(eq(accounts.organizationId, org), eq(accounts.id, l.accountId)))
    .leftJoin(original, and(eq(original.organizationId, org), eq(original.id, j.reversalOfEntryId)))
    .where(controlScope(req, ids, to)).groupBy(l.partyId, j.entryDate, source, ...(detail ? [j.id] : []))
    .orderBy(j.entryDate, ...(detail ? [j.voucherNo, j.id] : []));
}

export async function varianceRecovery(tx: TezAccountTx, req: ReportRunRequest, ids: string[], from: string, to: string) {
  const org = req.organizationId;
  const today = todayIsoDate();
  const posting = alias(j, 'invoice_recognition');
  const docs = await tx.select({
    id: i.id, customer: i.customerId, date: i.dueDate, number: i.invoiceNumber,
  }).from(i)
    .leftJoin(j, and(eq(j.organizationId, org), eq(j.id, i.voidedByJournalId)))
    .leftJoin(posting, and(eq(posting.organizationId, org), eq(posting.id, i.journalEntryId)))
    .where(and(
      eq(i.organizationId, org), eq(i.docType, 'SI'), sql`${i.customerId} = any(${sql.param(ids)}::uuid[])`,
      sql`${i.dueDate} between ${from} and ${to}`, lte(i.invoiceDate, to),
      or(isNull(posting.id), lte(posting.entryDate, to)),
      or(inArray(i.status, ['approved', 'partially_paid', 'paid']), and(eq(i.status, 'voided'), gt(j.entryDate, to))),
      req.branchId ? sql`coalesce(${posting.branchId}, ${i.branchId}) = ${req.branchId}::uuid` : undefined
    )).orderBy(i.dueDate, i.invoiceNumber, i.id);

  if (!docs.length) {
    return [];
  }

  const open = await loadHistoricalOpenDocsTx(tx, org, 'customer', to);
  const due = new Map(open.map(row => [row.invoiceId, row.balanceMinor]));
  const effective = sql<string>`greatest(${r.receiptDate}, nullif(split_part(${a.allocationMode}, '@', 2), ''))`;
  const until = req.laterPayments && today > to ? today : to;
  const applied = await tx.select({
    invoice: a.documentId, number: r.voucherNo, receiptDate: r.receiptDate, date: effective, voidDate: j.entryDate,
    amount: sql`sum(${a.allocatedAmountMinor})`.mapWith(BigInt),
  }).from(a)
    .innerJoin(r, and(eq(r.organizationId, org), eq(r.id, a.settlementId)))
    .innerJoin(i, and(eq(i.organizationId, org), eq(i.id, a.documentId), eq(i.customerId, r.customerId)))
    .leftJoin(j, and(eq(j.organizationId, org), eq(j.id, r.voidedByJournalId)))
    .where(and(
      eq(a.organizationId, org), eq(a.settlementType, 'SR'), lte(r.receiptDate, until),
      sql`${a.documentId} = any(${sql.param(docs.map(doc => doc.id))}::uuid[])`,
      or(eq(r.status, 'posted'), and(eq(r.status, 'voided'), gt(j.entryDate, to)))
    )).groupBy(a.documentId, r.id, effective, j.entryDate).orderBy(effective, r.voucherNo);
  const byInvoice = new Map<string, typeof applied>();

  for (const payment of applied) {
    if (payment.date > until || (payment.date > to && payment.voidDate && payment.voidDate <= until)) {
      continue;
    }

    const list = byInvoice.get(payment.invoice) ?? [];

    list.push(payment);
    byInvoice.set(payment.invoice, list);
  }

  return docs.map(doc => ({ ...doc, outstanding: due.get(doc.id) ?? 0n, receipts: byInvoice.get(doc.id) ?? [] }));
}
