import { and, gte, lte, type Column } from 'drizzle-orm';
import { minorToNumber, REPORT_ENGINES, resolveReportVariant } from '@tezaccount/shared';
import type { ReportExecutionResult, ReportRunRequest } from './report-types.js';

type Columns = ReportExecutionResult['columns'];
type Rows = ReportExecutionResult['rows'];
type Totals = ReportExecutionResult['totals'];
type ReportMeta = Pick<ReportExecutionResult, 'title'>
  & Partial<Pick<ReportExecutionResult, 'presetName' | 'emptyReason' | 'nextStepHint' | 'hintCode' | 'titleParams'>>;
type GroupValue = { key: string; label: string; amount: bigint; scale?: number };

const groupHeaders = {
  total: 'Group Total', balance: 'Group Balance', quantity: 'Group Qty', unallocated: 'Group Unallocated',
};

export function reportPeriod(date: Column, req: Pick<ReportRunRequest, 'fromDate' | 'toDate'>) {
  return and(req.fromDate ? gte(date, req.fromDate) : undefined, req.toDate ? lte(date, req.toDate) : undefined);
}

export function reportResult(req: ReportRunRequest, meta: ReportMeta, columns: Columns, rows: Rows, totals: Totals): ReportExecutionResult {
  return {
    engineId: req.engineId, presetName: req.presetName ?? meta.title, basis: req.basis, generatedAt: new Date().toISOString(),
    emptyReason: rows.length ? 'ok' : 'empty_period', ...meta, columns, rows, totals,
  };
}

export function reportTable(req: ReportRunRequest, columns: Columns, rows: Rows, totals: Totals): ReportExecutionResult {
  const variant = resolveReportVariant(req.engineId, req.presetName);
  const engine = REPORT_ENGINES.find(e => e.id === req.engineId);
  const title = engine?.presets.find(p => p.variant === variant)?.label ?? variant;

  return reportResult(req, { title, presetName: title }, columns, rows, totals);
}

export function groupRows<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, [T, ...T[]]>();

  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);

    if (group) {
      group.push(row);
    } else {
      groups.set(id, [row]);
    }
  }

  return [...groups.values()];
}

export function sumMinor<T>(rows: T[], select: (row: T) => bigint, scale = 2) {
  return minorToNumber(rows.reduce((sum, row) => sum + select(row), 0n), scale);
}

export function groupDetailRows<T>(
  req: ReportRunRequest, report: ReportExecutionResult, records: readonly T[],
  value: (row: T) => GroupValue, measure: keyof typeof groupHeaders = 'total'
): ReportExecutionResult {
  if (!req.groupBy) {
    return report;
  }

  if (records.length !== report.rows.length) {
    throw new Error('Report rows do not match source records');
  }

  const entries = records.map((record, index) => ({ ...value(record), row: report.rows[index] }));
  const groups = groupRows(entries, e => e.key).sort(([a], [b]) =>
    a.label.localeCompare(b.label) || a.key.localeCompare(b.key)
  );

  return {
    ...report,
    columns: [{ key: 'groupLabel', label: 'Group' }, { key: 'groupTotal', label: groupHeaders[measure], type: 'number' }, ...report.columns],
    rows: groups.flatMap(group => {
      const total = sumMinor(group, e => e.amount, group[0].scale);

      return group.map((e, index) => ({
        ...e.row, groupLabel: e.label, groupTotal: index === 0 ? total : null,
      }));
    }),
  };
}
