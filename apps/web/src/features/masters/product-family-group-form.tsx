import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { OptionValuesRecord, ProductFamilyOption } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import type { MastersOverviewDto } from './masters.types';
import { useGroupProductFamilyMutation } from './product-families.queries';
import { ProductFamilyOptionsEditor } from './product-family-options-editor';

export interface ProductFamilyGroupFormProps {
  data: MastersOverviewDto;
  onCancel: () => void;
  onGrouped: () => void;
}

export function ProductFamilyGroupForm({ data, onCancel, onGrouped }: ProductFamilyGroupFormProps) {
  const { t } = useTranslation(['masters', 'common']);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<ProductFamilyOption[]>([{ name: 'Size', values: [] }]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<Record<string, OptionValuesRecord>>({});
  const groupMut = useGroupProductFamilyMutation();

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();

    return data.products.filter((p) =>
      !p.familyId && (!q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q))
    );
  }, [data.products, search]);
  const cleanOptions = useMemo(
    () => options.map((o) => ({ name: o.name.trim(), values: o.values })).filter((o) => o.name && o.values.length > 0),
    [options]
  );
  const selectedProducts = useMemo(
    () => data.products.filter((p) => selectedIds.includes(p.id)),
    [data.products, selectedIds]
  );
  const hasMixedUoms = new Set(selectedProducts.map((p) => p.baseUomId ?? '')).size > 1;
  const allAssigned = selectedProducts.length > 0 && cleanOptions.length > 0 && selectedProducts.every((p) =>
    cleanOptions.every((opt) => Boolean(assignments[p.id]?.[opt.name]))
  );

  function toggleProduct(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function setValue(productId: string, optionName: string, value: string) {
    setAssignments((prev) => ({
      ...prev,
      [productId]: { ...prev[productId], [optionName]: value },
    }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (name.trim().length < 2 || !allAssigned || hasMixedUoms) {
      return;
    }

    try {
      await groupMut.mutateAsync({
        name: name.trim(),
        options: cleanOptions,
        members: selectedProducts.map((p) => ({
          productId: p.id,
          optionValues: Object.fromEntries(cleanOptions.map((o) => [o.name, assignments[p.id]?.[o.name] ?? ''])),
        })),
      });
      toast.success(t('masters:families.grouped', { count: selectedProducts.length }));
      onGrouped();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <Input label={t('masters:families.familyName')} value={name} maxLength={160} onChange={(e) => setName(e.target.value)} required />

      <ProductFamilyOptionsEditor options={options} onChange={setOptions} />

      <div className="space-y-2">
        <Input label={t('masters:families.pickProducts')} placeholder={t('masters:page.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} />
        {hasMixedUoms && (
          <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{t('masters:families.mixedUomError')}</p>
        )}
        <div className="max-h-56 divide-y divide-ui-border-base overflow-y-auto rounded-lg border border-ui-border-base">
          {candidates.length === 0 && (
            <p className="px-3 py-4 text-center text-xs text-ui-fg-subtle">{t('masters:families.noUngrouped')}</p>
          )}
          {candidates.map((prod) => {
            const checked = selectedIds.includes(prod.id);

            return (
              <div key={prod.id} className="space-y-2 px-3 py-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs">
                  <input type="checkbox" checked={checked} onChange={() => toggleProduct(prod.id)} />
                  <span className="font-mono-num text-ui-fg-subtle">{prod.code}</span>
                  <span className="font-medium text-ui-fg-base">{prod.name}</span>
                </label>
                {checked && cleanOptions.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 ps-5 sm:grid-cols-3">
                    {cleanOptions.map((opt) => (
                      <Select
                        key={opt.name}
                        compact
                        ariaLabel={`${prod.name} ${opt.name}`}
                        value={assignments[prod.id]?.[opt.name] ?? ''}
                        onChange={(val) => setValue(prod.id, opt.name, val)}
                        options={[{ value: '', label: opt.name }, ...opt.values.map((v) => ({ value: v, label: v }))]}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={groupMut.isPending} onClick={onCancel}>{t('common:actions.cancel')}</Button>
        <Button type="submit" variant="primary" disabled={groupMut.isPending || name.trim().length < 2 || !allAssigned || hasMixedUoms}>
          {t('masters:families.groupMembers', { count: selectedProducts.length })}
        </Button>
      </div>
    </form>
  );
}
