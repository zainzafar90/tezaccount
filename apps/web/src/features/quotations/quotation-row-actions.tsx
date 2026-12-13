import { ArrowRight, Eye, FileCheck2, FileText, Pencil, Printer, RotateCcw, Scale, XCircle } from 'lucide-react';
import type { TFunction } from 'i18next';
import type { RowActionGroup } from '../../components/ui/row-action-menu';
import type { QuotationListRow } from './quotations.api';

export interface QuotationRowHandlers {
  busy: boolean;
  canRequestBilling: boolean;
  onOpen: () => void;
  onPrint: () => void;
  onPrintInvoice: (invoiceId: string) => void;
  onApprove: () => void;
  onConvert: () => void;
  onBilling: () => void;
  onReject: () => void;
  onReopen: () => void;
}

export function quotationRowActions(row: QuotationListRow, h: QuotationRowHandlers, t: TFunction<['sales', 'common']>): RowActionGroup[] {
  const editable = row.status === 'in_progress';
  const open = editable || row.status === 'accepted';
  const invoiceId = row.status === 'invoiced' && row.convertedInvoiceId ? row.convertedInvoiceId : null;

  return [
    [
      { label: editable ? t('common:actions.edit') : t('quotations.actions.view'), icon: editable ? <Pencil /> : <Eye />, onClick: h.onOpen },
      { label: t('common:actions.print'), icon: <Printer />, onClick: h.onPrint },
      invoiceId !== null && { label: t('quotations.actions.printInvoice'), icon: <FileText />, onClick: () => h.onPrintInvoice(invoiceId) },
    ],
    [
      open && { label: t('quotations.actions.approveToInvoice'), icon: <FileCheck2 />, disabled: h.busy, onClick: h.onApprove },
      open && { label: t('pipeline.convertToOrder'), icon: <ArrowRight className="rtl:rotate-180" />, disabled: h.busy, onClick: h.onConvert },
      open && h.canRequestBilling && { label: t('billing.title'), icon: <Scale />, onClick: h.onBilling },
      row.status === 'rejected' && { label: t('quotations.actions.reopen'), icon: <RotateCcw />, disabled: h.busy, onClick: h.onReopen },
    ],
    [editable && { label: t('quotations.actions.reject'), icon: <XCircle />, danger: true, disabled: h.busy, onClick: h.onReject }],
  ];
}
