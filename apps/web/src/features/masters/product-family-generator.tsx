import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  buildFamilyCodePrefix, buildMemberCode, buildMemberName, buildOptionMatrix,
  MAX_FAMILY_COMBINATIONS, optionValuesKey, type ProductFamilyOption,
} from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { categoryOptionLabel, orderedCategoriesOf } from './category-options';
import type { MastersOverviewDto } from './masters.types';
import { useGenerateProductFamilyMutation, type ProductFamilyDto } from './product-families.queries';
import { ProductFamilyMatrixTable, type MatrixPreviewRow } from './product-family-matrix-table';
import { ProductFamilyOptionsEditor } from './product-family-options-editor';

type RowOverride = Partial<Pick<MatrixPreviewRow, 'included' | 'code' | 'salePrice' | 'purchaseCost'>>;

export interface ProductFamilyGeneratorProps {
  data: MastersOverviewDto;
  families: ProductFamilyDto[];
  seedFamily?: ProductFamilyDto;
  onCancel: () => void;
  onCreated: () => void;
}

export function ProductFamilyGenerator({ data, families, seedFamily, onCancel, onCreated }: ProductFamilyGeneratorProps) {
  const { t } = useTranslation(['masters', 'common']);
  const [name, setName] = useState('');
  const [codePrefix, setCodePrefix] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unitId, setUnitId] = useState(data.businessUnits.find((u) => u.isDefault)?.id ?? data.businessUnits[0]?.id ?? '');
  const [baseUomId, setBaseUomId] = useState(data.uoms[0]?.id ?? '');
  const [defaultSale, setDefaultSale] = useState('0');
  const [defaultCost, setDefaultCost] = useState('0');
  const [options, setOptions] = useState<ProductFamilyOption[]>(
    () => seedFamily ? seedFamily.options.map((o) => ({ name: o.name, values: [...o.values] })) : [{ name: 'Size', values: [] }]
  );
  const [overrides, setOverrides] = useState<Record<string, RowOverride>>({});
  const generateMut = useGenerateProductFamilyMutation();

  const activeCategories = useMemo(
    () => orderedCategoriesOf(data.categories ?? []).filter((c) => c.status === 'active'),
    [data.categories]
  );
  const sortedTemplates = useMemo(() => {
    if (!categoryId) {
      return families;
    }

    return [...families].sort((a, b) => Number(b.categoryIds.includes(categoryId)) - Number(a.categoryIds.includes(categoryId)));
  }, [families, categoryId]);
  const cleanOptions = useMemo(
    () => options.map((o) => ({ name: o.name.trim(), values: o.values })).filter((o) => o.name && o.values.length > 0),
    [options]
  );
  const matrix = useMemo(() => buildOptionMatrix(cleanOptions), [cleanOptions]);
  const effectivePrefix = codePrefix.trim() || buildFamilyCodePrefix(name);
  const rows: MatrixPreviewRow[] = useMemo(() => matrix.combinations.map((optionValues) => {
    const key = optionValuesKey(optionValues);
    const ov = overrides[key];

    return {
      key,
      optionValues,
      included: ov?.included ?? true,
      code: ov?.code ?? buildMemberCode(effectivePrefix, cleanOptions, optionValues),
      name: buildMemberName(name || effectivePrefix, cleanOptions, optionValues),
      salePrice: ov?.salePrice ?? defaultSale,
      purchaseCost: ov?.purchaseCost ?? defaultCost,
    };
  }), [matrix.combinations, overrides, effectivePrefix, cleanOptions, name, defaultSale, defaultCost]);
  const selectedRows = rows.filter((r) => r.included);

  function setOverride(key: string, patch: RowOverride) {
    setOverrides((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }

  function applyTemplate(familyId: string) {
    const source = families.find((f) => f.id === familyId);

    if (!source) {
      return;
    }

    setOptions(source.options.map((o) => ({ name: o.name, values: [...o.values] })));
    setOverrides({});
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (name.trim().length < 2 || selectedRows.length === 0 || matrix.exceedsLimit) {
      return;
    }

    try {
      await generateMut.mutateAsync({
        name: name.trim(),
        options: cleanOptions,
        defaults: {
          productType: 'stock',
          categoryId: categoryId || null,
          defaultBusinessUnitId: unitId || undefined,
          baseUomId: baseUomId || undefined,
          lowStockThreshold: 0,
          trackLots: true,
          trackSerials: false,
          trackShelfExpiry: false,
          warrantyCapPolicy: 'capped_by_supplier',
          supplierWarrantyBufferDays: 0,
        },
        items: selectedRows.map((row) => ({
          code: row.code.trim(),
          sku: row.code.trim(),
          name: row.name,
          optionValues: row.optionValues,
          salePriceMajor: row.salePrice.trim() || '0',
          purchaseCostMajor: row.purchaseCost.trim() || '0',
        })),
      });
      toast.success(t('masters:families.generated', { count: selectedRows.length }));
      onCreated();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label={t('masters:families.familyName')} value={name} maxLength={160} placeholder="Cotton Polo" onChange={(e) => setName(e.target.value)} required />
        <Input label={t('masters:families.codePrefix')} value={codePrefix} maxLength={24} placeholder={effectivePrefix} onChange={(e) => setCodePrefix(e.target.value)} />
        <Select
          compact searchable label={t('masters:form.category')} value={categoryId} onChange={setCategoryId}
          options={[{ value: '', label: t('masters:form.uncategorized') }, ...activeCategories.map((c) => ({ value: c.id, label: categoryOptionLabel(c) }))]}
        />
        <Select
          compact label={t('masters:families.baseUom')} value={baseUomId} onChange={setBaseUomId}
          options={data.uoms.map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))}
        />
        <Select
          compact label={t('masters:form.division')} value={unitId} onChange={setUnitId}
          options={data.businessUnits.map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))}
        />
        {sortedTemplates.length > 0 && (
          <Select
            compact searchable label={t('masters:families.startFromExisting')} value="" onChange={applyTemplate}
            options={[{ value: '', label: t('masters:families.chooseTemplate') }, ...sortedTemplates.map((f) => ({ value: f.id, label: f.name }))]}
          />
        )}
        <Input label={t('masters:families.defaultSalePrice')} inputMode="decimal" value={defaultSale} onChange={(e) => setDefaultSale(e.target.value)} />
        <Input label={t('masters:families.defaultPurchaseCost')} inputMode="decimal" value={defaultCost} onChange={(e) => setDefaultCost(e.target.value)} />
      </div>

      <ProductFamilyOptionsEditor options={options} onChange={setOptions} />

      {matrix.exceedsLimit && (
        <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          {t('masters:families.limitExceeded', { count: matrix.totalCount, max: MAX_FAMILY_COMBINATIONS })}
        </p>
      )}

      <ProductFamilyMatrixTable options={cleanOptions} rows={rows} selectedCount={selectedRows.length} onOverride={setOverride} />

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={generateMut.isPending} onClick={onCancel}>{t('common:actions.cancel')}</Button>
        <Button type="submit" variant="primary" disabled={generateMut.isPending || name.trim().length < 2 || selectedRows.length === 0 || matrix.exceedsLimit}>
          {t('masters:families.createMembers', { count: selectedRows.length })}
        </Button>
      </div>
    </form>
  );
}
