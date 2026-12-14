import { ChevronDown, ChevronRight } from 'lucide-react';
import { CURRENCIES_148 } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { formatPurchaseAmount } from './supplier-bill-rows';
import { Combobox } from '../../components/ui/combobox';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import type { PurchasesOverviewDto } from './purchases.types';
import type { BillEntry } from './use-bill-entry';

const BILL_CURRENCY_OPTIONS = CURRENCIES_148.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }));

export interface NewSupplierBillHeaderFieldsProps {
  entry: BillEntry;
  suppliers: PurchasesOverviewDto['suppliers'];
  currencyPrefix: string;
  fxEnabled: boolean;
  onCreateSupplier: (query: string) => void;
}

export function NewSupplierBillHeaderFields({ entry, suppliers, currencyPrefix, fxEnabled, onCreateSupplier }: NewSupplierBillHeaderFieldsProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const { payload: { supplierId, sourcePoId, hdr, fxFields }, setHdr, setFxFields, moreOpen, allowOverbilling } = entry;
  const { currencyCode, exchangeRate, shipmentRef } = fxFields;
  const isForeign = Boolean(currencyCode) && currencyCode !== 'PKR';
  const patchHdr = (patch: Partial<typeof hdr>) => setHdr((h) => ({ ...h, ...patch }));

  return (
    <div className="grid grid-cols-1 gap-4 rounded-lg bg-ui-bg-base shadow-elevation-card-rest p-5 md:grid-cols-3">
      <Combobox
        label={t('common:fields.supplier')} value={supplierId} placeholder={t('newBill.searchSupplier')}
        options={suppliers.map((s) => ({ value: s.id, label: s.businessName, description: s.accountNumber, keywords: `${s.accountNumber} ${s.phone ?? ''}` }))}
        createLabel={t('newBill.addSupplier')} onCreate={onCreateSupplier} onChange={entry.selectSupplier}
      />
      <Input type="date" label={t('newBill.billDate')} value={hdr.billDate} onChange={(e) => patchHdr({ billDate: e.target.value })} required />
      <Input label={t('newBill.notes')} placeholder={t('newBill.notesPlaceholder')} value={hdr.notes} onChange={(e) => patchHdr({ notes: e.target.value })} />
      {fxEnabled && (
        <>
          <Select searchable label="Bill Currency" value={currencyCode} options={BILL_CURRENCY_OPTIONS} onChange={entry.handleCurrencyChange} />
          <Input
            label={isForeign ? `Exchange Rate (1 ${currencyCode} = PKR)` : 'Exchange Rate'} placeholder={isForeign ? 'e.g. 280.00 (optional if saved)' : '1.000000'}
            value={isForeign ? exchangeRate : '1'} disabled={!isForeign} onChange={(e) => setFxFields((f) => ({ ...f, exchangeRate: e.target.value }))} isMono
          />
          <Input
            label="Shipment / Container Ref" placeholder="e.g. SHP-2026-01" value={shipmentRef}
            onChange={(e) => setFxFields((f) => ({ ...f, shipmentRef: e.target.value }))} isMono
          />
        </>
      )}
      <div className="md:col-span-3">
        <button
          type="button" onClick={() => entry.setMoreOpen((v) => !v)} aria-expanded={moreOpen}
          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-ui-fg-subtle hover:text-ui-fg-base"
        >
          {moreOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4 rtl:rotate-180" />}
          {t('newBill.moreOptions')}
        </button>
      </div>
      {moreOpen && (
        <>
          <Select
            searchable label={t('newBill.linkedPo')} placeholder={t('newBill.searchPo')} value={sourcePoId}
            options={[{ value: '', label: t('newBill.directBill') }, ...entry.openPos.map((po) => ({ value: po.id, label: `${po.poNumber} · ${formatPurchaseAmount(po.total, po.currencyCode, currencyPrefix)}` }))]}
            onChange={entry.handleSelectPo}
          />
          <Input type="date" label={t('newBill.dueDate')} value={hdr.dueDate} onChange={(e) => patchHdr({ dueDate: e.target.value })} />
          <Input label={t('newBill.supplierInvoice')} placeholder={t('newBill.refPlaceholder')} value={hdr.reference} onChange={(e) => patchHdr({ reference: e.target.value })} />
          {sourcePoId && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-amber-700 md:col-span-3 dark:text-amber-300">
              <input type="checkbox" checked={allowOverbilling} onChange={(e) => entry.setAllowOverbilling(e.target.checked)} className="size-4 accent-emerald-600" />
              <span>{t('newBill.overbilling')}</span>
            </label>
          )}
        </>
      )}
    </div>
  );
}
