import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { todayPktIsoDate } from '../../app/format-date';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { SalesOrderRegister } from './sales.api';
import type { useSalesPipelineMutations } from './sales.queries';

type Order = SalesOrderRegister['orders'][number];
type Notes = SalesOrderRegister['dispatches'];
type InvoiceMutation = ReturnType<typeof useSalesPipelineMutations>['invoiceOrder'];

export function invoiceNeedsReview(order: Order, notes: Notes) {
  return notes.length > 1 || order.status === 'partially_dispatched' || order.status === 'partially_invoiced';
}

export function useOrderInvoicing(mutation: InvoiceMutation, busy: boolean) {
  const [review, setReview] = useState<{ orderId: string; version: number } | null>(null);
  const sending = useRef(false);

  function issue(order: Order, dispatchId?: string) {
    const stale = review !== null && review.orderId === order.id && review.version !== order.version;

    if (busy || sending.current || stale) {
      return;
    }

    sending.current = true;
    mutation.mutate({ orderId: order.id, expectedVersion: order.version, invoiceDate: todayPktIsoDate(), dispatchId }, {
      onSettled: () => {
        sending.current = false;
      },
      onSuccess: () => setReview(null),
    });
  }

  function start(order: Order, notes: Notes) {
    if (invoiceNeedsReview(order, notes)) {
      setReview({ orderId: order.id, version: order.version });

      return;
    }

    issue(order);
  }

  return { review, start, issue, close: () => setReview(null) };
}

interface DialogProps {
  order: Order;
  notes: Notes;
  version: number;
  busy: boolean;
  pending: boolean;
  onIssue: (dispatchId?: string) => void;
  onClose: () => void;
}

export function DispatchInvoiceDialog({ order, notes, version, busy, pending, onIssue, onClose }: DialogProps) {
  const { t } = useTranslation(['sales', 'common']);
  const stale = version !== order.version;

  return (
    <SheetDialog isOpen title={t('pipeline.billDispatched')} subtitle={order.docNumber + ' · ' + order.customerName}
      onClose={() => !pending && onClose()}>
      {stale ? <p role="alert">{t('pipeline.outdatedDraft')}</p> : (
        <fieldset className="min-w-0 space-y-4" disabled={busy}>
          <p className="text-sm">{notes.length > 1 ? t('pipeline.billNotesInfo') : t('pipeline.billQuantities')}</p>
          <ul className="divide-y divide-ui-border-base">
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
                  <Button size="sm" variant="outline" onClick={() => onIssue(note.id)}>{t('pipeline.billNote', { number: note.docNumber })}</Button>
                )}
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button size="sm" disabled={pending} onClick={onClose}>{t('common:actions.cancel')}</Button>
        {!stale && (
          <Button size="sm" variant="primary" disabled={busy} onClick={() => onIssue()}>
            {notes.length > 1 ? t('pipeline.billAllNotes') : t('print.invoice')}
          </Button>
        )}
      </div>
    </SheetDialog>
  );
}
