import { useState } from 'react';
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
import type { RmaOutcome, SettleQuarantineLotPayload } from './shelf-warranty.api';
import type { ShelfWarrantyLotItem } from './shelf-warranty.types';

export interface QuarantineStockTableProps {
  lots: ShelfWarrantyLotItem[];
  today?: string;
  isSettling: boolean;
  onSettleLot: (payload: SettleQuarantineLotPayload) => void;
}

const mapSupplierOption = (s: SearchPartyHit) => ({
  value: s.id,
  label: s.businessName,
  description: s.accountNumber,
});

export function QuarantineStockTable({ lots, today, isSettling, onSettleLot }: QuarantineStockTableProps) {
  const { t } = useTranslation('warranty');
  const { currencyPrefix } = useLocale();
  const [serials, setSerials] = useState<Record<string, string>>({});
  const [supplierByLot, setSupplierByLot] = useState<Record<string, string>>({});

  function triggerSettle(lot: ShelfWarrantyLotItem, outcome: RmaOutcome) {
    const pickedSupplierId = supplierByLot[lot.id] || undefined;

    onSettleLot({
      lotId: lot.id,
      replacementSerial: outcome === 'supplier_replacement' ? serials[lot.id]?.trim() : undefined,
      settledDate: today ?? todayPktIsoDate(),
      outcome,
      supplierId: pickedSupplierId,
    });
  }

  return (
    <Container>
      <ContainerHeader title={t('quarantine.heading', { count: lots.length })} subtitle={t('quarantine.subtitle')} />
      {lots.length === 0 && <p className="px-6 py-6 text-center text-sm text-ui-fg-muted">{t('quarantine.empty')}</p>}
      {lots.map((lot) => {
        const hasSupplier = Boolean(lot.supplierId || supplierByLot[lot.id]);
        const sourceLabel = lot.sourceDocNumber ?? lot.sourceDocType ?? '—';

        return (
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
                {lot.warehouseName ?? lot.businessUnitName} · {t('quarantine.sourceDoc', { doc: sourceLabel })} · <DateText value={lot.receivedDate} />
                {lot.stockValue > 0 && (
                  <> · <span className="font-mono-num" dir="ltr">{formatDisplayCurrency(lot.stockValue, currencyPrefix)}</span></>
                )}
              </p>
            </div>

            {lot.linkedClaimOpen && (
              <Badge color="sky">{t('quarantine.linkedClaimHint', { claimNumber: lot.linkedClaimNumber ?? '' })}</Badge>
            )}
            {!lot.linkedClaimOpen && (
              <div className="flex flex-wrap items-end gap-2">
                {!lot.supplierId && (
                  <div className="w-full sm:w-48">
                    <AsyncEntityCombobox<SearchPartyHit>
                      entityType="suppliers"
                      value={supplierByLot[lot.id] ?? ''}
                      placeholder={t('rma.pickSupplier')}
                      mapOption={mapSupplierOption}
                      onSelect={(val) => setSupplierByLot((prev) => ({ ...prev, [lot.id]: val }))}
                    />
                  </div>
                )}
                {lot.serialNumber && (
                  <Input label={t('rma.serial')} value={serials[lot.id] ?? ''} maxLength={120}
                    onChange={event => setSerials({ ...serials, [lot.id]: event.target.value })} />
                )}
                <Button variant="primary" size="sm" disabled={isSettling || Boolean(lot.serialNumber && !serials[lot.id]?.trim())} onClick={() => triggerSettle(lot, 'supplier_replacement')}>
                  {t('rma.replaced')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isSettling || !hasSupplier}
                  title={!hasSupplier ? t('rma.pickSupplierFirst') : undefined}
                  onClick={() => triggerSettle(lot, 'supplier_credit')}
                >
                  {t('rma.creditNote')}
                </Button>
                <Button variant="dangerOutline" size="sm" disabled={isSettling} onClick={() => triggerSettle(lot, 'written_off')}>
                  {t('rma.writeOff')}
                </Button>
              </div>
            )}
          </div>
        );
      })}
    </Container>
  );
}
