import { useState, type FormEvent } from 'react';
import { ArrowLeft, Plus, Unlink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { useProductFamilyActionMutation, type ProductFamilyDto } from './product-families.queries';
import { ProductFamilyMembersTable } from './product-family-members-table';

export interface ProductFamilyDetailProps {
  family: ProductFamilyDto;
  canManage: boolean;
  onBack: () => void;
  onUngrouped: () => void;
}

export function ProductFamilyDetail({ family, canManage, onBack, onUngrouped }: ProductFamilyDetailProps) {
  const { t } = useTranslation(['masters', 'common']);
  const [familyName, setFamilyName] = useState(family.name);
  const [bulkSale, setBulkSale] = useState('');
  const [bulkCost, setBulkCost] = useState('');
  const [newAxisName, setNewAxisName] = useState('');
  const [newAxisDefault, setNewAxisDefault] = useState('');
  const [showAddAxis, setShowAddAxis] = useState(false);
  const actionMut = useProductFamilyActionMutation();

  async function runAction(input: Parameters<typeof actionMut.mutateAsync>[0]['input'], successMessage: string, after?: () => void) {
    try {
      await actionMut.mutateAsync({ familyId: family.id, input });
      toast.success(successMessage);
      after?.();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleRename(event: FormEvent) {
    event.preventDefault();

    if (familyName.trim().length < 2 || familyName.trim() === family.name) {
      return;
    }

    await runAction({ action: 'rename_family', name: familyName.trim() }, t('masters:families.updated'));
  }

  async function handleBulkPrice(event: FormEvent) {
    event.preventDefault();

    if (!bulkSale.trim() && !bulkCost.trim()) {
      return;
    }

    await runAction(
      {
        action: 'bulk_price',
        ...(bulkSale.trim() ? { salePriceMajor: bulkSale.trim() } : {}),
        ...(bulkCost.trim() ? { purchaseCostMajor: bulkCost.trim() } : {}),
      },
      t('masters:families.bulkPriceApplied'),
      () => {
        setBulkSale('');
        setBulkCost('');
      }
    );
  }

  async function handleAddAxis(event: FormEvent) {
    event.preventDefault();

    if (!newAxisName.trim() || !newAxisDefault.trim()) {
      return;
    }

    await runAction(
      { action: 'add_option', optionName: newAxisName.trim(), values: [newAxisDefault.trim()], defaultValue: newAxisDefault.trim() },
      t('masters:families.updated'),
      () => {
        setNewAxisName('');
        setNewAxisDefault('');
        setShowAddAxis(false);
      }
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button size="xs" variant="outline" onClick={onBack}>
          <ArrowLeft className="size-3.5" /> {t('masters:families.backToList')}
        </Button>
        {canManage && (
          <Button
            size="xs"
            variant="dangerOutline"
            disabled={actionMut.isPending}
            onClick={() => void runAction({ action: 'ungroup' }, t('masters:families.ungrouped'), onUngrouped)}
          >
            <Unlink className="size-3.5" /> {t('masters:families.ungroup')}
          </Button>
        )}
      </div>

      {canManage && (
        <form onSubmit={(e) => void handleRename(e)} className="flex items-end gap-2">
          <div className="flex-1">
            <Input label={t('masters:families.familyName')} value={familyName} maxLength={160} onChange={(e) => setFamilyName(e.target.value)} />
          </div>
          <Button type="submit" size="sm" variant="outline" disabled={actionMut.isPending || familyName.trim().length < 2 || familyName.trim() === family.name}>
            {t('common:actions.save')}
          </Button>
        </form>
      )}

      <div className="space-y-2 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ui-fg-base">{t('masters:families.optionsHeading')}</p>
          {canManage && family.options.length < 3 && (
            <Button size="xs" variant="outline" onClick={() => setShowAddAxis((v) => !v)}>
              <Plus className="size-3.5" /> {t('masters:families.addOption')}
            </Button>
          )}
        </div>
        <div className="space-y-1.5">
          {family.options.map((opt) => (
            <div key={opt.name} className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-ui-fg-base">{opt.name}:</span>
                {opt.values.map((v) => (
                  <span key={v} className="rounded bg-ui-bg-base px-1.5 py-0.5 text-ui-fg-subtle shadow-xs">{v}</span>
                ))}
              </div>
              {canManage && family.options.length > 1 && (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={actionMut.isPending}
                  onClick={() => void runAction({ action: 'remove_option', optionName: opt.name }, t('masters:families.updated'))}
                >
                  {t('masters:families.removeOption')}
                </Button>
              )}
            </div>
          ))}
        </div>
        {showAddAxis && (
          <form onSubmit={(e) => void handleAddAxis(e)} className="flex flex-wrap items-end gap-2 pt-2">
            <Input label={t('masters:families.newOptionName')} value={newAxisName} maxLength={60} onChange={(e) => setNewAxisName(e.target.value)} />
            <Input label={t('masters:families.defaultBackfillValue')} value={newAxisDefault} maxLength={60} placeholder="Standard" onChange={(e) => setNewAxisDefault(e.target.value)} />
            <Button type="submit" size="sm" variant="primary" disabled={actionMut.isPending || !newAxisName.trim() || !newAxisDefault.trim()}>
              {t('common:actions.add')}
            </Button>
          </form>
        )}
      </div>

      {canManage && family.activeMemberCount > 0 && (
        <form onSubmit={(e) => void handleBulkPrice(e)} className="flex flex-wrap items-end gap-2 rounded-lg border border-ui-border-base p-3">
          <div className="w-36">
            <Input label={t('masters:families.bulkSalePrice')} inputMode="decimal" value={bulkSale} onChange={(e) => setBulkSale(e.target.value)} />
          </div>
          <div className="w-36">
            <Input label={t('masters:families.bulkPurchaseCost')} inputMode="decimal" value={bulkCost} onChange={(e) => setBulkCost(e.target.value)} />
          </div>
          <Button type="submit" size="sm" variant="outline" disabled={actionMut.isPending || (!bulkSale.trim() && !bulkCost.trim())}>
            {t('masters:families.applyAllActive', { count: family.activeMemberCount })}
          </Button>
        </form>
      )}

      <ProductFamilyMembersTable
        family={family}
        canManage={canManage}
        isPending={actionMut.isPending}
        onDetach={(productId) => void runAction({ action: 'detach_member', productId }, t('masters:families.detached'))}
      />
    </div>
  );
}
