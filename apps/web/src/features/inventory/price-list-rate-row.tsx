import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { cn } from '../../components/ui/cn';
import { FIELD_CLASSES } from '../../components/ui/field-styles';
import { IconButton } from '../../components/ui/icon-button';
import { TableActionsCell, TableCell, TableRow } from '../../components/ui/table';
import type { PriceListProduct } from './price-lists.api';

interface DraftRate {
  price: string;
  override: boolean;
}

export interface PriceListRateRowProps {
  product: PriceListProduct;
  draft?: DraftRate;
  currencyPrefix: string;
  locked: boolean;
  onChangeDraft: (productId: string, next: DraftRate) => void;
  onRemoveRate: (productId: string) => void;
}

export function PriceListRateRow({ product, draft, currencyPrefix, locked, onChangeDraft, onRemoveRate }: PriceListRateRowProps) {
  const { t } = useTranslation('inventory');
  const priceVal = draft?.price ?? product.customPrice ?? '';
  const overrideVal = draft?.override ?? product.overrideDiscounts ?? true;
  const label = product.code + ' · ' + product.name;

  return (
    <TableRow>
      <TableCell className="max-w-64">
        <span title={label} className="block truncate font-medium text-ui-fg-base">{label}</span>
      </TableCell>
      <TableCell isNumeric>{formatDisplayCurrency(Number(product.salePrice), currencyPrefix)}</TableCell>
      <TableCell align="end">
        <input
          type="number"
          aria-label={t('priceLists.rates.columns.customRate') + ' ' + product.code}
          min={0.01}
          disabled={locked}
          step="0.01"
          value={priceVal}
          placeholder={t('priceLists.rates.standardPlaceholder')}
          onChange={(e) => onChangeDraft(product.id, { price: e.target.value, override: overrideVal })}
          className={cn('font-mono-num h-8 w-28 px-2 text-end text-sm placeholder:text-ui-fg-muted sm:h-7', FIELD_CLASSES)}
        />
      </TableCell>
      <TableCell align="center">
        <input
          type="checkbox"
          aria-label={t('priceLists.rates.columns.overrideDiscounts') + ' ' + product.code}
          disabled={locked || !priceVal}
          checked={!!priceVal && overrideVal}
          onChange={(e) => onChangeDraft(product.id, { price: priceVal, override: e.target.checked })}
          className="size-4 cursor-pointer accent-emerald-600"
        />
      </TableCell>
      <TableActionsCell>
        {product.customPrice !== null && (
          <IconButton
            variant="transparent"
            size="xs"
            disabled={locked}
            aria-label={t('priceLists.rates.removeRate', { product: product.name })}
            title={t('priceLists.rates.removeRate', { product: product.name })}
            onClick={() => onRemoveRate(product.id)}
            className="hover:text-ui-fg-error"
          >
            <Trash2 />
          </IconButton>
        )}
      </TableActionsCell>
    </TableRow>
  );
}
