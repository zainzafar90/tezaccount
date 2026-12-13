import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { todayPktIsoDate } from '../../app/format-date';
import { RowAction } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { SalesOrderRegister } from './sales.api';
import type { useSalesPipelineMutations } from './sales.queries';

type Order = SalesOrderRegister['orders'][number];
type InvoiceMutation = ReturnType<typeof useSalesPipelineMutations>['invoiceOrder'];

export function useDispatchInvoice(data: SalesOrderRegister, mutation: InvoiceMutation, busy: boolean) {
  const { t } = useTranslation(['sales', 'common']);
  const [target, setTarget] = useState<Order>();
  const sending = useRef(false);
  const stale = target && !data.orders.some(row => row.id === target.id && row.version === target.version);
  const forOrder = (id: string) => data.dispatches.filter(note => note.orderId === id && note.status === 'dispatched');
  const notes = target ? forOrder(target.id) : [];

  function issue(selected: Order, dispatchId?: string) {
    if (busy || sending.current || stale) {
      return;
    }

    sending.current = true;
    mutation.mutate({ orderId: selected.id, expectedVersion: selected.version, invoiceDate: todayPktIsoDate(), dispatchId }, {
      onSettled: () => {
        sending.current = false;
      },
      onSuccess: () => setTarget(undefined),
    });
  }

  function action(row: Order) {
    const review = forOrder(row.id).length > 1 || row.status === 'partially_dispatched' || row.status === 'partially_invoiced';

    return (
      <RowAction disabled={busy} onClick={() => review ? setTarget(row) : issue(row)}>
        {review ? t('pipeline.billDispatched') : t('print.invoice')}
      </RowAction>
    );
  }

  const dialog = target && (
    <SheetDialog isOpen title={t('pipeline.billDispatched')} subtitle={target.docNumber + ' · ' + target.customerName}
      onClose={() => !mutation.isPending && setTarget(undefined)}>
      {stale ? <p role="alert">{t('pipeline.outdatedInvoice')}</p> : (
        <fieldset className="min-w-0 space-y-4" disabled={busy}>
          <p className="text-sm">{notes.length > 1 ? t('pipeline.billNotesInfo') : t('pipeline.billQuantities')}</p>
          <ul className="divide-y divide-zinc-950/10 dark:divide-white/10">
            {notes.map(note => (
              <li key={note.id} className="space-y-2 py-3 text-sm wrap-anywhere">
                <p className="font-medium">{note.docNumber} · <DateText value={note.docDate} /> · {note.warehouse}</p>
                {note.quantities.map((line, index) => (
                  <div key={index} className="flex justify-between gap-2">
                    <span>{line.code} · {line.name}</span>
                    <strong className="font-mono-num">{line.qty}</strong>
                  </div>
                ))}
                {notes.length > 1 && (
                  <Button size="sm" variant="outline" onClick={() => issue(target, note.id)}>{t('pipeline.billNote', { number: note.docNumber })}</Button>
                )}
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button size="sm" disabled={mutation.isPending} onClick={() => setTarget(undefined)}>{t('common:actions.cancel')}</Button>
        {!stale && (
          <Button size="sm" variant="primary" disabled={busy} onClick={() => issue(target)}>
            {notes.length > 1 ? t('pipeline.billAllNotes') : t('print.invoice')}
          </Button>
        )}
      </div>
    </SheetDialog>
  );

  return { action, dialog };
}
