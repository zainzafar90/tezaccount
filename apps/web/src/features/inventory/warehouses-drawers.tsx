import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ParseKeys } from 'i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Combobox } from '../../components/ui/combobox';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { usePostingForm } from '../../components/ui/use-posting-form';
import type { WarehousesOverviewDto } from './warehouses.api';
import { useWarehouseMutations } from './warehouses.queries';

export type InventoryExtraDrawerKind = 'adjustment' | 'product_uom';
export type WarehouseDrawerKind = 'warehouse' | 'uom';

export interface StockAdjustmentDrawerProps {
  kind: InventoryExtraDrawerKind;
  data: WarehousesOverviewDto;
  onClose: () => void;
}

export interface WarehouseActionDrawerProps {
  kind: WarehouseDrawerKind | null;
  onClose: () => void;
}

const DRAWER_TITLES: Record<WarehouseDrawerKind, ParseKeys<'inventory'>> = {
  warehouse: 'drawers.warehouse.title',
  uom: 'drawers.uom.title',
};
const OFFSET_ACCOUNTS: Array<{ value: string; labelKey: ParseKeys<'inventory'> }> = [
  { value: '', labelKey: 'drawers.adjustment.offsetDefault' },
  { value: '310201', labelKey: 'drawers.adjustment.offsetEquity' },
  { value: '710101', labelKey: 'drawers.adjustment.offsetShrinkage' },
];

