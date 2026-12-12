import type { TezAccountTx } from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { todayIsoDate } from '../../infra/tenant-context.js';
import { accountColumn, changePercent, customerColumn } from './customer-variance-columns.js';
import { closingControl, varianceRecovery, type varianceParties } from './customer-variance.query.js';
import { groupRows, reportTable, sumMinor } from './report-table.js';
import type { ReportExecutionResult, ReportRunRequest } from './report-types.js';

type Parties = Awaited<ReturnType<typeof varianceParties>>;
type Invoice = Awaited<ReturnType<typeof varianceRecovery>>[number];
interface RecoveryPeriod {
  fromDate: string;
  toDate: string;
}

function invoiceValues(doc: Invoice, to: string) {
  let applied = 0n;
  let later = 0n;

  for (const row of doc.receipts) {
    if (row.date <= to) {
      applied += row.amount;
    } else {
      later += row.amount;
    }
  }

  return { ...doc, due: doc.outstanding + applied, applied, later };
}

type InvoiceValues = ReturnType<typeof invoiceValues>;

function customerValues(party: Parties[number], invoices: InvoiceValues[]) {
  let due = 0n;
  let applied = 0n;
  let later = 0n;

  for (const doc of invoices) {
    due += doc.due;
    applied += doc.applied;
    later += doc.later;
  }

  return { ...party, invoices, due, applied, later, gap: due - applied };
}

function recoveryDetail(
  groups: ReturnType<typeof customerValues>[], to: string, laterPayments: boolean, digits: number
) {
  const rows: ReportExecutionResult['rows'] = [];

  for (const { account, party, invoices } of groups) {
    for (const doc of invoices) {
      const id = { account, party, invoice: doc.number, dueDate: doc.date };

      rows.push({ ...id, due: minorToNumber(doc.due, digits), gap: minorToNumber(doc.outstanding, digits) });

      for (const row of doc.receipts) {
        const measure = row.date <= to ? 'applied' : 'later';

        rows.push({
          ...id, receipt: row.number, receiptDate: row.receiptDate, appliedDate: row.date, [measure]: minorToNumber(row.amount, digits),
        });
      }
    }
  }

  const columns = [
    customerColumn, { key: 'invoice', label: 'Invoice #' }, { key: 'dueDate', label: 'Due Date' },
    { key: 'receipt', label: 'Receipt #' }, { key: 'receiptDate', label: 'Receipt Date' }, { key: 'appliedDate', label: 'Applied Date' },
    { key: 'due', label: 'Collectible', type: 'number' as const }, { key: 'applied', label: 'Applied Receipts', type: 'number' as const }, { key: 'gap', label: 'Recovery Gap', type: 'number' as const },
  ];

  if (laterPayments) {
    columns.push({ key: 'later', label: 'Later Applications', type: 'number' as const });
  }

  columns.push(accountColumn);

  return { columns, rows };
}

function subsequentTotals(laterApplications: number) {
  const totals = { laterApplications, laterThrough: todayIsoDate() };

  return totals;
}

export async function varianceRecoveryReport(
  tx: TezAccountTx, req: ReportRunRequest, parties: Parties, { fromDate, toDate }: RecoveryPeriod, digits: number
) {
  const docs = await varianceRecovery(tx, req, parties.map(c => c.id), fromDate, toDate);
  const byParty = new Map(groupRows(docs, doc => doc.customer).map(group => [group[0].customer, group]));
  const controls = await closingControl(tx, req, [...byParty.keys()], toDate);
  const groups = parties.flatMap(party => {
    const invoices = byParty.get(party.id);

    if (!invoices) {
      return [];
    }

    const result = customerValues(party, invoices.map(doc => invoiceValues(doc, toDate)));
    const closing = controls.get(party.id) ?? 0n;

    if ((req.excludeZero && result.gap === 0n) || (req.zeroOutstanding && closing === 0n)) {
      return [];
    }

    return [{ ...result, closing }];
  });
  const additional = req.laterPayments ? subsequentTotals(sumMinor(groups, g => g.later, digits)) : undefined;
  const totals = {
    ...additional,
    fromDate, toDate, collectible: sumMinor(groups, g => g.due, digits), appliedReceipts: sumMinor(groups, g => g.applied, digits),
    recoveryGap: sumMinor(groups, g => g.gap, digits),
  };

  if (req.varianceDetail) {
    const detail = recoveryDetail(groups, toDate, Boolean(req.laterPayments), digits);

    return reportTable(req, detail.columns, detail.rows, totals);
  }

  const columns = [
    customerColumn, { key: 'gap', label: 'Recovery Gap', type: 'number' as const }, { key: 'variancePct', label: 'Gap %', type: 'number' as const },
    { key: 'due', label: 'Collectible', type: 'number' as const }, { key: 'applied', label: 'Applied Receipts', type: 'number' as const },
  ];

  if (req.laterPayments) {
    columns.push({ key: 'later', label: 'Later Applications', type: 'number' as const });
  }

  columns.push(
    { key: 'closing', label: 'Closing Outstanding', type: 'number' as const }, accountColumn, { key: 'period', label: 'Due Dates' }
  );

  return reportTable(req, columns, groups.map(g => ({
    customerId: g.id, account: g.account, party: g.party, closing: minorToNumber(g.closing, digits), period: fromDate + ' – ' + toDate,
    due: minorToNumber(g.due, digits), applied: minorToNumber(g.applied, digits),
    gap: minorToNumber(g.gap, digits), variancePct: changePercent(g.gap, g.due),
    ...(req.laterPayments ? { later: minorToNumber(g.later, digits) } : {}),
  })), totals);
}
