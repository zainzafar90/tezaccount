import { ArrowLeft } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../app/format-currency';
import { buildDocShareUrl } from '../../app/whatsapp-share';
import { Badge, type BadgeColor } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { SectionHeader } from '../../components/ui/section-header';
import type { SearchPartyHit, SearchProductHit } from '../masters/masters-search.api';
import { partyHitFromCreated, productHitFromCreated } from '../masters/quick-create-hits';
import { QuickCreatePartyDialog } from '../masters/quick-create-party-dialog';
import { QuickCreateProductDialog } from '../masters/quick-create-product-dialog';
import { InvoicePrintModal, type PrintTemplateKind } from './invoice-print-modal';
import { PostSaveSheet } from './post-save-sheet';

const FBR_PILL: Record<string, { labelKey: ParseKeys<'sales'>; color: BadgeColor }> = {
  sandbox: { labelKey: 'newInvoice.fbr.sandbox', color: 'amber' },
  live: { labelKey: 'newInvoice.fbr.live', color: 'emerald' },
};

export interface PostedInvoice {
  id: string;
  number: string;
  total: number;
  partyName: string;
  phone: string;
}

export interface NewSalesInvoiceHeaderProps {
  isDuplicate: boolean;
  fiscalMode: string;
  isPosting: boolean;
  canPost: boolean;
  onBack: () => void;
  onSaveAndNew: () => void;
}

export function NewSalesInvoiceHeader({ isDuplicate, fiscalMode, isPosting, canPost, onBack, onSaveAndNew }: NewSalesInvoiceHeaderProps) {
  const { t } = useTranslation(['sales', 'common']);
  const fbrPill = FBR_PILL[fiscalMode];

  return (
    <SectionHeader
      title={isDuplicate ? t('newInvoice.titleDuplicate') : t('newInvoice.title')}
      subtitle={t('newInvoice.subtitle')}
      badge={fbrPill ? <Badge color={fbrPill.color}>{t(fbrPill.labelKey)}</Badge> : undefined}
      actions={(
        <div className="flex items-center gap-2">
          <Button type="button" size="xs" variant="outline" onClick={onBack}>
            <ArrowLeft className="size-3.5 rtl:rotate-180" /> {t('newInvoice.backToInvoices')}
          </Button>
          <Button type="button" size="xs" variant="outline" disabled={isPosting || !canPost} onClick={onSaveAndNew}>
            {t('newInvoice.saveAndNew')}
          </Button>
          <Button type="submit" name="post" size="xs" variant="primary" disabled={isPosting || !canPost}>
            {isPosting ? t('common:states.posting') : t('newInvoice.postInvoice')}
          </Button>
        </div>
      )}
    />
  );
}

export interface InvoiceQuickCreateProps {
  customerName: string | null;
  productTarget: { idx: number; name: string } | null;
  businessUnits: Array<{ id: string; name: string }>;
  onCloseCustomer: () => void;
  onCloseProduct: () => void;
  onCustomerCreated: (id: string, hit: SearchPartyHit) => void;
  onProductCreated: (idx: number, hit: SearchProductHit, label: string) => void;
}

export function InvoiceQuickCreate(props: InvoiceQuickCreateProps) {
  return (
    <>
      <QuickCreatePartyDialog
        kind="customer" open={props.customerName !== null} initialName={props.customerName ?? ''}
        onClose={props.onCloseCustomer} onCreated={(party) => props.onCustomerCreated(party.id, partyHitFromCreated(party))}
      />
      <QuickCreateProductDialog
        open={props.productTarget !== null} initialName={props.productTarget?.name ?? ''} businessUnits={props.businessUnits}
        onClose={props.onCloseProduct}
        onCreated={(product) => props.onProductCreated(props.productTarget?.idx ?? 0, productHitFromCreated(product), `${product.code} · ${product.name}`)}
      />
    </>
  );
}

export interface InvoicePostSaveProps {
  posted: PostedInvoice | null;
  currencyPrefix: string;
  template: PrintTemplateKind;
  onNew: () => void;
  onClose: () => void;
}

export function InvoicePostSave({ posted, currencyPrefix, template, onNew, onClose }: InvoicePostSaveProps) {
  const { t } = useTranslation('sales');
  const [printOpen, setPrintOpen] = useState(false);

  return (
    <>
      <PostSaveSheet
        open={Boolean(posted) && !printOpen}
        title={t('postSave.invoiceTitle')}
        documentNumber={posted?.number ?? ''}
        whatsappUrl={posted ? buildDocShareUrl({
          heading: t('postSave.invoiceShare', { number: posted.number }),
          partyName: posted.partyName,
          total: formatCurrency(posted.total, currencyPrefix),
          phone: posted.phone,
        }) : ''}
        onPrint={() => setPrintOpen(true)}
        onNew={onNew}
        onClose={onClose}
      />
      <InvoicePrintModal invoiceId={printOpen && posted ? posted.id : null} initialTemplate={template} onClose={() => setPrintOpen(false)} />
    </>
  );
}
