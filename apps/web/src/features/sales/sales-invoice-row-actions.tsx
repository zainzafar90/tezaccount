import { ActionMenu, RowAction } from '../../components/ui/action-menu';
import { useReviewMode } from '../../app/review-mode';
import { Printer } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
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
  const canVoid = !review && invoice.docType === 'SI' && invoice.status === 'approved' && invoice.paid === 0 && invoice.credited === 0;
  const canRecordReceipt = !review && invoice.docType === 'SI' && invoice.status !== 'voided' && invoice.balanceDue > 0;
  const canIssueCredit = !review && invoice.docType === 'SI' && invoice.status !== 'voided' && invoice.status !== 'draft';
  const canOffsetCredit = !review && invoice.docType === 'SC' && invoice.status !== 'voided' && invoice.total - invoice.credited > 0.005;

  return (
    <td className="px-4 py-3 text-end">
      <ActionMenu>
        <RowAction onClick={() => onPrint(defaultTpl)}>
          <Printer className="size-3" /> {t('common:actions.print')}
        </RowAction>
        {PRINT_OPTIONS.map(opt => (
          <RowAction key={opt.tpl} onClick={() => onPrint(opt.tpl, true)}>{t(opt.labelKey)}</RowAction>
        ))}
        {!review && invoice.docType === 'SI' && <RowAction onClick={onDuplicate}>{t('rowActions.duplicate')}</RowAction>}
        {canRecordReceipt && <RowAction onClick={onRecordReceipt}>{t('invoices.recordReceipt')}</RowAction>}
        {canIssueCredit && onQuickReturn && <RowAction onClick={onQuickReturn}>{t('invoices.returnClaim')}</RowAction>}
        {canIssueCredit && <RowAction onClick={onIssueCredit}>{t('rowActions.issueCredit')}</RowAction>}
        {canOffsetCredit && onOffsetCredit && <RowAction onClick={onOffsetCredit}>{t('rowActions.applyCredit')}</RowAction>}
        {canVoid && (
          <RowAction danger onClick={() => onVoid({
            title: t('rowActions.voidTitle', { number: invoice.invoiceNumber }),
            endpoint: `/api/sales/invoices/${encodeURIComponent(invoice.id)}/void`,
            voucherNo: invoice.invoiceNumber,
            defaultDate: invoice.invoiceDate,
          })}>{t('rowActions.voidInvoice')}</RowAction>
        )}
      </ActionMenu>
    </td>
  );
}
