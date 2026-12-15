import { useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { EditableLines } from '../../components/ui/editable-lines';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { useSessionQuery } from '../auth/auth.queries';
import type { ManufacturingOverviewDto } from './manufacturing.api';
import { useManufacturingMutations } from './manufacturing.queries';
import { apiErrorMessage } from '../../app/api-error-message';

export type BomDrawerKind = 'bom' | 'assembly';

function newComponent() {
  return { key: crypto.randomUUID(), productId: '', qty: '1', wastage: '0' };
}

const EMPTY_BOM = { code: '', name: '', finishedProductId: '', allowance: '0', yieldQty: '1', laborMajor: '0', overheadMajor: '0' };

export function BomAssemblyDrawer({ kind, data, onClose }: { kind: BomDrawerKind | null; data: ManufacturingOverviewDto; onClose: () => void }) {
  const { t } = useTranslation(['manufacturing', 'common']);
  const currency = useSessionQuery().data?.organization?.baseCurrency;
  const emptyRun = { jobDate: data.today, wastage: '0', lotCode: '', notes: '', qtyProduced: '1' };
  const [bom, setBom] = useState(EMPTY_BOM);
  const [components, setComponents] = useState(() => [newComponent()]);
  const [run, setRun] = useState(emptyRun);
  const [bomId, setBomId] = useState(data.boms[0]?.id ?? '');
  const [assemblyKey, setAssemblyKey] = useState(() => crypto.randomUUID());
  const [warehouseId, setWarehouseId] = useState(data.warehouses[0]?.id ?? '');
  const { createBom, runAssembly } = useManufacturingMutations();
  const pending = createBom.isPending || runAssembly.isPending;
  const recipe = bomId || data.boms[0]?.id || '';
  const { formProps, postButtonProps } = usePostingForm(handleSubmit);
  const productOptions = data.products.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }));
  const selfUse = bom.finishedProductId && components.some(c => c.productId === bom.finishedProductId);
  const missingProduct = !bom.finishedProductId || components.some(c => !c.productId);
  const bomField = (key: keyof typeof bom) => ({ value: bom[key], onChange: (e: ChangeEvent<HTMLInputElement>) => setBom({ ...bom, [key]: e.target.value }) });
  const runField = (key: keyof typeof run) => ({ value: run[key], onChange: (e: ChangeEvent<HTMLInputElement>) => setRun({ ...run, [key]: e.target.value }) });

  async function handleSubmit() {
    try {
      if (kind === 'bom') {
        await createBom.mutateAsync({
          code: bom.code,
          name: bom.name,
          finishedProductId: bom.finishedProductId,
          yieldQtyBase: Number(bom.yieldQty),
          laborCostMajor: bom.laborMajor,
          overheadCostMajor: bom.overheadMajor,
          expectedWastagePct: Number(bom.allowance),
          components: components.map(c => ({ productId: c.productId, qtyPerBatch: Number(c.qty), wastagePct: Number(c.wastage) })),
        });
        toast.success(t('bom.toast.created', { code: bom.code }));
        setBom(EMPTY_BOM);
        setComponents([newComponent()]);
      } else if (kind === 'assembly') {
        const res = await runAssembly.mutateAsync({
          key: assemblyKey,
          body: {
            bomId: recipe,
            jobDate: run.jobDate,
            qtyProduced: Number(run.qtyProduced),
            actualWastageQty: Number(run.wastage),
            lotCode: run.lotCode.trim() || undefined,
            notes: run.notes.trim() || undefined,
            warehouseId: warehouseId || data.warehouses[0]?.id,
          },
        });

        setAssemblyKey(crypto.randomUUID());
        setRun(emptyRun);
        toast.success(t('bom.toast.posted', { jobNumber: res.assemblyJob.jobNumber }));
      }

      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <SheetDialog
      isOpen={kind !== null}
      onClose={() => !pending && onClose()}
      title={kind === 'bom' ? t('bom.titleBom') : t('bom.titleAssembly')}
      subtitle={t('bom.subtitle')}
    >
      <form className="space-y-4" {...formProps}>
        {kind === 'bom' ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('bom.code')} {...bomField('code')} required />
              <Input label={t('bom.recipeName')} {...bomField('name')} required />
            </div>
            <Select
              searchable
              clearable
              label={t('bom.finishedGood')}
              placeholder={t('bom.finishedGoodPlaceholder')}
              value={bom.finishedProductId}
              onChange={(finishedProductId) => setBom({ ...bom, finishedProductId })}
              options={productOptions}
            />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Input label={t('bom.yield')} type="number" min="0.0001" step="0.0001" {...bomField('yieldQty')} required />
              <Input label={t('bom.labor', { currency })} inputMode="decimal" isMono {...bomField('laborMajor')} required />
              <Input label={t('bom.overhead', { currency })} inputMode="decimal" isMono {...bomField('overheadMajor')} required />
            </div>
            <Input label={t('bom.allowance')} type="number" min="0" max="99" step="0.01" {...bomField('allowance')} required />
            <p className="text-sm text-ui-fg-subtle">{t('bom.allowanceHelp')}</p>
            <EditableLines
              lines={components} onChange={setComponents} newLine={newComponent}
              addLabel={t('bom.addComponent')} removeLabel={number => t('bom.removeComponent', { number })}
            >
              {(component, number, change) => (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem]">
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <Select
                      searchable clearable label={t('bom.component', { number })} placeholder={t('bom.componentPlaceholder')}
                      value={component.productId} onChange={productId => change({ productId })} options={productOptions}
                    />
                  </div>
                  <Input
                    label={t('bom.qtyPerBatch', { number })} type="number" min="0.0001" step="0.0001"
                    value={component.qty} onChange={e => change({ qty: e.target.value })} required
                  />
                  <Input
                    label={t('bom.wastage', { number })} type="number" min="0" max="99" step="0.01"
                    value={component.wastage} onChange={e => change({ wastage: e.target.value })} required
                  />
                </div>
              )}
            </EditableLines>
            {selfUse && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{t('bom.selfUse')}</p>}
          </>
        ) : (
          <>
            <Select searchable label={t('bom.recipe')} placeholder={t('bom.recipePlaceholder')} value={recipe} onChange={setBomId}
              options={data.boms.map((b) => ({ value: b.id, label: `${b.code} — ${b.finishedProductName}` }))} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label={t('bom.completedOn')} type="date" max={data.today} {...runField('jobDate')} required />
              <Select label={t('common:fields.warehouse')} value={warehouseId || data.warehouses[0]?.id || ''} onChange={setWarehouseId}
                options={data.warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }))} />
              <Input label={t('bom.qtyToProduce')} type="number" min="0.0001" step="0.0001" {...runField('qtyProduced')} required />
              <Input label={t('bom.actualWaste')} type="number" min="0" step="0.0001" {...runField('wastage')} required />
            </div>
            <p className="text-sm text-ui-fg-subtle">{t('bom.wasteHint', { pct: data.boms.find(b => b.id === recipe)?.expectedWastagePct ?? 0 })}</p>
            <Input label={t('bom.lotCode')} maxLength={80} {...runField('lotCode')} />
            <Input label={t('bom.notes')} maxLength={500} {...runField('notes')} />
          </>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button {...postButtonProps} disabled={pending || (kind === 'bom' ? missingProduct || Boolean(selfUse) : !recipe || !run.jobDate)}>
            {kind === 'bom' ? t('bom.saveBom') : t('bom.postAsm')}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
