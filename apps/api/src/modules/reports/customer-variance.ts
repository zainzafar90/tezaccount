import type { TezAccountTx } from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { comparisonColumns, comparisonDates, comparativePeriods } from './finance-profit.js';
import { varianceMovements, varianceParties } from './customer-variance.query.js';
import { varianceRecoveryReport } from './customer-variance-recovery.js';
import { accountColumn, changePercent, customerColumn } from './customer-variance-columns.js';
import { groupRows, reportTable, sumMinor } from './report-table.js';
import type { ReportExecutionResult, ReportRunRequest } from './report-types.js';

type Movement = Awaited<ReturnType<typeof varianceMovements>>[number];
type Customer = Awaited<ReturnType<typeof varianceParties>>[number];
type Periods = ReturnType<typeof comparativePeriods>;

function balance(movements: Movement[], from: string, to: string) {
  let opening = 0n;
  let closing = 0n;
  let sales = 0n;
  let collections = 0n;

  for (const item of movements) {
    if (item.date > to) {
      continue;
    }

    closing += item.delta;

    if (item.date < from) {
      opening += item.delta;
    } else if (item.source === 'SI' || item.source === 'SC') {
      sales += item.delta;
    } else if (item.source === 'SR' || item.source === 'RSR') {
      collections -= item.delta;
    }
  }

  const change = closing - opening;

  return { opening, closing, sales, collections, change, other: change - sales + collections };
}

interface Comparison {
  party: Customer;
  current: ReturnType<typeof balance>;
  previous: ReturnType<typeof balance>;
  movements: Movement[];
}

const measures = [
  { key: 'sales', label: 'Net Sales' },
  { key: 'collections', label: 'Net Collections' },
  { key: 'closing', label: 'Closing Outstanding' },
] as const;

function comparisonReport(req: ReportRunRequest, groups: Comparison[], periods: Periods, digits: number) {
  const dates = comparisonDates(periods);
  const rows = groups.flatMap(({ party: { id: customerId, account, party }, current, previous }) =>
    measures.map(({ key, label }) => ({
      customerId, account, party, measure: label, previous: minorToNumber(previous[key], digits), current: minorToNumber(current[key], digits),
      variance: minorToNumber(current[key] - previous[key], digits),
      variancePct: changePercent(current[key] - previous[key], previous[key]), ...dates,
    })));
  const totals = {
    ...periods,
    salesChange: sumMinor(groups, g => g.current.sales - g.previous.sales, digits),
    collectionsChange: sumMinor(groups, g => g.current.collections - g.previous.collections, digits),
    outstandingChange: sumMinor(groups, g => g.current.closing - g.previous.closing, digits),
  };

  return reportTable(req, [
    customerColumn, { key: 'measure', label: 'Measure' },
    { key: 'previous', label: 'Comparison Amount', type: 'number' }, { key: 'current', label: 'Current Amount', type: 'number' },
    { key: 'variance', label: 'Variance', type: 'number' }, { key: 'variancePct', label: 'Variance %', type: 'number' }, accountColumn, ...comparisonColumns,
  ], rows, totals);
}

function summaryReport(req: ReportRunRequest, groups: Comparison[], periods: Periods, digits: number) {
  const rows = groups.map(({ party: { id: customerId, account, party }, current }) => ({
    customerId, account, party, opening: minorToNumber(current.opening, digits), closing: minorToNumber(current.closing, digits),
    sales: minorToNumber(current.sales, digits), collections: minorToNumber(current.collections, digits),
    other: minorToNumber(current.other, digits), variance: minorToNumber(current.change, digits),
    variancePct: changePercent(current.change, current.opening), currentDates: comparisonDates(periods).currentDates,
  }));

  return reportTable(req, [
    customerColumn, { key: 'variance', label: 'Variance', type: 'number' }, { key: 'variancePct', label: 'Variance %', type: 'number' },
    { key: 'opening', label: 'Opening Outstanding', type: 'number' }, { key: 'closing', label: 'Closing Outstanding', type: 'number' },
    { key: 'sales', label: 'Net Sales', type: 'number' }, { key: 'collections', label: 'Net Collections', type: 'number' },
    { key: 'other', label: 'Other Movements', type: 'number' }, accountColumn, { key: 'currentDates', label: 'Current Dates' },
  ], rows, {
    fromDate: periods.fromDate, toDate: periods.toDate, openingOutstanding: sumMinor(groups, g => g.current.opening, digits),
    closingOutstanding: sumMinor(groups, g => g.current.closing, digits), outstandingChange: sumMinor(groups, g => g.current.change, digits),
  });
}

function movementDetail(
  req: ReportRunRequest, groups: Comparison[], periods: Periods, compare: boolean, digits: number, totals: ReportExecutionResult['totals']
) {
  const dates = comparisonDates(periods);
  const rows = groups.flatMap(({ party: { account, party }, movements }) => movements.flatMap(item => {
    const selected = [];

    if (item.date >= periods.fromDate && item.date <= periods.toDate) {
      selected.push(dates.currentDates);
    }

    if (compare && item.date >= periods.compareFromDate && item.date <= periods.compareToDate && dates.currentDates !== dates.comparisonDates) {
      selected.push(dates.comparisonDates);
    }

    return selected.map(period => ({
      account, party, period, date: item.date, type: item.type, number: item.number, source: item.source,
      delta: minorToNumber(item.delta, digits),
    }));
  }));

  return reportTable(req, [
    customerColumn, { key: 'delta', label: 'Outstanding Movement', type: 'number' }, { key: 'date', label: 'Date' },
    { key: 'type', label: 'Voucher Type' }, { key: 'number', label: 'Voucher #' }, { key: 'source', label: 'Original Type' },
    accountColumn, { key: 'period', label: 'Period' },
  ], rows, totals);
}

export async function customerVariance(tx: TezAccountTx, req: ReportRunRequest, variant: string) {
  const periods = comparativePeriods(req);
  const { baseDigits } = await resolveOrgBaseCurrencyTx(tx, req.organizationId);
  const customers = await varianceParties(tx, req);

  if (variant === 'customers_variance_recovery') {
    return varianceRecoveryReport(tx, req, customers, periods, baseDigits);
  }

  const compare = variant === 'customers_variance_period';
  const until = compare && periods.compareToDate > periods.toDate ? periods.compareToDate : periods.toDate;
  const movements = await varianceMovements(tx, req, customers.map(c => c.id), until);
  const byParty = new Map(groupRows(movements, m => m.customer ?? '').map(group => [group[0].customer, group]));
  const groups: Comparison[] = [];

  for (const party of customers) {
    const lines = byParty.get(party.id);

    if (!lines) {
      continue;
    }

    const current = balance(lines, periods.fromDate, periods.toDate);
    const previous = balance(lines, periods.compareFromDate, periods.compareToDate);
    const changed = compare ? measures.some(({ key }) => current[key] !== previous[key]) : current.change !== 0n;

    if ((req.excludeZero && !changed) || (req.zeroOutstanding && current.closing === 0n)) {
      continue;
    }

    groups.push({ party, current, previous, movements: lines });
  }

  const report = compare ? comparisonReport(req, groups, periods, baseDigits) : summaryReport(req, groups, periods, baseDigits);

  return req.varianceDetail ? movementDetail(req, groups, periods, compare, baseDigits, report.totals) : report;
}
