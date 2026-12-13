import { useDocumentPrintLabels } from './document-print-labels';
import { Printer } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DocumentPreferences } from '@tezaccount/shared';
import { Button } from '../../components/ui/button';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { useSmartSettings } from './smart-settings.queries';

interface PrintTarget {
  template: keyof DocumentPreferences;
  id: string;
  number: string;
  iconOnly?: boolean;
}

const DOCUMENT_PATHS = {
  salesOrderTemplate: 'sales/orders',
  purchaseOrderTemplate: 'purchases/orders',
  dispatchTemplate: 'sales/dispatches',
  journalTemplate: 'accounting/journals',
};

const PAPER_TYPES = { salesOrderTemplate: 'SO', purchaseOrderTemplate: 'PO', dispatchTemplate: 'GDNSO', journalTemplate: undefined } as const;

function DocumentPreview({ template, id, number, onClose }: Omit<PrintTarget, 'iconOnly'> & { onClose: () => void }) {
  const labels = useDocumentPrintLabels();
  const settings = useSmartSettings();
  const url = '/api/' + DOCUMENT_PATHS[template] + '/' + encodeURIComponent(id) + '/pdf';

  return (
    <VoucherPdfModal
      isOpen
      title={labels[template] + ' · ' + number}
      filename={number}
      basePdfUrl={url}
      defaultTemplate={settings.data?.preferences[template]}
      documentType={PAPER_TYPES[template]}
      onClose={onClose}
    />
  );
}

export function DocumentPrintButton({ iconOnly = false, ...target }: PrintTarget) {
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const ariaLabel = t('actions.print') + ' ' + target.number;

  return (
    <>
      {iconOnly ? (
        <button
          type="button"
          aria-label={ariaLabel}
          title={ariaLabel}
          onClick={() => setOpen(true)}
          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
        >
          <Printer className="size-3.5" />
        </button>
      ) : (
        <Button size="xs" variant="outline" aria-label={ariaLabel} onClick={() => setOpen(true)}>
          <Printer className="size-3.5" />
          {t('actions.print')}
        </Button>
      )}
      {open && <DocumentPreview {...target} onClose={() => setOpen(false)} />}
    </>
  );
}
