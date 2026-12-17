import { formatMinor } from '@tezaccount/shared';
import { FileText, Truck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../app/locale-context';
import { StatusDot } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SortableHeader, type SortDir } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { DocumentReviewButton } from '../governance/document-review';
import { DocumentPrintButton } from '../settings/document-print-button';
import { DispatchDialog } from './dispatch-dialog';
import { DispatchInvoiceDialog, invoiceNeedsReview, useOrderInvoicing } from './dispatch-invoice-action';
import type { SalesOrderRegister, useSalesPipelineMutations } from './sales.api';

type Order = SalesOrderRegister['orders'][number];

interface Props {
  data: SalesOrderRegister;
  mutations: ReturnType<typeof useSalesPipelineMutations>;
  refreshing: boolean;
  sortBy: string;
  sortDir: SortDir;
  onSort: (key: string) => void;
}

function OrderStatus({ status }: { status: string }) {
  const { t } = useTranslation('sales');

  if (status === 'partially_dispatched' || status === 'partially_invoiced') {
    return <StatusDot color="amber">{t(status === 'partially_dispatched' ? 'pipeline.partiallyDispatched' : 'pipeline.partiallyInvoiced')}</StatusDot>;
  }

  return <StatusBadge status={status} />;
}

export function SalesOrderList({ data, mutations, refreshing, sortBy, sortDir, onSort }: Props) {
  const { t } = useTranslation(['sales', 'common']);
  const { currencyPrefix } = useLocale();
  const { data: session } = useSessionQuery();
  const [target, setTarget] = useState<Order | null>(null);
  const { dispatchOrder, invoiceOrder } = mutations;
  const busy = refreshing || dispatchOrder.isPending || invoiceOrder.isPending;
  const invoicing = useOrderInvoicing(invoiceOrder, busy);
  const canPrintOrder = hasSessionPermission(session, 'sales_orders', 'print');
  const reviewOrder = invoicing.review && data.orders.find(order => order.id === invoicing.review?.orderId);
  const openNotes = (order: Order) => data.dispatches.filter(note => note.orderId === order.id && note.status === 'dispatched');

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <SortableHeader className="w-56 px-4 py-3" label={t('pipeline.columns.order')} sortKey="date" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
              <SortableHeader className="min-w-52 px-4 py-3" label={t('common:fields.customer')} sortKey="customer" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
              <TableHeaderCell className="min-w-64">{t('pipeline.columns.progress')}</TableHeaderCell>
              <SortableHeader className="w-36 px-4 py-3" align="end" label={t('common:fields.total')} sortKey="total" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
              <SortableHeader className="w-44 px-4 py-3" label={t('common:fields.status')} sortKey="status" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody aria-busy={refreshing}>
            {data.orders.length === 0 && <TableEmptyRow colSpan={6}>{t('pipeline.noOrders')}</TableEmptyRow>}
            {data.orders.map(order => {
              const notes = openNotes(order);

              return (
                <TableRow key={order.id}>
                  <TableCell>
                    <p className="font-mono-num font-medium text-ui-fg-base">{order.docNumber}</p>
                    <p className="font-mono-num text-xs text-ui-fg-muted">
                      <DateText value={order.docDate} />
                      {order.dueDate && <> · {t('common:fields.dueDate')} <DateText value={order.dueDate} /></>}
                    </p>
                    {order.reference && <p className="max-w-48 truncate text-xs text-ui-fg-muted" title={order.reference}>{order.reference}</p>}
                  </TableCell>
                  <TableCell>
                    <p className="max-w-48 truncate font-medium text-ui-fg-base" title={order.customerName}>{order.customerName}</p>
                    <p className="font-mono-num text-xs text-ui-fg-muted">{order.accountNumber}</p>
                    {order.notes && <p className="max-w-48 truncate text-xs text-ui-fg-muted" title={order.notes}>{order.notes}</p>}
                  </TableCell>
                  <TableCell className="font-mono-num text-xs">
                    {t('pipeline.orderProgress', { ordered: order.ordered, dispatched: order.dispatched, invoiced: order.invoiced })}
                  </TableCell>
                  <TableCell isNumeric className="font-medium text-ui-fg-base">
                    <bdi>{formatMinor(BigInt(order.totalMinor), currencyPrefix)}</bdi>
                  </TableCell>
                  <TableCell>
                    <OrderStatus status={order.status} />
                    <div className="mt-1 empty:hidden"><DocumentReviewButton id={order.id} status={order.status} type="SO" /></div>
                  </TableCell>
                  <TableActionsCell>
                    <div className="inline-flex items-center gap-1">
                      {canPrintOrder && <DocumentPrintButton template="salesOrderTemplate" id={order.id} number={order.docNumber} />}
                      <div className="flex w-8 justify-end sm:w-6">
                        <RowActionMenu
                          groups={[[
                            order.actions?.canDispatch && { label: t('pipeline.dispatch'), icon: <Truck />, disabled: busy, onClick: () => setTarget(order) },
                            order.actions?.canInvoice && {
                              label: invoiceNeedsReview(order, notes) ? t('pipeline.billDispatched') : t('print.invoice'),
                              icon: <FileText />, disabled: busy, onClick: () => invoicing.start(order, notes),
                            },
                          ]]}
                        />
                      </div>
                    </div>
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      {target && <DispatchDialog order={target} warehouses={data.warehouses} mutation={dispatchOrder} onClose={() => setTarget(null)} />}
      {reviewOrder && invoicing.review && (
        <DispatchInvoiceDialog
          order={reviewOrder} notes={openNotes(reviewOrder)} version={invoicing.review.version} busy={busy}
          pending={invoiceOrder.isPending} onIssue={(dispatchId) => invoicing.issue(reviewOrder, dispatchId)} onClose={invoicing.close}
        />
      )}
    </>
  );
}
