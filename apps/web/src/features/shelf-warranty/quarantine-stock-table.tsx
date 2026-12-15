import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { todayPktIsoDate } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { AsyncEntityCombobox } from '../../components/ui/async-entity-combobox';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import type { SearchPartyHit } from '../masters/masters-search.api';
import type { RmaOutcome, SettleQuarantineLotPayload, ShelfWarrantyLotItem } from './shelf-warranty.api';

export interface RmaSettleActionsProps {
  serialNumber?: string | null;
  supplierId?: string | null;
  isSettling: boolean;
  children?: ReactNode;
  onSettle: (outcome: RmaOutcome, picked: { supplierId?: string; replacementSerial?: string }) => void;
}

export interface QuarantineStockTableProps {
  lots: ShelfWarrantyLotItem[];
  today?: string;
  isSettling: boolean;
  onSettleLot: (payload: SettleQuarantineLotPayload) => void;
}

const mapSupplierOption = (s: SearchPartyHit) => ({ value: s.id, label: s.businessName, description: s.accountNumber });

export function RmaSettleActions({ serialNumber, supplierId, isSettling, children, onSettle }: RmaSettleActionsProps) {
  const { t } = useTranslation('warranty');
  const [serial, setSerial] = useState('');
  const [pickedSupplierId, setPickedSupplierId] = useState('');
  const hasSupplier = Boolean(supplierId || pickedSupplierId);

  function settle(outcome: RmaOutcome) {
    const replacementSerial = outcome === 'supplier_replacement' ? serial.trim() || undefined : undefined;

    onSettle(outcome, { supplierId: pickedSupplierId || undefined, replacementSerial });
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      {children}
      {!supplierId && (
        <div className="w-full sm:w-48">
          <AsyncEntityCombobox<SearchPartyHit>
            entityType="suppliers" value={pickedSupplierId} placeholder={t('rma.pickSupplier')}
            mapOption={mapSupplierOption} onSelect={setPickedSupplierId}
          />
        </div>
      )}
      {serialNumber && <Input label={t('rma.serial')} value={serial} maxLength={120} onChange={event => setSerial(event.target.value)} />}
      <Button variant="primary" size="sm" disabled={isSettling || Boolean(serialNumber && !serial.trim())} onClick={() => settle('supplier_replacement')}>
        {t('rma.replaced')}
      </Button>
      <Button
        variant="outline" size="sm" disabled={isSettling || !hasSupplier} title={!hasSupplier ? t('rma.pickSupplierFirst') : undefined}
        onClick={() => settle('supplier_credit')}
      >
        {t('rma.creditNote')}
      </Button>
      <Button variant="dangerOutline" size="sm" disabled={isSettling} onClick={() => settle('written_off')}>
        {t('rma.writeOff')}
      </Button>
    </div>
  );
}

export function QuarantineStockTable({ lots, today, isSettling, onSettleLot }: QuarantineStockTableProps) {
  const { t } = useTranslation('warranty');
  const { currencyPrefix } = useLocale();

  return (
    <Container>
      <ContainerHeader title={t('quarantine.heading', { count: lots.length })} subtitle={t('quarantine.subtitle')} />
      {lots.length === 0 && <p className="px-6 py-6 text-center text-sm text-ui-fg-muted">{t('quarantine.empty')}</p>}
      {lots.map((lot) => (
        <div key={lot.id} className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 text-sm sm:px-6">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-num font-medium text-ui-fg-base">{lot.lotCode}{lot.serialNumber && ' · ' + lot.serialNumber}</span>
              <span className="text-ui-fg-base">{lot.productName}</span>
              <Badge color="amber">{t('lots.units', { count: lot.qtyRemaining })}</Badge>
              {lot.supplierId ? (
                <span className="text-ui-fg-subtle">{lot.supplierName}</span>
              ) : (
                <Badge color="rose">{t('rma.unassignedSupplier')}</Badge>
              )}
            </div>
            <p className="text-ui-fg-subtle">
              {lot.warehouseName ?? lot.businessUnitName} · {t('quarantine.sourceDoc', { doc: lot.sourceDocNumber ?? lot.sourceDocType ?? '—' })} · <DateText value={lot.receivedDate} />
              {lot.stockValue > 0 && (
                <> · <span className="font-mono-num" dir="ltr">{formatDisplayCurrency(lot.stockValue, currencyPrefix)}</span></>
              )}
            </p>
          </div>

          {lot.linkedClaimOpen ? (
            <Badge color="sky">{t('quarantine.linkedClaimHint', { claimNumber: lot.linkedClaimNumber ?? '' })}</Badge>
          ) : (
            <RmaSettleActions
              serialNumber={lot.serialNumber} supplierId={lot.supplierId} isSettling={isSettling}
              onSettle={(outcome, picked) => onSettleLot({
                lotId: lot.id,
                replacementSerial: picked.replacementSerial,
                settledDate: today ?? todayPktIsoDate(),
                outcome,
                supplierId: picked.supplierId,
              })}
            />
          )}
        </div>
      ))}
    </Container>
  );
}
