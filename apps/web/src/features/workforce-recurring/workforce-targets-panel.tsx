import { useState } from 'react';
import { Banknote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatCurrency } from '../../app/format-currency';
import { StatusDot } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { WorkforceOverviewDto } from './workforce-recurring.api';
import { useWorkforceRecurringMutations } from './workforce-recurring.queries';

const PAGE_SIZE = 25;

export function usePagedRows<T>(rows: T[]) {
  const [page, setPage] = useState(0);
  const safePage = Math.min(page, Math.max(1, Math.ceil(rows.length / PAGE_SIZE)) - 1);
  const pageRows = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const bar = <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />;

  return { pageRows, bar };
}

export function WorkforceTargetsPanel({ targets }: { targets: WorkforceOverviewDto['targets'] }) {
  const { t } = useTranslation(['workforce', 'common']);
  const { pageRows, bar } = usePagedRows(targets);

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
      {bar}
    </>
  );
}

export function CommissionPayoutsCard({ payouts, today }: { payouts: WorkforceOverviewDto['payouts']; today: string }) {
  const { t } = useTranslation(['workforce', 'common']);
  const { payCommission } = useWorkforceRecurringMutations();
  const { pageRows, bar } = usePagedRows(payouts);

  async function pay(id: string) {
    try {
      const res = await payCommission.mutateAsync({ id, body: { paidDate: today } });

      toast.success(t('toast.commissionPaid', { voucherNo: res.payout.voucherNo }));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <Container>
      <ContainerHeader title={t('targets.payoutsTitle')} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-44">{t('targets.voucher')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('targets.employee')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('targets.commission')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {pageRows.map((p) => {
              const accrued = p.status === 'accrued';

              return (
                <TableRow key={p.id}>
                  <TableCell className="font-mono-num">{p.voucherNo}</TableCell>
                  <TableCell className="max-w-64 truncate" title={p.employeeName}>{p.employeeName}</TableCell>
                  <TableCell isNumeric className="font-medium text-ui-fg-base">{formatCurrency(p.commission)}</TableCell>
                  <TableCell>
                    <StatusDot color={accrued ? 'amber' : 'emerald'}>{accrued ? t('targets.accrued') : t('common:status.paid')}</StatusDot>
                  </TableCell>
                  <TableActionsCell>
                    <RowActionMenu groups={[[accrued && { label: t('targets.pay'), icon: <Banknote />, onClick: () => void pay(p.id) }]]} />
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      {bar}
    </Container>
  );
}
