import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { QuotationsListResponse } from '../quotations/quotations.api';

interface Props {
  data?: QuotationsListResponse;
  error: unknown;
  isError: boolean;
  isFetching: boolean;
  canCreateOrder: boolean;
  converting: boolean;
  page: number;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onConvert: (quoteId: string) => void;
}

export function SalesPipelineQuotes({
  data, error, isError, isFetching, canCreateOrder, converting, page, onPageChange, onRetry, onConvert,
}: Props) {
  const { t } = useTranslation(['sales', 'common']);
  const { currencyPrefix } = useLocale();
  const rows = data?.quotations ?? [];

  if (isError) {
    return (
      <ContainerSection>
        <QueryErrorState title={t('pipeline.loadFailed')} error={error} onRetry={onRetry} />
      </ContainerSection>
    );
  }

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-48">{t('quotations.columns.quotationNo')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('common:fields.date')}</TableHeaderCell>
              <TableHeaderCell className="min-w-56">{t('common:fields.customer')}</TableHeaderCell>
              <TableHeaderCell className="w-28" align="end">{t('pipeline.columns.lines')}</TableHeaderCell>
              <TableHeaderCell className="w-40" align="end">{t('common:fields.total')}</TableHeaderCell>
              <TableHeaderCell className="w-44">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody aria-busy={isFetching}>
            {!data && <TableEmptyRow colSpan={7}><span role="status">{t('pipeline.loadingQuotations')}</span></TableEmptyRow>}
            {data && rows.length === 0 && <TableEmptyRow colSpan={7}>{t('pipeline.noQuotations')}</TableEmptyRow>}
            {rows.map(q => (
              <TableRow key={q.id}>
                <TableCell className="font-mono-num font-medium text-ui-fg-base">{q.docNumber}</TableCell>
                <TableCell className="font-mono-num"><DateText value={q.docDate} /></TableCell>
                <TableCell>
                  <span className="block max-w-64 truncate font-medium text-ui-fg-base" title={q.customerName}>{q.customerName}</span>
                </TableCell>
                <TableCell isNumeric>{q.lineCount}</TableCell>
                <TableCell isNumeric className="font-medium text-ui-fg-base">{formatDisplayCurrency(q.total, currencyPrefix)}</TableCell>
                <TableCell><StatusBadge status={q.status} /></TableCell>
                <TableActionsCell>
                  <RowActionMenu
                    groups={[[canCreateOrder && (q.status === 'in_progress' || q.status === 'accepted') && {
                      label: t('pipeline.convertToOrder'), icon: <ArrowRight className="rtl:rotate-180" />,
                      disabled: converting || isFetching, onClick: () => onConvert(q.id),
                    }]]}
                  />
                </TableActionsCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {data && <PaginationBar flush page={page} pageSize={50} total={data.totalQuotations} onPageChange={onPageChange} />}
    </>
  );
}
