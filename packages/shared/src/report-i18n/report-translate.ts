import { resolveReportVariant } from '../report-registry.js';
import { createCatalogLookup, type ReportLocale, type ReportLookup } from './report-catalogs.js';
import { generatedValueField, generatedValueKey, reportValueKey, SYNTHETIC_ROW_VALUE_KEYS, TOTAL_VALUE_KEYS } from './report-value-keys.js';

export const REPORT_HINT_CODES = [
  'ledger_activity',
  'projects_setup',
  'landed_cost_setup',
  'fulfillment_setup',
  'budget_setup',
] as const;

export type ReportHintCode = (typeof REPORT_HINT_CODES)[number];

export type ReportTitleParams = Record<string, string>;

export type ReportCell = string | number | null;
export type ReportRow = Record<string, ReportCell>;

export interface LocalizableReport {
  engineId: string;
  title: string;
  presetName: string;
  basis: string;
  titleParams?: ReportTitleParams;
  hintCode?: ReportHintCode;
  nextStepHint?: string;
}

export interface LocalizableColumn {
  key: string;
  label: string;
}

export interface ReportTranslator {
  title: (report: LocalizableReport) => string;
  preset: (report: LocalizableReport) => string;
  column: (column: LocalizableColumn) => string;
  total: (key: string) => string;
  totalValue: (key: string, value: string | number) => string;
  cellFor: (report: LocalizableReport) => (columnKey: string, row: ReportRow) => ReportCell;
  hint: (report: LocalizableReport) => string | undefined;
}

const TITLE_PARAM_NAMES: Record<string, string[]> = {
  trial_balance: ['basis'],
  profit_and_loss: ['basis'],
  balance_sheet: ['basis'],
  aged_debtors: ['asOf'],
  aged_creditors: ['asOf'],
  customer_summary: ['asOf'],
  supplier_summary: ['asOf'],
  combined_summary: ['asOf'],
  stock_valuation: ['asOf'],
  sales_pivot: ['year', 'dataset'],
  bills_pivot: ['year', 'dataset'],
  budget_variance: ['budget'],
};

const TITLE_KEY_ALIASES: Record<string, string> = {
  supplier_summary: 'customer_summary',
  combined_summary: 'customer_summary',
  bills_pivot: 'sales_pivot',
};

const MONTH_COLUMN_KEYS = new Set(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']);

export function slugifyColumnLabel(label: string): string {
  return label
    .replace(/#/g, ' no ')
    .replace(/%/g, ' pct ')
    .replace(/\+/g, ' plus ')
    .replace(/&/g, ' and ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function createReportTranslator(lookup: ReportLookup): ReportTranslator {
  const value = (valueKey: string | undefined, raw: string) => (valueKey ? lookup(`values.${valueKey}`, raw) : raw);

  return {
    title: (report) => {
      const variant = resolveReportVariant(report.engineId, report.presetName);
      const required = TITLE_PARAM_NAMES[variant] ?? [];
      const params: Record<string, string> = { basis: lookup(`runner.${report.basis}`, report.basis), ...report.titleParams };

      if (required.some((name) => !params[name])) {
        return variant === 'budget_variance' ? lookup('titles.budget_variance_setup', report.title) : report.title;
      }

      if (params.dataset) {
        params.dataset = lookup(`runner.datasets.${params.dataset}`, params.dataset);
      }

      return lookup(`titles.${TITLE_KEY_ALIASES[variant] ?? variant}`, report.title, params);
    },
    preset: (report) => lookup(`presets.${resolveReportVariant(report.engineId, report.presetName)}`, report.presetName),
    column: (column) => {
      if (MONTH_COLUMN_KEYS.has(column.key)) {
        return lookup(`months.${column.key}`, column.label);
      }

      return lookup(`columns.${slugifyColumnLabel(column.label)}`, column.label);
    },
    total: (key) => lookup(`totals.${key}`, key),
    totalValue: (key, raw) => (typeof raw === 'string' ? value(TOTAL_VALUE_KEYS[key]?.[raw], raw) : String(raw)),
    cellFor: (report) => {
      const variant = resolveReportVariant(report.engineId, report.presetName);

      return (columnKey, row) => {
        const raw = row[columnKey] ?? null;
        const synthetic = SYNTHETIC_ROW_VALUE_KEYS[String(row.code ?? '')];

        const generatedCode = row[generatedValueField(columnKey)];

        if (typeof raw !== 'string') {
          return raw;
        }

        if (columnKey === 'measure' && (report.engineId === 'analytical_crosstab' || variant === 'customers_variance_period')) {
          return lookup('columns.' + slugifyColumnLabel(raw), raw);
        }

        if (typeof generatedCode === 'string') {
          return value(generatedValueKey(generatedCode), raw);
        }

        if (synthetic?.variant === variant && synthetic.column === columnKey) {
          return value(synthetic.valueKey, raw);
        }

        return value(reportValueKey(variant, columnKey, raw), raw);
      };
    },
    hint: (report) => (report.hintCode ? lookup(`hints.${report.hintCode}`, report.nextStepHint ?? '') : report.nextStepHint),
  };
}

export interface ReportExportLabels {
  subtitle: string;
  summary: string;
  emptyText: string;
  pageLabel: (page: number) => string;
}

export interface ReportExportSource {
  presetName: string;
  rows: readonly unknown[];
  totals: Record<string, string | number>;
}

export function buildReportExportLabels(report: ReportExportSource, locale: ReportLocale, generatedOn: string): ReportExportLabels {
  const lookup = createCatalogLookup(locale);
  const count = report.rows.length;

  return {
    subtitle: [report.presetName, lookup('result.rows', `${count} rows`, { count }), lookup('export.generated', generatedOn, { date: generatedOn })].join(' | '),
    summary: Object.entries(report.totals).map(([label, value]) => `${label}: ${value}`).join('   |   '),
    emptyText: lookup('result.noRecords', 'No records in selected period.'),
    pageLabel: (page) => lookup('export.page', `Page ${page}`, { page }),
  };
}
