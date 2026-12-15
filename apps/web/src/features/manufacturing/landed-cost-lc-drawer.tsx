import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { LandedCostDrawer } from './landed-cost-drawer';
import type { ManufacturingOverviewDto } from './manufacturing.api';
import { useManufacturingMutations } from './manufacturing.queries';

export type ImportDrawerKind = 'landed' | 'lc';

export function LandedCostLcDrawer({ kind, data, onClose }: { kind: ImportDrawerKind | null; data: ManufacturingOverviewDto; onClose: () => void }) {
  const { t } = useTranslation(['manufacturing', 'common']);
  const defaultMaturity = new Date(Date.parse(`${data.today}T00:00:00Z`) + 90 * 86_400_000).toISOString().slice(0, 10);
  const [form, setForm] = useState({
    shipmentRef: '', lcNumber: '', supplierId: data.suppliers[0]?.id ?? '', currencyCode: 'USD',
    amountMajor: '', exchangeRate: '', marginMajor: '0', maturityDate: defaultMaturity,
  });
  const { openLc } = useManufacturingMutations();
  const field = (key: keyof typeof form) => ({
    value: form[key], onChange: (e: ChangeEvent<HTMLInputElement>) => setForm((prev) => ({ ...prev, [key]: e.target.value })),
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    try {
      const res = await openLc.mutateAsync({
        lcNumber: form.lcNumber,
        supplierId: form.supplierId || data.suppliers[0]?.id,
        currencyCode: form.currencyCode,
        amountMajor: form.amountMajor,
        exchangeRate: form.exchangeRate.trim(),
        marginDepositMajor: form.marginMajor || '0',
        shipmentRef: form.shipmentRef.trim() || undefined,
        openDate: data.today,
        maturityDate: form.maturityDate,
      });

      toast.success(t('landed.toast.lcOpened', { lcNumber: res.lc.lcNumber }));
      setForm((prev) => ({ ...prev, lcNumber: '', amountMajor: '' }));
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <>
      <LandedCostDrawer isOpen={kind === 'landed'} data={data} onClose={onClose} />
      <SheetDialog isOpen={kind === 'lc'} onClose={onClose} title={t('landed.titleLc')} subtitle={t('landed.subtitleLc')}>
        <form className="space-y-4" onSubmit={(e) => void handleSubmit(e)}>
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('landed.lcNumber')} {...field('lcNumber')} required />
            <Select searchable label={t('landed.foreignSupplier')} placeholder={t('landed.supplierPlaceholder')}
              value={form.supplierId || data.suppliers[0]?.id || ''} onChange={(supplierId) => setForm((prev) => ({ ...prev, supplierId }))}
              options={data.suppliers.map((s) => ({ value: s.id, label: s.name }))} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input label={t('landed.currency')} value={form.currencyCode} onChange={(e) => setForm((prev) => ({ ...prev, currencyCode: e.target.value.toUpperCase() }))} required />
            <Input label={t('landed.lcAmount')} placeholder="10000.00" isMono {...field('amountMajor')} required />
            <Input label={t('landed.spotRate')} placeholder="278.50" isMono {...field('exchangeRate')} required />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input label={t('landed.marginDeposit')} isMono {...field('marginMajor')} />
            <Input label="Shipment Ref" {...field('shipmentRef')} />
            <Input label={t('landed.maturityDate')} type="date" {...field('maturityDate')} required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
            <Button type="submit" variant="primary" disabled={openLc.isPending}>{t('landed.openLc')}</Button>
          </div>
        </form>
      </SheetDialog>
    </>
  );
}
