import { and, eq, inArray, sql } from 'drizzle-orm';
import { receiptUnitAllocations as a, salesReceipts, supplierPayments, type TezAccountTx } from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { matchesSelection } from './report-selection.js';
import { groupDetailRows, groupRows, reportTable, sumMinor } from './report-table.js';
import type { ReportRunRequest } from './report-types.js';

interface Document {
  partyId: string;
  party: string;
  number: string;
  docType: string;
  date: string;
  dueDate: string | null;
  totalMinor: bigint;
  balanceDueMinor: bigint;
}

type LinkedDocument = Document & { id: string; reference: string | null };
type SummaryDocument = Document & { account: string; subtotalMinor: bigint; taxMinor: bigint };

function sign(doc: Pick<Document, 'docType'>) {
  return doc.docType === 'SC' || doc.docType === 'VC' ? -1n : 1n;
}

async function allocations(tx: TezAccountTx, req: ReportRunRequest, docs: LinkedDocument[]) {
  const customer = req.engineId === 'sales_register';
  const payment = customer ? salesReceipts : supplierPayments;
  const date = customer ? salesReceipts.receiptDate : supplierPayments.paymentDate;
  const links = new Map<string, { date: string; voucher: string; amount: bigint }[]>();

  for (let i = 0; i < docs.length; i += 10000) {
    const chunk = docs.slice(i, i + 10000).map(d => d.id);
    const data = await tx.select({
      id: a.documentId, date, voucher: payment.voucherNo, amount: sql`sum(${a.allocatedAmountMinor})`.mapWith(BigInt),
    }).from(a).innerJoin(payment, and(eq(payment.id, a.settlementId), eq(payment.organizationId, req.organizationId)))
      .where(and(
        eq(a.organizationId, req.organizationId), inArray(a.documentId, chunk), eq(a.settlementType, customer ? 'SR' : 'VP'),
        eq(payment.status, 'posted'), matchesSelection(a.businessUnitId, req.businessUnitId, req.businessUnitIds)
      )).groupBy(a.documentId, payment.id).orderBy(date, payment.voucherNo, payment.id);

    for (const item of data) {
      const existing = links.get(item.id) ?? [];

      existing.push(item);
      links.set(item.id, existing);
    }
  }

  return links;
}

export async function documentLinksReport(tx: TezAccountTx, req: ReportRunRequest, variant: string, docs: LinkedDocument[], digits?: number) {
  const baseDigits = digits ?? (await resolveOrgBaseCurrencyTx(tx, req.organizationId)).baseDigits;
  const opening = variant.endsWith('_opening');
  const byParty = variant.endsWith('_customer') || variant.endsWith('_supplier');

  if (byParty) {
    docs.sort((a, b) => a.party.localeCompare(b.party) || a.partyId.localeCompare(b.partyId));
  }

  const signed = docs.map(doc => ({ ...doc, total: doc.totalMinor * sign(doc), balance: doc.balanceDueMinor * sign(doc) }));
  const totals = { count: signed.length, total: sumMinor(signed, doc => doc.total, baseDigits) };
  const date = { key: 'date', label: 'Date' };
  const party = { key: 'party', label: 'Party' };
  const docCols = [
    ...byParty ? [party, date] : [date, party], { key: 'docType', label: 'Type' }, { key: 'number', label: 'Document #' },
    { key: 'dueDate', label: 'Due Date' }, { key: 'total', label: 'Total', type: 'number' },
    { key: 'balance', label: 'Open Balance', type: 'number' },
  ] as const;
  const details = (d: typeof signed[number], first = true) => ({
    date: d.date, party: d.party, docType: d.docType, number: d.number, dueDate: d.dueDate,
    total: first ? minorToNumber(d.total, baseDigits) : null, balance: first ? minorToNumber(d.balance, baseDigits) : null,
  });

  if (opening) {
    return reportTable(req, [...docCols, { key: 'reference', label: 'Reference' }],
      signed.map(d => ({ ...details(d), reference: d.reference })), totals);
  }

  const links = await allocations(tx, req, docs);
  const rows = signed.flatMap(d => (links.get(d.id) ?? [null]).map((link, i) => ({
    ...details(d, i === 0), voucher: link?.voucher ?? null, settlementDate: link?.date ?? null,
    allocated: link ? minorToNumber(link.amount, baseDigits) : null,
  })));

  return reportTable(req, [
    ...docCols, { key: 'voucher', label: 'Voucher #' }, { key: 'settlementDate', label: 'Settlement Date' },
    { key: 'allocated', label: 'Allocated', type: 'number' },
  ], rows, totals);
}

export function documentSummary(req: ReportRunRequest, docs: SummaryDocument[], bySupplier: boolean, baseDigits: number) {
  const rows = groupRows(docs, d => bySupplier ? d.partyId : d.date).map(group => ({
    dimension: bySupplier ? group[0].party : group[0].date,
    documents: group.length,
    subtotal: sumMinor(group, d => d.subtotalMinor * sign(d), baseDigits),
    tax: sumMinor(group, d => d.taxMinor * sign(d), baseDigits),
    total: sumMinor(group, d => d.totalMinor * sign(d), baseDigits),
    balance: sumMinor(group, d => d.balanceDueMinor * sign(d), baseDigits),
  }));

  return reportTable(req, [
    bySupplier ? { key: 'dimension', label: 'Supplier' } : { key: 'dimension', label: 'Date' },
    { key: 'documents', label: 'Documents', type: 'number' }, { key: 'subtotal', label: 'Subtotal', type: 'number' },
    { key: 'tax', label: 'Tax', type: 'number' }, { key: 'total', label: 'Total', type: 'number' },
    { key: 'balance', label: 'Open Balance', type: 'number' },
  ], rows, { count: docs.length, total: sumMinor(docs, d => d.totalMinor * sign(d), baseDigits) });
}

export function outstandingDocuments(req: ReportRunRequest, docs: SummaryDocument[], partial: boolean, baseDigits: number) {
  const active = docs.filter(d => d.balanceDueMinor > 0n && (d.balanceDueMinor < d.totalMinor) === partial);
  const rows = active.map(d => ({
    date: d.date, number: d.number, docType: d.docType, party: d.party, dueDate: d.dueDate,
    total: minorToNumber(d.totalMinor * sign(d), baseDigits), balance: minorToNumber(d.balanceDueMinor * sign(d), baseDigits),
  }));

  return groupDetailRows(req, reportTable(req, [
    { key: 'date', label: 'Date' }, { key: 'number', label: 'Document #' }, { key: 'docType', label: 'Type' },
    { key: 'party', label: 'Party' }, { key: 'dueDate', label: 'Due Date' },
    { key: 'total', label: 'Total', type: 'number' }, { key: 'balance', label: 'Open Balance', type: 'number' },
  ], rows, { count: rows.length, grandTotal: sumMinor(active, d => d.balanceDueMinor * sign(d), baseDigits) }),
  active, d => ({ key: d.partyId, label: d.account, amount: d.balanceDueMinor * sign(d), scale: baseDigits }), 'balance');
}
