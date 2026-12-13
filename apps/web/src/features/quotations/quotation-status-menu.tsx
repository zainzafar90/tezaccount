import { RowAction } from '../../components/ui/action-menu';
import { useTranslation } from 'react-i18next';
import type { QuotationListRow } from './quotations.api';

export interface QuotationStatusMenuProps {
  row: QuotationListRow;
  busy?: boolean;
  onApprove: () => void;
  onConvert: () => void;
  onReject: () => void;
  onReopen: () => void;
  onPrintInvoice: (invoiceId: string) => void;
}

export function QuotationStatusMenu({
  row, busy = false, onApprove, onConvert, onReject, onReopen, onPrintInvoice,
}: QuotationStatusMenuProps) {
  const { t } = useTranslation('sales');

  return (
    <>
      {row.status === 'invoiced' && row.convertedInvoiceId && (
        <RowAction onClick={() => onPrintInvoice(row.convertedInvoiceId ?? '')}>
          {t('quotations.actions.printInvoice')} {row.convertedInvoiceNumber}
        </RowAction>
      )}
      {(row.status === 'in_progress' || row.status === 'accepted') && (
        <>
          <RowAction disabled={busy} onClick={onApprove}>{t('quotations.actions.approveToInvoice')}</RowAction>
          <RowAction disabled={busy} onClick={onConvert}>{t('pipeline.convertToOrder')}</RowAction>
        </>
      )}
      {row.status === 'in_progress' && <RowAction danger disabled={busy} onClick={onReject}>{t('quotations.actions.reject')}</RowAction>}
      {row.status === 'rejected' && <RowAction disabled={busy} onClick={onReopen}>{t('quotations.actions.reopen')}</RowAction>}
    </>
  );
}
