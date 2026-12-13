import { ActionMenu, RowAction } from '../../components/ui/action-menu';
import { formatMinor } from '@tezaccount/shared';
import { Truck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { todayPktIsoDate } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { canReviewDocument, useDocumentReview } from '../governance/document-review';
import { DateText } from '../../components/ui/date-text';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { StatusBadge, StatusLabel } from '../../components/ui/status-badge';
import { VoidDocumentDialog, type VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useDocumentPrint } from '../settings/document-print-button';
import { DispatchDialog } from './dispatch-dialog';
import { useDispatchInvoice } from './dispatch-invoice-action';
import type { SalesOrderRegister } from './sales.api';
import type { useSalesPipelineMutations } from './sales.queries';
import type { useSalesRegisterFilters } from './use-sales-register-filters';

interface Props {
  data: SalesOrderRegister;
  filters: ReturnType<typeof useSalesRegisterFilters>;
  mutations: ReturnType<typeof useSalesPipelineMutations>;
  refreshing: boolean;
}

export function SalesOrderList({ data, filters, mutations, refreshing }: Props) {
  const { t } = useTranslation(['sales', 'common']);
  const review = useDocumentReview();
  const print = useDocumentPrint();
  const { currencyPrefix } = useLocale();
  const { data: session } = useSessionQuery();
  const [target, setTarget] = useState<SalesOrderRegister['orders'][number] | null>(null);
  const [voidTarget, setVoidTarget] = useState<VoidDocumentTarget | null>(null);
  const { dispatchOrder, invoiceOrder } = mutations;
  const busy = refreshing || dispatchOrder.isPending || invoiceOrder.isPending;
  const invoice = useDispatchInvoice(data, invoiceOrder, busy);
  const canPrintOrder = hasSessionPermission(session, 'sales_orders', 'print');
  const canPrintDispatch = hasSessionPermission(session, 'gdn', 'print');
  const today = todayPktIsoDate();
  const { page, pageSize, setPage } = filters;

  function statusBadge(status: string) {
    if (status === 'partially_dispatched' || status === 'partially_invoiced') {
      return <StatusLabel color="amber" label={t(status === 'partially_dispatched' ? 'pipeline.partiallyDispatched' : 'pipeline.partiallyInvoiced')} />;
    }

    return <StatusBadge status={status} />;
  }

  return (
    <div className="space-y-4" aria-busy={refreshing}>
      <div className="ui-card px-4">
        <div className="divide-y divide-zinc-950/5 dark:divide-white/5">
          {data.orders.length === 0 && (
            <p className="py-8 text-center text-xs text-zinc-500">{t('pipeline.noOrders')}</p>
          )}
          {data.orders.map(order => (
            <div data-order="sale" key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
              <div className="min-w-0 space-y-0.5 wrap-anywhere">
                <p className="font-semibold text-zinc-950 dark:text-white">
                  {order.docNumber} · {order.customerName} <span className="font-normal text-zinc-500">({order.accountNumber})</span>
                </p>
                <p className="text-zinc-500 dark:text-zinc-400">
                  <DateText value={order.docDate} />
                  {order.dueDate && <> · {t('common:fields.dueDate')} <DateText value={order.dueDate} /></>}
                  {order.reference && <> · {order.reference}</>}
                </p>
                <p className="font-mono-num text-zinc-500 dark:text-zinc-400">
                  {t('pipeline.orderProgress', { ordered: order.ordered, dispatched: order.dispatched, invoiced: order.invoiced })}
                </p>
                {order.notes && <p className="line-clamp-2 text-zinc-600 dark:text-zinc-300" title={order.notes}>{order.notes}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <bdi className="font-mono-num font-semibold">{formatMinor(BigInt(order.totalMinor), currencyPrefix)}</bdi>
                {statusBadge(order.status)}
                <ActionMenu>
                  {canReviewDocument(order.status, 'SO') && review.action('SO', order.id)}
                  {canPrintOrder && print.action('salesOrderTemplate', order.id, order.docNumber)}
                  {order.actions?.canDispatch && (
                    <RowAction disabled={busy} onClick={() => setTarget(order)}>
                      <Truck className="size-3" /> {t('pipeline.dispatch')}
                    </RowAction>
                  )}
                  {order.actions?.canInvoice && invoice.action(order)}
                </ActionMenu>
              </div>
            </div>
          ))}
        </div>
      </div>
      <PaginationBar page={page} pageSize={pageSize} total={data.totalOrders} onPageChange={setPage} />
      {data.dispatches.length > 0 && (
        <div className="ui-card p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{t('pipeline.dispatchNotes')}</h3>
          <p className="text-xs text-zinc-500">{t('pipeline.dispatchesOnPage')}</p>
          <div className="mt-2 divide-y divide-zinc-950/5 dark:divide-white/5">
            {data.dispatches.map(note => (
              <div data-order="dispatch" key={note.id} className="flex flex-wrap items-center justify-between gap-1 py-2 text-xs">
                <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                  <span><strong>{note.docNumber}</strong> · {note.customerName} (<DateText value={note.docDate} />)</span>
                  <p className="text-zinc-500 dark:text-zinc-400">
                    {[note.orderNumber, note.warehouse, note.invoiceNumber].filter(Boolean).join(' · ')}
                    {note.voidDate && <> · {t('pipeline.voidedOn')} <DateText value={note.voidDate} /></>}
                  </p>
                  {note.notes && <p>{note.notes}</p>}
                </div>
                <StatusBadge status={note.status} />
                <ActionMenu>
                  {canPrintDispatch && print.action('dispatchTemplate', note.id, note.docNumber)}
                  {note.canVoid && (
                    <RowAction danger disabled={busy} onClick={() => setVoidTarget({
                      title: t('pipeline.voidDispatch'), subtitle: t('pipeline.voidInfo', { number: note.docNumber }),
                      endpoint: '/api/sales/orders/' + note.orderId + '/dispatch/' + note.id + '/void',
                      voucherNo: note.docNumber, defaultDate: today,
                    })}>{t('pipeline.voidDispatch')}</RowAction>
                  )}
                </ActionMenu>
              </div>
            ))}
          </div>
        </div>
      )}
      {target && <DispatchDialog order={target} warehouses={data.warehouses} mutation={dispatchOrder} onClose={() => setTarget(null)} />}
      {voidTarget && <VoidDocumentDialog target={voidTarget} onClose={() => setVoidTarget(null)} />}
      {review.dialog}
      {print.preview}
      {invoice.dialog}
    </div>
  );
}
