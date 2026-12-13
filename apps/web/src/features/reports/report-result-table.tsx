import { Maximize2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReportSort } from '@tezaccount/shared';
import { SortableHeader } from '../../components/ui/sortable-header';
import { Table, TableBody, TableCell, TableHead, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { reportColumnStyle, reportTextWidth } from './report-column-widths';
import type { ReportColumn, ReportRunResult } from './reports.types';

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
                key={column.key}
                sortKey={column.key}
                label={label(column)}
                onSort={onSort}
                className="h-10 px-4 first:ps-6 last:pe-6"
                align={column.type === 'number' ? 'end' : 'start'}
                activeSortBy={sort?.key}
                activeSortDir={sort?.direction}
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
