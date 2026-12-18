import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { todayPktIsoDate } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { AsyncEntityCombobox } from '../../components/ui/async-entity-combobox';
import { Button } from '../../components/ui/button';
import type { ComboboxOption } from '../../components/ui/combobox';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { usePostingForm } from '../../components/ui/use-posting-form';
import type { SearchPartyHit, SearchProductHit } from '../masters/masters-search.api';
import { useBatchInvoicesMutation } from './sales-register.queries';

interface BatchRow {
  key: string;
  customerId: string;
  productId: string;
  defaultPrice: number | null;
  qty: string;
  unitPrice: string;
}

export interface BatchInvoiceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const mapCustomerOption = (c: SearchPartyHit): ComboboxOption => ({
  value: c.id,
  label: c.businessName,
  description: c.accountNumber,
});

const mapProductOption = (p: SearchProductHit): ComboboxOption => ({
  value: p.id,
  label: `${p.code} · ${p.name}`,
  description: p.sku ?? undefined,
});

export function BatchInvoiceDrawer({ isOpen, onClose }: BatchInvoiceDrawerProps) {
  const { t } = useTranslation(['sales', 'common']);
  const { currencyPrefix } = useLocale();
  const [invoiceDate, setInvoiceDate] = useState(() => todayPktIsoDate());
  const [rows, setRows] = useState<BatchRow[]>([
    { key: 'b-1', customerId: '', productId: '', defaultPrice: null, qty: '1', unitPrice: '' },
  ]);
  const batchMut = useBatchInvoicesMutation();
  const idemKeyRef = useRef(crypto.randomUUID());

  function addRow() {
    setRows((prev) => [
      ...prev,
      { key: `b-${Date.now()}-${prev.length}`, customerId: '', productId: '', defaultPrice: null, qty: '1', unitPrice: '' },
    ]);
  }

  function updateRow(idx: number, patch: Partial<BatchRow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  async function handlePost() {
    const touched = rows.filter((r) => r.customerId || r.productId);
    const valid = touched.filter((r) => r.customerId && r.productId && Number(r.qty) > 0);

    if (valid.length === 0 || valid.length !== touched.length) {
      toast.error(t(touched.length === 0 ? 'batch.toast.addRow' : 'batch.toast.finishRows'));

      return;
    }

    try {
      const res = await batchMut.mutateAsync({
        idempotencyKey: idemKeyRef.current,
        invoices: valid.map((r) => ({
          customerId: r.customerId,
          invoiceDate,
          lines: [
            {
              productId: r.productId,
              qty: Number(r.qty),
              unitPriceMajor: r.unitPrice.trim() || undefined,
              taxRatePct: 0,
            },
          ],
        })),
      });

      idemKeyRef.current = crypto.randomUUID();
      toast.success(t('batch.toast.posted', { count: res.count }));
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  const { formProps, postButtonProps } = usePostingForm(() => handlePost());

  return (
    <SheetDialog
      isOpen={isOpen}
      title={t('invoices.menu.batchInvoices')}
      subtitle={t('batch.subtitle')}
      size="2xl"
      onClose={onClose}
    >
      <form {...formProps} className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-48">
            <Input type="date" label={t('header.invoiceDate')} value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} required />
          </div>
          <Button type="button" size="xs" variant="outline" onClick={addRow}>
            <Plus className="size-3.5" /> {t('batch.addRow')}
          </Button>
        </div>

        <div className="space-y-2.5">
          {rows.map((row, idx) => {
            const effRate = row.unitPrice.trim() ? Number(row.unitPrice) : (row.defaultPrice ?? 0);
            const rowTotal = (Number(row.qty) || 0) * (Number.isFinite(effRate) ? effRate : 0);

            return (
              <div key={row.key} className="grid grid-cols-1 items-end gap-2.5 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_4.75rem_6.5rem_2.25rem]">
                <div>
                  <AsyncEntityCombobox<SearchPartyHit>
                    entityType="customers"
                    clearable
                    label={idx === 0 ? t('common:fields.customer') : undefined}
                    placeholder={t('header.customerPlaceholder')}
                    value={row.customerId}
                    mapOption={mapCustomerOption}
                    onSelect={(val) => updateRow(idx, { customerId: val })}
                  />
                </div>
                <div>
                  <AsyncEntityCombobox<SearchProductHit>
                    entityType="products"
                    clearable
                    label={idx === 0 ? t('common:fields.product') : undefined}
                    placeholder={t('lines.productPlaceholder')}
                    value={row.productId}
                    mapOption={mapProductOption}
                    onSelect={(val, item) => updateRow(idx, { productId: val, defaultPrice: item ? item.salePrice : null })}
                  />
                </div>
                <div>
                  <Input label={idx === 0 ? t('lines.columns.qty') : undefined} type="number" min="1" step="1" inputMode="numeric" value={row.qty} onChange={(e) => updateRow(idx, { qty: e.target.value })} isMono required />
                </div>
                <div>
                  <Input label={idx === 0 ? t('common:fields.rate') : undefined} value={row.unitPrice} onChange={(e) => updateRow(idx, { unitPrice: e.target.value })} placeholder={row.defaultPrice !== null ? String(row.defaultPrice) : t('lines.auto')} isMono />
                </div>
                <div className="flex h-10 items-center justify-between gap-2 sm:h-8 sm:justify-end">
                  <span className="font-mono-num text-xs font-semibold text-ui-fg-subtle sm:hidden">{formatDisplayCurrency(rowTotal, currencyPrefix)}</span>
                  {rows.length > 1 && (
                    <Button type="button" size="xs" variant="ghost" aria-label={t('batch.removeRow')} onClick={() => setRows((p) => p.filter((_, i) => i !== idx))}>
                      <Trash2 className="size-3.5 text-rose-500" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button {...postButtonProps} variant="primary" disabled={batchMut.isPending}>
            {batchMut.isPending ? t('common:states.posting') : t('batch.postInvoices', { count: rows.length })}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
