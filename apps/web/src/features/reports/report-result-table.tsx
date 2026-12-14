import { Maximize2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReportSort } from '@tezaccount/shared';
import { buildNavUrl } from '../../app/nav-params';
import { SortableHeader } from '../../components/ui/sortable-header';
import { Table, TableBody, TableCell, TableHead, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { ReportColumn, ReportRunResult } from './reports.api';

type ReportRow = ReportRunResult['rows'][number];

export interface ReportResultTableProps {
  columns: ReportColumn[];
  rows: ReportRow[];
  offset: number;
  widths: number[];
  compact: boolean;
  sort?: ReportSort;
  label: (column: ReportColumn) => string;
  text: (column: ReportColumn, row: ReportRow) => string;
  render: (column: ReportColumn, row: ReportRow) => ReactNode;
  onSort: (key: string) => void;
  onInspect: (index: number) => void;
}

interface ReportColumnWidthInput {
  header: string;
  numeric: boolean;
  values: string[];
}

const MIN_CH = 4;
const SORT_ICON_CH = 2.5;
const HEADER_WEIGHT = 1.05;
const TEXT_MAX_CH = 40;
const NUMBER_MAX_CH = 24;
const GLYPH_WIDTHS: Array<[RegExp, number]> = [
  [/[\sIil.,:;'|!jtfr]/, 0.55],
  [/[-_/()[\]·]/, 0.65],
  [/[a-z]/, 0.9],
  [/[A-Z]/, 1.1],
];
const NUMBER_PAGES = new Map<string, 'sales-orders' | 'sales-invoices'>([['orderNumber', 'sales-orders'], ['invoice', 'sales-invoices']]);

function glyphWidth(char: string): number {
  return GLYPH_WIDTHS.find(([pattern]) => pattern.test(char))?.[1] ?? 1;
}

export function reportTextWidth(value: string): number {
  return Array.from(value).reduce((sum, char) => sum + glyphWidth(char), 0);
}

export function reportColumnWidth({ header, numeric, values }: ReportColumnWidthInput): number {
  const longest = values.reduce((max, value) => Math.max(max, reportTextWidth(value)), 0);
  const cap = numeric ? NUMBER_MAX_CH : TEXT_MAX_CH;
  const headerWidth = reportTextWidth(header) * HEADER_WEIGHT + SORT_ICON_CH;

  return Math.ceil(Math.max(MIN_CH, headerWidth, Math.min(longest, cap)));
}

export function reportColumnStyle(widthCh: number, edge: boolean): { width: string } {
  return { width: `calc(${widthCh}ch + ${edge ? 2.5 : 2}rem)` };
}

const INSPECT_CELL = 'sticky start-0 w-12 bg-ui-bg-base p-0 shadow-[inset_-1px_0_0_0_var(--border-base)] [tr:hover_&]:bg-ui-bg-base-hover';

export function ReportResultTable({
  columns, rows, offset, widths, compact, sort, label, text, render, onSort, onInspect,
}: ReportResultTableProps) {
  const { t } = useTranslation('reports');

  function renderCells(row: ReportRow) {
    return columns.map((column, index) => {
      const value = text(column, row);

      return (
        <TableCell
          key={column.key}
          isNumeric={column.type === 'number'}
          title={reportTextWidth(value) > (widths[index] ?? 0) ? value : undefined}
          className="truncate"
        >
          {render(column, row)}
        </TableCell>
      );
    });
  }

  return (
    <TableContainer flush stickyHeader className="max-h-[32rem]">
      <Table className="table-fixed">
        <colgroup>
          {compact && <col className="w-12" />}
          {columns.map((column, index) => (
            <col
              key={column.key}
              style={reportColumnStyle(widths[index] ?? 0, (index === 0 && !compact) || index === columns.length - 1)}
            />
          ))}
        </colgroup>
        <TableHead>
          <tr>
            {compact && (
              <th scope="col" className="start-0 z-20! h-10 w-12 text-center shadow-[inset_-1px_-1px_0_0_var(--border-base)]!">#</th>
            )}
            {columns.map((column) => (
              <SortableHeader
                key={column.key} sortKey={column.key} label={label(column)} onSort={onSort}
                className="h-10 px-4 first:ps-6 last:pe-6" align={column.type === 'number' ? 'end' : 'start'}
                activeSortBy={sort?.key} activeSortDir={sort?.direction}
              />
            ))}
          </tr>
        </TableHead>
        <TableBody>
          {rows.map((row, idx) => {
            const number = offset + idx + 1;
            const inspect = compact && (
              <td className={INSPECT_CELL}>
                <button
                  type="button"
                  aria-label={t('result.openRow', { number })}
                  className="flex size-12 items-center justify-center rounded-md text-ui-fg-interactive outline-none focus-visible:shadow-borders-focus"
                  onClick={() => onInspect(offset + idx)}
                >
                  <Maximize2 className="size-4" />
                </button>
              </td>
            );

            if (typeof row.groupTotal === 'number') {
              return (
                <tr key={idx} className="bg-ui-bg-subtle font-medium text-ui-fg-base">
                  {inspect}
                  {renderCells(row)}
                </tr>
              );
            }

            return (
              <TableRow key={idx}>
                {inspect}
                {renderCells(row)}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function documentHref(field: string, row: ReportRow): string | null {
  const page = NUMBER_PAGES.get(field);
  const number = row[field];

  if (field === 'docNumber' && typeof row.quoteId === 'string') {
    return buildNavUrl('sales-quotation-workbench', { quoteId: row.quoteId });
  }

  return page && typeof number === 'string' ? buildNavUrl(page, { numberFrom: number, numberTo: number }) : null;
}

export function QuotationDocumentLink({ field, row, text }: { field: string; row: ReportRow; text: string | number }) {
  const href = documentHref(field, row);

  return href ? <a href={href} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline dark:text-emerald-300">{text}</a> : text;
}
