import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../app/format-currency';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { WorkforceOverviewDto } from './workforce-recurring.api';

const PAGE_SIZE = 25;

export interface WorkforceTargetsPanelProps {
  targets: WorkforceOverviewDto['targets'];
}

export function WorkforceTargetsPanel({ targets }: WorkforceTargetsPanelProps) {
  const { t } = useTranslation(['workforce', 'common']);
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(targets.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = targets.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-48">{t('targets.employee')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('targets.target')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('targets.actual')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-28">{t('targets.progress')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {pageRows.length === 0 && <TableEmptyRow colSpan={4}>{t('targets.empty')}</TableEmptyRow>}
            {pageRows.map((tgt) => (
              <TableRow key={tgt.id}>
                <TableCell className="max-w-64 truncate font-medium text-ui-fg-base" title={tgt.employeeName}>{tgt.employeeName}</TableCell>
                <TableCell isNumeric>{formatCurrency(tgt.revenueTarget)}</TableCell>
                <TableCell isNumeric>{formatCurrency(tgt.actualRevenue)}</TableCell>
                <TableCell isNumeric className="font-medium text-ui-fg-base">{tgt.attainmentPct}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={targets.length} onPageChange={setPage} />
    </>
  );
}
