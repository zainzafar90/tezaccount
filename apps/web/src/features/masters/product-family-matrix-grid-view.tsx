import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Input } from '../../components/ui/input';
import type { MatrixAdderMode, MatrixGridLayout } from './family-matrix-grid';
import type { ProductFamilyMemberDto } from './product-families.queries';

export interface ProductFamilyMatrixGridViewProps {
  layout: MatrixGridLayout;
  mode: MatrixAdderMode;
  qtyById: Readonly<Record<string, string>>;
  onQtyChange: (productId: string, value: string) => void;
  onSliceChange: (sliceValue: string) => void;
}

function cellPrice(member: ProductFamilyMemberDto, mode: MatrixAdderMode): number | null {
  if (mode === 'transfer') {
    return null;
  }

  return mode === 'purchase' ? member.purchaseCost : member.salePrice;
}

export function ProductFamilyMatrixGridView({
  layout, mode, qtyById, onQtyChange, onSliceChange,
}: ProductFamilyMatrixGridViewProps) {
  const { t } = useTranslation(['masters', 'common']);
  const { currencyPrefix } = useLocale();
  const { rowOption, colOption, sliceOption, activeSlice } = layout;

  function renderCell(member: ProductFamilyMemberDto | undefined, ariaLabel: string) {
    if (!member) {
      return <span className="text-xs text-ui-fg-disabled">—</span>;
    }

    const price = cellPrice(member, mode);
    const outOfStock = mode !== 'purchase' && member.productType !== 'service' && member.stockOnHand <= 0;

    return (
      <div className="space-y-1">
        <Input
          aria-label={ariaLabel}
          inputMode="decimal"
          type="number"
          min="0"
          max={mode !== 'purchase' && member.productType !== 'service' ? Math.max(0, Math.floor(member.stockOnHand)) : undefined}
          step="any"
          placeholder="0"
          disabled={outOfStock}
          isMono
          value={qtyById[member.id] ?? ''}
          onChange={(e) => onQtyChange(member.id, e.target.value)}
        />
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-ui-fg-subtle">
          {price !== null && <span className="font-mono-num">{formatDisplayCurrency(price, currencyPrefix)}</span>}
          <span className={cn('font-mono-num', outOfStock && 'font-medium text-amber-700 dark:text-amber-300')}>
            {t('masters:families.matrixStock', { qty: member.stockOnHand })}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {sliceOption && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-ui-fg-subtle">{sliceOption.name}:</span>
          {sliceOption.values.map((val) => (
            <Button
              key={val}
              size="xs"
              variant={activeSlice === val ? 'dark' : 'outline'}
              onClick={() => onSliceChange(val)}
            >
              {val}
            </Button>
          ))}
        </div>
      )}

      {!colOption ? (
        <div className="max-h-72 overflow-auto rounded-lg border border-ui-border-base">
          <table className="w-full text-start text-xs">
            <thead className="sticky top-0 bg-ui-bg-subtle text-ui-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-start">{rowOption.name}</th>
                <th className="px-3 py-2 text-start">{t('common:fields.code')}</th>
                {mode !== 'transfer' && (
                  <th className="px-3 py-2 text-end">
                    {mode === 'purchase' ? t('masters:families.colCost') : t('masters:table.salePrice')}
                  </th>
                )}
                <th className="px-3 py-2 text-end">{t('masters:table.qtyOnHand')}</th>
                <th className="w-28 px-3 py-2 text-end">{t('common:fields.quantity')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border-base bg-ui-bg-base">
              {rowOption.values.map((rv) => {
                const member = layout.cellFor(rv, null);

                if (!member) {
                  return null;
                }

                const price = cellPrice(member, mode);
                const outOfStock = mode !== 'purchase' && member.productType !== 'service' && member.stockOnHand <= 0;

                return (
                  <tr key={rv} className={outOfStock ? 'opacity-60' : undefined}>
                    <td className="px-3 py-2 font-medium text-ui-fg-base">{rv}</td>
                    <td className="px-3 py-2 font-mono-num text-ui-fg-subtle">{member.code}</td>
                    {price !== null && (
                      <td className="px-3 py-2 text-end font-mono-num text-ui-fg-base">{formatDisplayCurrency(price, currencyPrefix)}</td>
                    )}
                    <td className={cn('px-3 py-2 text-end font-mono-num text-ui-fg-subtle', outOfStock && 'font-medium text-rose-600 dark:text-rose-400')}>
                      {member.stockOnHand}
                    </td>
                    <td className="px-3 py-1.5">
                      <Input
                        aria-label={`${member.name} quantity`}
                        inputMode="decimal"
                        type="number"
                        min="0"
                        max={mode !== 'purchase' && member.productType !== 'service' ? Math.max(0, Math.floor(member.stockOnHand)) : undefined}
                        step="any"
                        placeholder="0"
                        disabled={outOfStock}
                        isMono
                        value={qtyById[member.id] ?? ''}
                        onChange={(e) => onQtyChange(member.id, e.target.value)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="max-h-80 overflow-auto rounded-lg border border-ui-border-base">
          <table className="w-full text-start text-xs">
            <thead className="sticky top-0 bg-ui-bg-subtle text-ui-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-start">{rowOption.name} \ {colOption.name}</th>
                {colOption.values.map((cv) => (
                  <th key={cv} className="min-w-28 px-2.5 py-2 text-start">{cv}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border-base bg-ui-bg-base">
              {rowOption.values.map((rv) => (
                <tr key={rv}>
                  <td className="whitespace-nowrap px-3 py-2 font-semibold text-ui-fg-base">{rv}</td>
                  {colOption.values.map((cv) => {
                    const member = layout.cellFor(rv, cv);

                    return (
                      <td key={cv} className="px-2.5 py-2 align-top">
                        {renderCell(member, `${rv} / ${cv} quantity`)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
