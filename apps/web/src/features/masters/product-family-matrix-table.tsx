import { useTranslation } from 'react-i18next';
import type { OptionValuesRecord, ProductFamilyOption } from '@tezaccount/shared';
import { Input } from '../../components/ui/input';

export interface MatrixPreviewRow {
  key: string;
  optionValues: OptionValuesRecord;
  included: boolean;
  code: string;
  name: string;
  salePrice: string;
  purchaseCost: string;
}

export interface ProductFamilyMatrixTableProps {
  options: readonly ProductFamilyOption[];
  rows: readonly MatrixPreviewRow[];
  selectedCount: number;
  onOverride: (key: string, patch: Partial<Pick<MatrixPreviewRow, 'included' | 'code' | 'salePrice' | 'purchaseCost'>>) => void;
}

export function ProductFamilyMatrixTable({ options, rows, selectedCount, onOverride }: ProductFamilyMatrixTableProps) {
  const { t } = useTranslation(['masters', 'common']);

  if (rows.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-ui-fg-base">
        {t('masters:families.previewHeading', { selected: selectedCount, total: rows.length })}
      </p>
      <div className="max-h-64 overflow-auto rounded-lg border border-ui-border-base">
        <table className="w-full text-start text-xs">
          <thead className="sticky top-0 bg-ui-bg-subtle text-ui-fg-subtle">
            <tr>
              <th className="w-8 px-2 py-2" />
              <th className="px-2 py-2 text-start">{t('masters:families.colOptions')}</th>
              <th className="px-2 py-2 text-start">{t('common:fields.code')}</th>
              <th className="px-2 py-2 text-end">{t('masters:table.salePrice')}</th>
              <th className="px-2 py-2 text-end">{t('masters:families.colCost')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ui-border-base bg-ui-bg-base">
            {rows.map((row) => (
              <tr key={row.key} className={row.included ? '' : 'opacity-50'}>
                <td className="px-2 py-1.5">
                  <input type="checkbox" checked={row.included} aria-label={row.name} onChange={(e) => onOverride(row.key, { included: e.target.checked })} />
                </td>
                <td className="px-2 py-1.5 font-medium text-ui-fg-base">
                  {options.map((o) => row.optionValues[o.name]).join(' / ')}
                </td>
                <td className="px-2 py-1.5">
                  <Input aria-label={`${row.name} code`} value={row.code} maxLength={64} onChange={(e) => onOverride(row.key, { code: e.target.value })} />
                </td>
                <td className="w-28 px-2 py-1.5">
                  <Input aria-label={`${row.name} sale price`} inputMode="decimal" value={row.salePrice} onChange={(e) => onOverride(row.key, { salePrice: e.target.value })} />
                </td>
                <td className="w-28 px-2 py-1.5">
                  <Input aria-label={`${row.name} purchase cost`} inputMode="decimal" value={row.purchaseCost} onChange={(e) => onOverride(row.key, { purchaseCost: e.target.value })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
