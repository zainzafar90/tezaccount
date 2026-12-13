import { ArrowRight, CheckCircle2, FileCheck2, Printer, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';

export interface QuotationWorkbenchActionsProps {
  docType: 'SQ' | 'SO';
  requestApproval: boolean;
  isEditable: boolean;
  hasPendingCreate?: boolean;
  hasPendingApproval?: boolean;
  isBusy: boolean;
  quoteId?: string;
  convertedInvoiceId?: string | null;
  status?: string;
  postButtonProps?: { type: 'submit'; name: 'post' };
  onCancel: () => void;
  onSaveAndClose: () => void;
  onSaveAndPrint: () => void;
  onApproveAndPost: () => void;
  onReopen?: () => void;
  onViewConvertedInvoice?: (invoiceId: string) => void;
}

export function QuotationWorkbenchActions({
  docType, requestApproval, isEditable, hasPendingCreate = false, hasPendingApproval = false, isBusy, quoteId, convertedInvoiceId, status, postButtonProps,
  onCancel, onSaveAndClose, onSaveAndPrint, onApproveAndPost, onReopen, onViewConvertedInvoice,
}: QuotationWorkbenchActionsProps) {
  const { t } = useTranslation(['sales', 'common']);

  return (
    <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-2 ui-card bg-[var(--ui-bg-base)]/95 px-4 py-3 backdrop-blur-sm">
      <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={isBusy}>
        {t('common:actions.cancel')}
      </Button>

      <div className="flex flex-wrap items-center gap-2">
        {docType === 'SQ' && !hasPendingApproval && !hasPendingCreate && (
          <Button type="button" size="sm" variant="outline" onClick={onSaveAndPrint} disabled={isBusy}>
            <Printer className="size-3.5" /> {isEditable ? t('quotations.actions.saveAndPrint') : t('common:actions.print')}
          </Button>
        )}

        {(isEditable || hasPendingCreate) && (
          <Button
            type={postButtonProps?.type ?? 'button'}
            name={postButtonProps?.name}
            size="sm"
            variant={docType === 'SO' ? 'primary' : 'outline'}
            onClick={postButtonProps ? undefined : onSaveAndClose}
            disabled={isBusy}
          >
            <Save className="size-3.5" /> {docType === 'SO' ? t('quotations.actions.saveOrder') : t('quotations.actions.saveAndClose')}
          </Button>
        )}

        {docType === 'SQ' && !requestApproval && (isEditable || hasPendingApproval) && (
          <Button type="button" size="sm" variant="primary" onClick={onApproveAndPost} disabled={isBusy}>
            <FileCheck2 className="size-3.5" /> {t('quotations.actions.approveAndPost')}
          </Button>
        )}

        {quoteId && status === 'rejected' && onReopen && (
          <Button type="button" size="sm" variant="primary" onClick={onReopen} disabled={isBusy}>
            <ArrowRight className="size-3.5" /> {t('quotations.actions.reopen')}
          </Button>
        )}

        {convertedInvoiceId && onViewConvertedInvoice && (
          <Button type="button" size="sm" variant="primary" onClick={() => onViewConvertedInvoice(convertedInvoiceId)}>
            <CheckCircle2 className="size-3.5" /> {t('quotations.actions.printInvoice')}
          </Button>
        )}
      </div>
    </div>
  );
}
