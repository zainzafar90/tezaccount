import { RowAction } from '../../components/ui/action-menu';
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
}

const DOCUMENT_PATHS = {
  salesOrderTemplate: 'sales/orders',
  purchaseOrderTemplate: 'purchases/orders',
  dispatchTemplate: 'sales/dispatches',
  journalTemplate: 'accounting/journals',
};

const PAPER_TYPES = { salesOrderTemplate: 'SO', purchaseOrderTemplate: 'PO', dispatchTemplate: 'GDNSO', journalTemplate: undefined } as const;

function DocumentPreview({ template, id, number, onClose }: PrintTarget & { onClose: () => void }) {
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

export function useDocumentPrint() {
  const { t } = useTranslation('common');
  const [target, setTarget] = useState<PrintTarget>();

  return {
    action: (template: PrintTarget['template'], id: string, number: string) => (
      <RowAction aria-label={t('actions.print') + ' ' + number} onClick={() => setTarget({ template, id, number })}>
        <Printer className="size-3.5" />
        {t('actions.print')}
      </RowAction>
    ),
    preview: target && <DocumentPreview {...target} onClose={() => setTarget(undefined)} />,
  };
}

export function DocumentPrintButton(target: PrintTarget) {
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button size="xs" aria-label={t('actions.print') + ' ' + target.number} onClick={() => setOpen(true)}>
        <Printer className="size-3.5" />
        {t('actions.print')}
      </Button>
      {open && <DocumentPreview {...target} onClose={() => setOpen(false)} />}
    </>
  );
}
