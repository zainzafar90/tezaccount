import { ArrowRight, Ban } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { todayPktIsoDate } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { VoidDocumentDialog, type VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import type { QuotationsListResponse } from '../quotations/quotations.api';
import { DocumentPrintButton } from '../settings/document-print-button';
import type { SalesOrderRegister } from './sales.api';

interface DispatchNotesProps {
  dispatches: SalesOrderRegister['dispatches'];
  busy: boolean;
}

export function SalesDispatchNotes({ dispatches, busy }: DispatchNotesProps) {
  const { t } = useTranslation(['sales', 'common']);
  const { data: session } = useSessionQuery();
  const [voidTarget, setVoidTarget] = useState<VoidDocumentTarget | null>(null);
  const canPrint = hasSessionPermission(session, 'gdn', 'print');
  const today = todayPktIsoDate();

  return (
    <Container>
      <ContainerHeader title={t('pipeline.dispatchNotes')} subtitle={t('pipeline.dispatchesOnPage')} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-56">{t('pipeline.columns.dispatchNote')}</TableHeaderCell>
              <TableHeaderCell className="min-w-56">{t('common:fields.customer')}</TableHeaderCell>
              <TableHeaderCell className="min-w-56">{t('pipeline.columns.order')}</TableHeaderCell>
              <TableHeaderCell className="w-36">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {dispatches.map(note => (
              <TableRow key={note.id}>
                <TableCell>
                  <p className="font-mono-num font-medium text-ui-fg-base">{note.docNumber}</p>
                  <p className="font-mono-num text-xs text-ui-fg-muted"><DateText value={note.docDate} /></p>
                </TableCell>
                <TableCell>
                  <p className="max-w-64 truncate font-medium text-ui-fg-base" title={note.customerName}>{note.customerName}</p>
                  {note.notes && <p className="max-w-64 truncate text-xs text-ui-fg-muted" title={note.notes}>{note.notes}</p>}
                </TableCell>
                <TableCell>
                  <p className="font-mono-num">{note.orderNumber}</p>
                  <p className="text-xs text-ui-fg-muted">{[note.warehouse, note.invoiceNumber].filter(Boolean).join(' · ')}</p>
                  {note.voidDate && <p className="text-xs text-ui-fg-muted">{t('pipeline.voidedOn')} <DateText value={note.voidDate} /></p>}
                </TableCell>
                <TableCell><StatusBadge status={note.status} /></TableCell>
                <TableActionsCell>
                  <div className="inline-flex items-center gap-1">
                    {canPrint && <DocumentPrintButton template="dispatchTemplate" id={note.id} number={note.docNumber} />}
                    <div className="flex w-8 justify-end sm:w-6">
                      <RowActionMenu
                        groups={[[note.canVoid && {
                          label: t('pipeline.voidDispatch'), icon: <Ban />, danger: true, disabled: busy,
                          onClick: () => setVoidTarget({
                            title: t('pipeline.voidDispatch'), subtitle: t('pipeline.voidInfo', { number: note.docNumber }),
                            endpoint: '/api/sales/orders/' + note.orderId + '/dispatch/' + note.id + '/void',
                            voucherNo: note.docNumber, defaultDate: today,
                          }),
                        }]]}
                      />
                    </div>
                  </div>
                </TableActionsCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {voidTarget && <VoidDocumentDialog target={voidTarget} onClose={() => setVoidTarget(null)} />}
    </Container>
  );
}

interface PipelineQuotesProps {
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
}: PipelineQuotesProps) {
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