export function StockAdjustmentDrawer({ kind, data, onClose }: StockAdjustmentDrawerProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const defaultWh = data.warehouses.find((w) => w.isDefault) ?? data.warehouses[0];
  const [form, setForm] = useState({
    direction: 'in', date: data.today, productId: '', warehouseId: defaultWh?.id ?? '', offsetAccountCode: '', qty: '1', unitCost: '',
    serialNumber: '', lotCode: '', warrantyDays: '90', reference: '', uomId: '', factor: '12', packPrice: '',
  });
  const { adjustStock, upsertProductUom } = useWarehouseMutations();
  const productOptions = useMemo(() => data.products.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })), [data.products]);
  const isIn = form.direction === 'in';
  const warehouseOptions = data.warehouses
    .filter(w => w.status === 'active' && (!isIn || w.warehouseType !== 'quarantine_claim'))
    .map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` }));
  const needsPick = !form.productId || (kind === 'product_uom' && !form.uomId);
  const { formProps, postButtonProps } = usePostingForm(() => handlePost());
  const set = (field: keyof typeof form) => (value: string) => setForm((prev) => ({ ...prev, [field]: value }));

  function changeDirection(value: string) {
    const quarantined = data.warehouses.some(w => w.id === form.warehouseId && w.warehouseType === 'quarantine_claim');

    setForm((prev) => ({ ...prev, direction: value, warehouseId: value === 'in' && quarantined ? defaultWh?.id ?? '' : prev.warehouseId }));
  }

  async function handlePost() {
    if (needsPick) {
      return;
    }

    try {
      if (kind === 'adjustment') {
        const res = await adjustStock.mutateAsync({
          direction: form.direction, date: form.date, productId: form.productId,
          warehouseId: form.warehouseId || undefined, offsetAccountCode: form.offsetAccountCode || undefined,
          qty: Number(form.qty),
          unitCostMajor: isIn ? form.unitCost : undefined,
          serialNumber: form.serialNumber.trim() || undefined, lotCode: form.lotCode.trim() || undefined,
          supplierWarrantyDays: isIn && form.warrantyDays ? Number(form.warrantyDays) : undefined,
          reference: form.reference.trim() || undefined,
        });

        toast.success(t('drawers.adjustment.toast.posted', { voucherNo: res.voucherNo }));
      } else {
        await upsertProductUom.mutateAsync({
          productId: form.productId,
          payload: { uomId: form.uomId, conversionFactor: Number(form.factor), salePriceMajor: form.packPrice.trim() || undefined },
        });
        toast.success(t('drawers.packSize.toast.saved'));
      }

      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <SheetDialog isOpen onClose={onClose} title={kind === 'adjustment' ? t('drawers.adjustment.title') : t('drawers.packSize.title')}
      subtitle={kind === 'adjustment' ? t('drawers.adjustment.subtitle') : t('drawers.packSize.subtitle')}>
      <form className="space-y-4" {...formProps}>
        <Combobox label={t('common:fields.product')} value={form.productId} onChange={set('productId')} options={productOptions} placeholder={t('drawers.adjustment.productPlaceholder')} />
        {kind === 'adjustment' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Select label={t('drawers.adjustment.type')} value={form.direction} onChange={changeDirection} options={[
                { value: 'in', label: t('drawers.adjustment.typeIn') }, { value: 'out', label: t('drawers.adjustment.typeOut') },
              ]} />
              <Input label={t('common:fields.date')} type="date" isMono value={form.date} onChange={(e) => set('date')(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Select label={t('common:fields.warehouse')} value={form.warehouseId} onChange={set('warehouseId')} options={warehouseOptions} />
              <Select label={t('drawers.adjustment.offsetAccount')} value={form.offsetAccountCode} onChange={set('offsetAccountCode')}
                options={OFFSET_ACCOUNTS.map((a) => ({ value: a.value, label: t(a.labelKey) }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('common:fields.quantity')} type="number" step="1" min="1" inputMode="numeric" isMono value={form.qty} onChange={(e) => set('qty')(e.target.value)} required />
              {isIn && <Input label={t('drawers.adjustment.unitCost')} isMono value={form.unitCost} onChange={(e) => set('unitCost')(e.target.value)} required />}
            </div>
            {isIn && (
              <div className="grid grid-cols-2 gap-3">
                <Input label={t('drawers.adjustment.lotCode')} value={form.lotCode} onChange={(e) => set('lotCode')(e.target.value)} placeholder="OS-LOT-01" />
                <Input label={t('drawers.adjustment.warrantyDays')} type="number" min={0} isMono value={form.warrantyDays} onChange={(e) => set('warrantyDays')(e.target.value)} />
              </div>
            )}
            <Input label={t('history.serial')} maxLength={120} isMono value={form.serialNumber} onChange={e => set('serialNumber')(e.target.value)} />
            <Input label={t('drawers.adjustment.reference')} value={form.reference} onChange={(e) => set('reference')(e.target.value)} placeholder={t('drawers.adjustment.referencePlaceholder')} />
          </>
        )}
        {kind === 'product_uom' && (
          <>
            <Select label={t('drawers.packSize.uom')} value={form.uomId} onChange={set('uomId')} options={data.uoms.map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))} />
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('drawers.packSize.unitsPerPack')} type="number" min="0.01" step="0.01" isMono value={form.factor} onChange={(e) => set('factor')(e.target.value)} required />
              <Input label={t('drawers.packSize.packPrice')} isMono value={form.packPrice} onChange={(e) => set('packPrice')(e.target.value)} placeholder={t('drawers.packSize.packPricePlaceholder')} />
            </div>
          </>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button {...postButtonProps} disabled={needsPick || adjustStock.isPending || upsertProductUom.isPending}>{t('common:actions.save')}</Button>
        </div>
      </form>
    </SheetDialog>
  );
}

export function WarehouseActionDrawer({ kind, onClose }: WarehouseActionDrawerProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [whType, setWhType] = useState('standard');
  const { createWarehouse, createUom } = useWarehouseMutations();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    try {
      if (kind === 'warehouse') {
        await createWarehouse.mutateAsync({ code, name, warehouseType: whType });
        toast.success(t('drawers.warehouse.toast.added', { name }));
      } else if (kind === 'uom') {
        await createUom.mutateAsync({ code, name });
        toast.success(t('drawers.uom.toast.added', { code: code.toUpperCase() }));
      }

      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <SheetDialog isOpen={kind !== null} onClose={onClose} title={kind ? t(DRAWER_TITLES[kind]) : ''} subtitle={t('drawers.subtitle')}>
      <form className="space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        {kind === 'warehouse' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('common:fields.code')} value={code} onChange={(e) => setCode(e.target.value)} placeholder="POS-1" required />
              <Select label={t('drawers.warehouse.type')} value={whType} onChange={setWhType} options={[
                { value: 'standard', label: t('drawers.warehouse.types.standard') },
                { value: 'pos_counter', label: t('drawers.warehouse.types.posCounter') },
                { value: 'in_transit', label: t('drawers.warehouse.types.inTransit') },
                { value: 'quarantine_claim', label: t('drawers.warehouse.types.quarantine') },
              ]} />
            </div>
            <Input label={t('drawers.warehouse.name')} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('drawers.warehouse.namePlaceholder')} required />
          </>
        )}
        {kind === 'uom' && (
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('common:fields.code')} value={code} onChange={(e) => setCode(e.target.value)} placeholder="BOX" required />
            <Input label={t('common:fields.name')} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('drawers.uom.namePlaceholder')} required />
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" disabled={createWarehouse.isPending || createUom.isPending}>{t('common:actions.save')}</Button>
        </div>
      </form>
    </SheetDialog>
  );
}
