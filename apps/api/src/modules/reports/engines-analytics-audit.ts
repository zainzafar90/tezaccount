import { and, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import {
  accounts, auditLogs, journalEntries as entry, journalLines as line, orgMemberPolicies as policy, projects, roles,
  supplierBills, suppliers, users, type TezAccountTx,
} from '@tezaccount/db';
import { resolveReportVariant, type AnalyticalPreset } from '@tezaccount/shared';
import { auditConditions, auditMember } from '../governance/governance-audit.query.js';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';
import { analyticalCrosstab, type AnalyticalPoint } from './analytical-crosstab.js';
import { documentConditions, documentPoints, orderPoints, settlementPoints } from './analytical-documents.query.js';
import { matchesSelection } from './report-selection.js';
import { reportPeriod, reportResult, reportTable } from './report-table.js';
import type { ReportExecutionResult, ReportRunRequest } from './report-types.js';

async function ledgerPoints(
  tx: TezAccountTx, req: ReportRunRequest, pivot: AnalyticalPreset, canViewBanks: boolean
): Promise<AnalyticalPoint[]> {
  const { source } = pivot;
  const org = req.organizationId;
  const bank = source === 'bank';
  const bills = source === 'billNominals';
  const payment = source === 'bankPayments';
  const voucher = payment || source === 'bankReceipts';
  const project = source === 'projectProfit';
  const profit = source === 'profit' || project;
  const bankEntries = tx.select({ id: line.journalEntryId }).from(line)
    .innerJoin(accounts, and(eq(accounts.organizationId, org), eq(accounts.id, line.accountId)))
    .where(and(eq(line.organizationId, org), eq(accounts.isBankOrCash, true),
      matchesSelection(line.accountId, req.bankAccountId, req.bankAccountIds)));
  const types = payment ? ['EP'] : ['ER'];
  const voucherEntries = tx.select({ id: entry.id }).from(entry)
    .where(and(eq(entry.organizationId, org), inArray(entry.voucherType, types)));
  const nominal = and(
    matchesSelection(accounts.sectionId, req.sectionId, req.sectionIds),
    matchesSelection(accounts.id, req.nominalId, req.nominalIds)
  );
  const rows = await tx.select({
    date: entry.entryDate, id: accounts.id, code: accounts.code, name: accounts.name,
    category: accounts.category, debit: line.debitBaseMinor, credit: line.creditBaseMinor,
    supplier: suppliers.businessName, supplierId: suppliers.id, projectName: projects.name, projectId: projects.id,
  }).from(line)
    .innerJoin(entry, and(eq(entry.id, line.journalEntryId), eq(entry.organizationId, org)))
    .innerJoin(accounts, and(eq(accounts.id, line.accountId), eq(accounts.organizationId, org)))
    .leftJoin(supplierBills, and(eq(supplierBills.journalEntryId, entry.id), eq(supplierBills.organizationId, org), bills ? undefined : sql`false`))
    .leftJoin(suppliers, and(eq(suppliers.id, supplierBills.supplierId), eq(suppliers.organizationId, org)))
    .leftJoin(projects, and(eq(projects.id, line.projectId), eq(projects.organizationId, org)))
    .where(and(
      nominal, eq(line.organizationId, org), reportPeriod(entry.entryDate, req),
      inArray(entry.status, bills ? ['posted'] : ['posted', 'reversed']),
      bills ? and(documentConditions(req, false), ne(accounts.code, NOMINAL_CODES.TRADE_CREDITORS)) : undefined,
      voucher ? and(inArray(entry.id, bankEntries), or(inArray(entry.voucherType, types), inArray(entry.reversalOfEntryId, voucherEntries))) : undefined,
      bank ? matchesSelection(line.accountId, req.bankAccountId, req.bankAccountIds) : undefined,
      bank || voucher || !canViewBanks ? eq(accounts.isBankOrCash, bank) : undefined,
      source === 'expenses' ? eq(accounts.category, 'expense') : undefined,
      profit ? inArray(accounts.category, ['income', 'expense']) : undefined,
      project ? eq(projects.id, line.projectId) : undefined, matchesSelection(line.projectId, req.projectId, req.projectIds)
    ));

  return rows.map(r => {
    const bySupplier = pivot.group === 'partyNominal';
    const key = bySupplier ? r.supplierId : r.projectId;
    const name = bySupplier ? r.supplier : r.projectName;
    const split = bySupplier || project;
    const net = profit ? r.credit - r.debit : r.debit - r.credit;

    return {
      date: r.date, groupKey: split ? key + r.id : r.id,
      groupLabel: (split ? name + ' · ' : '') + r.code + ' · ' + r.name,
      category: profit ? r.category : undefined,
      values: { debit: r.debit, credit: r.credit, net },
    };
  });
}

async function loadPoints(tx: TezAccountTx, req: ReportRunRequest, pivot: AnalyticalPreset, canViewBanks: boolean) {
  const { source } = pivot;

  if (source === 'salesOrders' || source === 'purchaseOrders') {
    return orderPoints(tx, req, pivot);
  }

  if (source === 'receipts' || source === 'payments') {
    return settlementPoints(tx, req, source === 'receipts');
  }

  if (source === 'trade') {
    return [...await documentPoints(tx, req, pivot, true), ...await documentPoints(tx, req, pivot, false)];
  }

  if (source === 'salesReceipts' || source === 'billsPayments') {
    const sales = source === 'salesReceipts';

    return [...await documentPoints(tx, req, pivot, sales), ...await settlementPoints(tx, req, sales)];
  }

  if (source === 'sales' || source === 'purchases') {
    return documentPoints(tx, req, pivot, source === 'sales');
  }

  return ledgerPoints(tx, req, pivot, canViewBanks);
}

export async function runAnalyticsAndAuditEngine(
  tx: TezAccountTx,
  req: ReportRunRequest,
  pivot: AnalyticalPreset | undefined,
  canViewBanks: boolean
): Promise<ReportExecutionResult> {
  if (pivot) {
    const { baseDigits } = await resolveOrgBaseCurrencyTx(tx, req.organizationId);
    const period = req.year ? {
      ...req, fromDate: req.fromDate ?? req.year + '-01-01', toDate: req.toDate ?? req.year + '-12-31',
    } : req;

    return analyticalCrosstab(period, pivot, await loadPoints(tx, period, pivot, canViewBanks), baseDigits);
  }

  if (resolveReportVariant(req.engineId, req.presetName) === 'organization_users') {
    const members = await tx.select({
      name: users.name, role: roles.name, admin: policy.isOrgAdmin, fixedSaleRate: policy.fixedSaleRate, fixedDiscount: policy.fixedDiscount,
    }).from(policy)
      .innerJoin(users, eq(users.id, policy.userId))
      .innerJoin(roles, and(eq(roles.organizationId, req.organizationId), eq(roles.id, policy.roleId)))
      .where(and(
        eq(policy.organizationId, req.organizationId),
        req.memberName ? sql`strpos(lower(${users.name}), lower(${req.memberName})) > 0` : undefined,
        req.salePriceMode ? eq(policy.fixedSaleRate, req.salePriceMode === 'fixed') : undefined
      )).orderBy(users.name, policy.id);

    return reportTable(req, [
      { key: 'name', label: 'Name' }, { key: 'role', label: 'Role' }, { key: 'admin', label: 'Organization Admin' },
      { key: 'fixedSaleRate', label: 'Fixed Sale Price' }, { key: 'fixedDiscount', label: 'Fixed Discount' },
    ], members.map(m => ({
      name: m.name, role: m.role, admin: m.admin ? 'Yes' : 'No',
      fixedSaleRate: m.fixedSaleRate ? 'Yes' : 'No', fixedDiscount: m.fixedDiscount ? 'Yes' : 'No',
    })), { count: members.length });
  }

  const logs = await tx.select({
    date: sql<string>`to_char(${auditLogs.createdAt} at time zone 'Asia/Karachi', 'YYYY-MM-DD')`,
    createdAt: auditLogs.createdAt, eventType: auditLogs.eventType, entityType: auditLogs.entityType,
    actorId: auditLogs.actorId, name: users.name, entityId: auditLogs.entityId,
  }).from(auditLogs).leftJoin(policy, auditMember).leftJoin(users, eq(users.id, policy.userId))
    .where(auditConditions(req)).orderBy(desc(auditLogs.createdAt), auditLogs.id);
  const rows = logs.map((l) => ({
    date: l.date, name: l.name ?? l.actorId ?? 'System', timestamp: l.createdAt.toISOString(), eventType: l.eventType,
    entityType: l.entityType, actor: l.actorId ?? 'system', entityId: l.entityId ?? '-',
  }));

  return reportResult(req, { title: 'Audit Trail & User Access Logs', presetName: req.presetName ?? 'Log List Report' }, [
    { key: 'date', label: 'Date', type: 'string' }, { key: 'name', label: 'Name', type: 'string' },
    { key: 'eventType', label: 'Event', type: 'string' }, { key: 'entityType', label: 'Entity', type: 'string' },
    { key: 'timestamp', label: 'Timestamp', type: 'string' }, { key: 'actor', label: 'Actor', type: 'string' },
    { key: 'entityId', label: 'Entity ID', type: 'string' },
  ], rows, { events: rows.length });
}
