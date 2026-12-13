import { Ban, Copy, FileMinus, FileText, Printer, Receipt, RotateCcw, Undo2 } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useReviewMode } from '../../app/review-mode';
import { RowActionMenu, type RowActionGroup } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableActionsCell } from '../../components/ui/table';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import type { PrintTemplateKind } from './invoice-print-modal';

type SalesKey = ParseKeys<'sales'>;

const PRINT_OPTIONS: Array<{ labelKey: SalesKey; tpl: PrintTemplateKind }> = [
  { labelKey: 'rowActions.printMini', tpl: 'mini' },
  { labelKey: 'rowActions.printUrdu', tpl: 'urdu' },
  { labelKey: 'rowActions.printA4', tpl: 'a4_en' },
  { labelKey: 'rowActions.costBreakdown', tpl: 'journal_fifo' },
  { labelKey: 'print.templates.deliveryNote', tpl: 'delivery_note' },
];

export interface SalesInvoiceRowActionsProps {
  invoice: {
    id: string;
    docType: string;
    invoiceNumber: string;
    invoiceDate: string;
    status: string;
    total: number;
    paid: number;
    credited: number;
    balanceDue: number;
  };
  defaultTpl: PrintTemplateKind;
  showVoidBadge?: boolean;
  onPrint: (tpl: PrintTemplateKind, manualStyle?: boolean) => void;
  onRecordReceipt: () => void;
  onDuplicate: () => void;
  onQuickReturn?: () => void;
  onIssueCredit: () => void;
  onOffsetCredit?: () => void;
  onVoid: (target: VoidDocumentTarget) => void;
}

export function SalesInvoiceRowActions({
  invoice,
  defaultTpl,
  showVoidBadge = false,
  onPrint,
  onRecordReceipt,
  onDuplicate,
  onQuickReturn,
  onIssueCredit,
  onOffsetCredit,
  onVoid,
}: SalesInvoiceRowActionsProps) {
  const review = useReviewMode();
  const { t } = useTranslation(['sales', 'common']);
  const isInvoice = invoice.docType === 'SI';
  const canVoid = !review && isInvoice && invoice.status === 'approved' && invoice.paid === 0 && invoice.credited === 0;
  const canRecordReceipt = !review && isInvoice && invoice.status !== 'voided' && invoice.balanceDue > 0;
  const canIssueCredit = !review && isInvoice && invoice.status !== 'voided' && invoice.status !== 'draft';
  const canOffsetCredit = !review && invoice.docType === 'SC' && invoice.status !== 'voided' && invoice.total - invoice.credited > 0.005;
  const groups: RowActionGroup[] = [
    [{ label: t('common:actions.print'), icon: <Printer />, onClick: () => onPrint(defaultTpl) }],
    PRINT_OPTIONS.map((opt) => ({ label: t(opt.labelKey), icon: <FileText />, onClick: () => onPrint(opt.tpl, true) })),
    [
      !review && isInvoice && { label: t('rowActions.duplicate'), icon: <Copy />, onClick: onDuplicate },
      canRecordReceipt && { label: t('invoices.recordReceipt'), icon: <Receipt />, onClick: onRecordReceipt },
      canIssueCredit && onQuickReturn && { label: t('invoices.returnClaim'), icon: <RotateCcw />, onClick: onQuickReturn },
      canIssueCredit && { label: t('rowActions.issueCredit'), icon: <FileMinus />, onClick: onIssueCredit },
      canOffsetCredit && onOffsetCredit && { label: t('rowActions.applyCredit'), icon: <Undo2 />, onClick: onOffsetCredit },
    ],
    [
      canVoid && {
        label: t('rowActions.voidInvoice'),
        icon: <Ban />,
        danger: true,
        onClick: () =>
          onVoid({
            title: t('rowActions.voidTitle', { number: invoice.invoiceNumber }),
            endpoint: `/api/sales/invoices/${encodeURIComponent(invoice.id)}/void`,
            voucherNo: invoice.invoiceNumber,
            defaultDate: invoice.invoiceDate,
          }),
      },
    ],
  ];

  return (
    <TableActionsCell>
      <div className="inline-flex items-center justify-end gap-1.5">
        {showVoidBadge && <StatusBadge status="voided" />}
        <RowActionMenu groups={groups} />
      </div>
    </TableActionsCell>
  );
}
