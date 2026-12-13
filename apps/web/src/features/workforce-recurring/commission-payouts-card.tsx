import { useState } from 'react';
import { Banknote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../app/format-currency';
import { StatusDot } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { WorkforceOverviewDto } from './workforce-recurring.api';

const PAGE_SIZE = 25;

export interface CommissionPayoutsCardProps {
  payouts: WorkforceOverviewDto['payouts'];
  onPayCommission: (id: string) => void;
}

export function CommissionPayoutsCard({ payouts, onPayCommission }: CommissionPayoutsCardProps) {
  const { t } = useTranslation(['workforce', 'common']);
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(payouts.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = payouts.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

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
                    <RowActionMenu groups={[[accrued && { label: t('targets.pay'), icon: <Banknote />, onClick: () => onPayCommission(p.id) }]]} />
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={payouts.length} onPageChange={setPage} />
    </Container>
  );
}
