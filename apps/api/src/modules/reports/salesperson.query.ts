import { and, asc, eq, gt, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm';
import { minorToNumber } from '@tezaccount/shared';
import { invoiceSellerId, postedSaleStatuses } from '../workforce/sales-credit-attribution.js';
import {
  claims, commissionPayouts as p, customers, employees, journalEntries as j, salesInvoices as invoice, type TezAccountTx,
} from '@tezaccount/db';
import { todayIsoDate } from '../../infra/tenant-context.js';
import { netCommissionSales, periodCommission } from '../workforce/commission-basis.query.js';
import { masterFieldFilter } from './master-field-filter.js';
import { matchesPartySelection, matchesSelection, selectedValues } from './report-selection.js';
import { groupRows, reportPeriod, reportTable } from './report-table.js';
import type { ReportRunRequest } from './report-types.js';

export async function salespersonDocuments(tx: TezAccountTx, req: Pick<ReportRunRequest,
  'organizationId' | 'salespersonId' | 'salespersonIds' | 'partyId' | 'partyIds' | 'docType' | 'masterFields' | 'fromDate' | 'toDate'>) {
  const org = req.organizationId;

  const sales = await tx.select({
    id: invoice.id, number: invoice.invoiceNumber, date: invoice.invoiceDate, type: invoice.docType,
    code: employees.code, employeeId: employees.id, salesperson: employees.name, rate: employees.commissionRateBps,
    customerId: customers.id, customer: customers.businessName, amount: invoice.totalMinor,
    commission: invoice.commissionMinor,
  }).from(invoice)
    .innerJoin(employees, and(eq(employees.organizationId, org), eq(employees.id, invoiceSellerId)))
    .innerJoin(customers, and(eq(customers.organizationId, org), eq(customers.id, invoice.customerId)))
    .where(and(
      eq(invoice.organizationId, org), eq(invoice.origin, 'transaction'),
      inArray(invoice.status, postedSaleStatuses),
      matchesSelection(employees.id, req.salespersonId, req.salespersonIds),
      matchesPartySelection(invoice.customerId, req), masterFieldFilter(customers.customFields, req),
      req.docType ? eq(invoice.docType, req.docType) : undefined, reportPeriod(invoice.invoiceDate, req)
    )).orderBy(employees.code, asc(invoice.invoiceDate), invoice.invoiceNumber, invoice.id);

  if (req.docType) {
    return sales;
  }

  const allowances = await tx.select({
    id: claims.id, number: claims.claimNumber, date: claims.claimDate, type: sql<string>`'CLM'`,
    code: employees.code, employeeId: employees.id, salesperson: employees.name, rate: employees.commissionRateBps,
    customerId: customers.id, customer: customers.businessName, amount: claims.approvedAmountMinor,
    commission: sql`0`.mapWith(BigInt),
  }).from(claims)
    .innerJoin(invoice, and(eq(invoice.organizationId, org), eq(invoice.id, claims.sourceInvoiceId)))
    .innerJoin(employees, and(eq(employees.organizationId, org), eq(employees.id, invoice.salespersonId)))
    .innerJoin(customers, and(eq(customers.organizationId, org), eq(customers.id, invoice.customerId)))
    .where(and(
      eq(claims.organizationId, org), ne(claims.claimStatus, 'rejected'), ne(claims.resolution, 'direct_swap'),
      gt(claims.approvedAmountMinor, 0n), isNotNull(claims.journalEntryId), reportPeriod(claims.claimDate, req),
      matchesSelection(employees.id, req.salespersonId, req.salespersonIds),
      matchesPartySelection(invoice.customerId, req), masterFieldFilter(customers.customFields, req)
    ));

  return [...sales, ...allowances].sort((a, b) => a.code.localeCompare(b.code) || a.date.localeCompare(b.date)
    || a.number.localeCompare(b.number) || a.id.localeCompare(b.id));
}

export type SellerDocument = Awaited<ReturnType<typeof salespersonDocuments>>[number];

export function signedTotal(row: SellerDocument) {
  return row.type === 'SI' ? row.amount : -row.amount;
}

export async function commissionChanges(tx: TezAccountTx, req: ReportRunRequest) {
  const org = req.organizationId;
  const asOf = req.toDate ?? todayIsoDate();
  const posted = await tx.select({
    employee: p.employeeId, salesperson: employees.name, number: p.voucherNo, start: p.periodStart, end: p.periodEnd,
    posted: p.commissionMinor, rate: p.commissionRateBps, basis: p.taxBasis, date: j.entryDate,
  }).from(p)
    .innerJoin(employees, and(eq(employees.organizationId, org), eq(employees.id, p.employeeId)))
    .innerJoin(j, and(eq(j.organizationId, org), eq(j.id, p.accrualJournalEntryId)))
    .where(and(eq(p.organizationId, org), lte(j.entryDate, asOf),
      matchesSelection(p.employeeId, req.salespersonId, req.salespersonIds)))
    .orderBy(employees.code, p.periodStart, p.id);
  const sellerIds = selectedValues(req.salespersonId, req.salespersonIds);
  const sales = posted.length ? await netCommissionSales(tx, org, {
    employeeId: sellerIds?.length === 1 ? sellerIds[0] : undefined, accrualDate: asOf,
    periodStart: posted.reduce((start, row) => row.start < start ? row.start : start, asOf),
  }) : [];
  const byEmployee = new Map(groupRows(sales, row => row.employee ?? '').map(group => [group[0].employee, group]));
  const rows = posted.flatMap(payout => {
    const matched = (byEmployee.get(payout.employee) ?? []).filter(sale => sale.date >= payout.start && sale.date <= payout.end);
    const { commissionMinor } = periodCommission(matched, payout.rate, payout.basis === 'inc_tax' ? 'inc_tax' : 'ex_tax');

    if (payout.posted === commissionMinor && payout.end <= payout.date) {
      return [];
    }

    return [{
      salesperson: payout.salesperson, number: payout.number, date: payout.date, start: payout.start, end: payout.end,
      posted: minorToNumber(payout.posted), revised: minorToNumber(commissionMinor),
      variance: minorToNumber(commissionMinor - payout.posted),
    }];
  });

  return reportTable(req, [
    { key: 'salesperson', label: 'Salesperson' }, { key: 'number', label: 'Voucher #' }, { key: 'date', label: 'Accrued On' },
    { key: 'start', label: 'Period Start' }, { key: 'end', label: 'Period End' },
    { key: 'posted', label: 'Accrued', type: 'number' }, { key: 'revised', label: 'Recalculated', type: 'number' },
    { key: 'variance', label: 'Variance', type: 'number' },
  ], rows, { count: rows.length });
}
