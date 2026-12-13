import { forwardRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { todayPktIsoDate } from '../../app/format-date';
import { AsyncEntityCombobox } from '../../components/ui/async-entity-combobox';
import { Badge, StatusDot, type BadgeColor } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import type { SearchPartyHit } from '../masters/masters-search.api';
import { stockLotLabel } from '../sales/stock-lot-label';
import type { SettleRmaPayload } from './shelf-warranty.api';
import type { ShelfWarrantyClaimItem } from './shelf-warranty.types';

export interface SupplierRmaClaimRowProps {
  claim: ShelfWarrantyClaimItem;
  today?: string;
  highlighted: boolean;
  isSettling: boolean;
  onSettleRma: (payload: SettleRmaPayload) => void;
}

const RMA_STATUS: Record<string, { key: ParseKeys<'warranty'>; color: BadgeColor }> = {
  open_with_supplier: { key: 'rma.status.openWithSupplier', color: 'amber' },
  unrecoverable: { key: 'rma.status.unrecoverable', color: 'rose' },
  supplier_replacement: { key: 'rma.status.supplierReplacement', color: 'emerald' },
  supplier_credit: { key: 'rma.status.supplierCredit', color: 'emerald' },
  written_off: { key: 'rma.status.writtenOff', color: 'zinc' },
  not_required: { key: 'rma.status.notRequired', color: 'zinc' },
  needs_review: { key: 'rma.status.needsReview', color: 'amber' },
  customer_logged: { key: 'rma.status.customerLogged', color: 'sky' },
};

const mapSupplierOption = (s: SearchPartyHit) => ({
  value: s.id,
  label: s.businessName,
  description: s.accountNumber,
});

export const SupplierRmaClaimRow = forwardRef<HTMLDivElement, SupplierRmaClaimRowProps>(function SupplierRmaClaimRow(
  { claim, today, highlighted, isSettling, onSettleRma },
  ref
) {
  const { t } = useTranslation(['warranty', 'common']);
  const [serial, setSerial] = useState('');
  const [notes, setNotes] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const status = RMA_STATUS[claim.supplierRmaStatus];
  const settle = (outcome: SettleRmaPayload['outcome'], replacementSerial?: string) => onSettleRma({
    claimId: claim.id,
    settledDate: today ?? todayPktIsoDate(),
    supplierId: supplierId || undefined,
    notes: notes.trim() || undefined,
    outcome,
    replacementSerial,
  });
  const hasSupplier = Boolean(claim.supplierId || supplierId);
  const isOpen = claim.supplierRmaStatus === 'open_with_supplier';
  const isClosed = !isOpen && !['needs_review', 'customer_logged'].includes(claim.supplierRmaStatus);

  return (
    <div
      ref={ref}
      role="group"
      aria-label={claim.claimNumber}
      aria-current={highlighted || undefined}
      className={cn(
        'flex scroll-mt-24 flex-wrap items-center justify-between gap-4 px-4 py-4 text-sm sm:px-6',
        highlighted && 'bg-ui-bg-highlight shadow-[inset_3px_0_0_0_var(--color-emerald-600)]'
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-mono-num font-medium text-ui-fg-base">{claim.claimNumber}</span>
          <StatusDot color={status?.color ?? 'zinc'}>{status ? t(status.key) : claim.supplierRmaStatus.replace(/_/g, ' ')}</StatusDot>
          {!claim.supplierName && <Badge color="rose">{t('rma.unassignedSupplier')}</Badge>}
        </div>
        <p className="text-ui-fg-base">
          {claim.productName} ({claim.businessUnitName}) · {t('lots.units', { count: claim.qty })}
          {claim.supplierName && <span className="text-ui-fg-subtle"> · {claim.supplierName}</span>}
        </p>
        <p className="text-ui-fg-subtle">
          <DateText value={claim.claimDate} />
          {claim.customerName && <> · {t('rma.customerMeta', { customer: claim.customerName })}</>}
          {claim.sourceInvoiceNumber && <> · {t('rma.invoiceMeta', { invoice: claim.sourceInvoiceNumber })}</>}
          {claim.eligibilitySummary && <> · {claim.eligibilitySummary}</>}
        </p>
        {(claim.lotCode || claim.serialNumber) && (
          <p className="break-words text-ui-fg-subtle">
            {t('rma.original', { lot: stockLotLabel({ lotCode: claim.lotCode ?? '', serialNumber: claim.serialNumber }) })}
          </p>
        )}
        {claim.replacementLots?.map(lot => (
          <p key={lot.lotId} className="break-words font-medium text-emerald-700 dark:text-emerald-400">
            {t('rma.issued', { lot: stockLotLabel(lot), qty: lot.qty })}
          </p>
        ))}
        {claim.notes && claim.notes !== claim.reason && <p className="text-ui-fg-subtle">{claim.notes}</p>}
      </div>

      {isOpen && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-full sm:w-48">
            <Input aria-label={t('common:fields.notes')} placeholder={t('common:fields.notes')} value={notes} maxLength={500}
              onChange={(event) => setNotes(event.target.value)} />
          </div>
          {!claim.supplierId && (
            <div className="w-full sm:w-48">
              <AsyncEntityCombobox<SearchPartyHit>
                entityType="suppliers"
                value={supplierId}
                placeholder={t('rma.pickSupplier')}
                mapOption={mapSupplierOption}
                onSelect={setSupplierId}
              />
            </div>
          )}
          {claim.serialNumber && (
            <Input label={t('rma.serial')} value={serial} maxLength={120} onChange={event => setSerial(event.target.value)} />
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={isSettling || Boolean(claim.serialNumber && !serial.trim())}
            onClick={() => settle('supplier_replacement', serial.trim() || undefined)}
          >
            {t('rma.replaced')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={isSettling || !hasSupplier}
            title={!hasSupplier ? t('rma.pickSupplierFirst') : undefined}
            onClick={() => settle('supplier_credit')}
          >
            {t('rma.creditNote')}
          </Button>
          <Button variant="dangerOutline" size="sm" disabled={isSettling} onClick={() => settle('written_off')}>
            {t('rma.writeOff')}
          </Button>
        </div>
      )}
      {isClosed && (
        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" /> {t('rma.closed')}
        </span>
      )}
    </div>
  );
});
