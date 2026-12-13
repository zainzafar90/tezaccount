import { stockLotLabel } from '../stock-lot-label';
import type { KeyboardEvent } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../../app/format-currency';
import { AsyncEntityCombobox } from '../../../components/ui/async-entity-combobox';
import type { ComboboxOption } from '../../../components/ui/combobox';
import { IconButton } from '../../../components/ui/icon-button';
import { Input } from '../../../components/ui/input';
import type { LineRowProps } from '../../../components/ui/line-entry-keys';
import { Select } from '../../../components/ui/select';
import type { SearchProductHit } from '../../masters/masters-search.api';
import type { InvoicePreviewResponse } from '../sales-preview.api';
import { InvoiceLineContext } from './invoice-line-context';
import { InvoicePriceWarnings } from './invoice-price-warnings';
import { ProductCostInsightPopover } from './product-cost-insight-popover';
import type { SalesDraftLine } from './sales-line-draft.reducer';

export interface SalesLineRowProps {
  index: number;
  kind: 'quotation' | 'invoice';
  line: SalesDraftLine;
  rowProps: LineRowProps;
  product?: SearchProductHit;
  fallbackOption?: ComboboxOption;
  businessUnits: Array<{ id: string; code: string; name: string }>;
  currencyPrefix: string;
  previewLine?: InvoicePreviewResponse['lines'][number];
  fallbackTotal?: number;
  showAdvancedCols: boolean;
  warnOnOversale: boolean;
  canViewCost: boolean;
  canRemove: boolean;
  customerId?: string;
  showDiscount?: boolean;
  showTax?: boolean;
  onCreateProduct?: (idx: number, query: string) => void;
  onSelectProduct: (idx: number, productId: string, hit?: SearchProductHit) => void;
  onUpdateLine: (idx: number, patch: Partial<SalesDraftLine>) => void;
  onRemoveLine: (idx: number) => void;
}

const CELL = 'px-2 py-2 align-top';

function blockEnter(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'Enter') {
    e.preventDefault();
  }
}

export function SalesLineRow({
  index, kind, line, rowProps, product, fallbackOption, businessUnits, currencyPrefix,
  previewLine, fallbackTotal, showAdvancedCols, warnOnOversale, canViewCost, canRemove,
  customerId = '', showDiscount = true, showTax = true, onCreateProduct,
  onSelectProduct, onUpdateLine, onRemoveLine,
}: SalesLineRowProps) {
  const { t } = useTranslation('sales');
  const n = index + 1;
  const lots = product?.lots ?? [];
  const qtyNum = Number(line.qty) || 0;
  const isOversold = kind === 'invoice' && warnOnOversale && product !== undefined && qtyNum > product.stockOnHand;
  const lineTotal = previewLine ? previewLine.lineTotal : fallbackTotal;

  return (
    <tr {...rowProps}>
      <td className="whitespace-normal py-2 ps-4 pe-2 align-top">
        <AsyncEntityCombobox<SearchProductHit>
          ariaLabel={t('lines.productAria', { n })}
          entityType="products"
          value={line.productId}
          fallbackOption={fallbackOption}
          placeholder={t('lines.productPlaceholder')}
          className="min-w-[240px]"
          createLabel={onCreateProduct ? t('lines.addProductInline') : undefined}
          onCreate={onCreateProduct ? (q) => onCreateProduct(index, q) : undefined}
          mapOption={(p) => ({
            value: p.id,
            label: `${p.code} · ${p.name}`,
            description: t('lines.stockQty', { qty: p.stockOnHand }),
            keywords: `${p.code} ${p.name}`,
          })}
          onSelect={(prodId, hit) => onSelectProduct(index, prodId, hit)}
        />
        {kind === 'invoice' && line.productId && (
          <InvoiceLineContext productId={line.productId} customerId={customerId} onUseLastRate={(unitPrice) => onUpdateLine(index, { unitPrice })} />
        )}
        {previewLine?.priceSource === 'price_list' && (
          <p className="mt-1 text-[11px] font-medium text-ui-tag-green-text">
            {t('lines.priceListApplied', { price: previewLine.unitPrice })}
          </p>
        )}
        {kind === 'invoice' && <InvoicePriceWarnings line={previewLine} canViewCost={canViewCost} />}
        {isOversold && (
          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-ui-tag-orange-text">
            <AlertTriangle className="size-3 shrink-0" /> {t('lines.oversold', { stock: product.stockOnHand })}
          </p>
        )}
      </td>

      {kind === 'invoice' && showAdvancedCols && (
        <td className={CELL}>
          <Select
            ariaLabel={t('lines.lotAria', { n })}
            className="w-40"
            value={line.lotId}
            options={[
              { value: '', label: t('lines.autoFifo') },
              ...lots.map((lot) => ({ value: lot.id, label: `${stockLotLabel(lot)} (${lot.qtyRemaining})` })),
            ]}
            onChange={(val) => onUpdateLine(index, { lotId: val })}
          />
        </td>
      )}

      {kind === 'invoice' && showAdvancedCols && (
        <td className={CELL}>
          <Select
            ariaLabel={t('lines.divisionAria', { n })}
            className="w-36"
            value={line.businessUnitId}
            options={[
              { value: '', label: t('lines.defaultDivision') },
              ...businessUnits.map((u) => ({ value: u.id, label: u.name })),
            ]}
            onChange={(val) => onUpdateLine(index, { businessUnitId: val })}
          />
        </td>
      )}

      <td className={CELL}>
        <div className="w-20">
          <Input type="number" step="1" min="1" inputMode="numeric" isMono className="text-end" value={line.qty} onKeyDown={blockEnter}
            aria-label={t('lines.qtyAria', { n })} onChange={(e) => onUpdateLine(index, { qty: e.target.value })} />
        </div>
      </td>
      <td className={CELL}>
        <div className="w-28">
          <Input isMono className="text-end" value={line.unitPrice} onKeyDown={blockEnter} aria-label={t('lines.rateAria', { n })}
            aria-invalid={previewLine?.requiredUnitPriceMinor !== undefined}
            onChange={(e) => onUpdateLine(index, { unitPrice: e.target.value })} placeholder={t('lines.auto')} />
        </div>
      </td>
      {showDiscount && (
        <td className={CELL}>
          <div className="w-20">
            <Input type="number" min="0" max="100" isMono className="text-end" value={line.discountPct} onKeyDown={blockEnter}
              aria-label={t('lines.discountAria', { n })} onChange={(e) => onUpdateLine(index, { discountPct: e.target.value })} placeholder="0" />
          </div>
        </td>
      )}
      {showTax && (
        <td className={CELL}>
          <div className="w-20">
            <Input type="number" min="0" max="100" isMono className="text-end" value={line.taxRatePct} onKeyDown={blockEnter}
              aria-label={t('lines.taxAria', { n })} onChange={(e) => onUpdateLine(index, { taxRatePct: e.target.value })} />
          </div>
        </td>
      )}
      <td className={CELL}>
        <span className="font-mono-num flex h-10 min-w-24 items-center justify-end font-medium text-ui-fg-base sm:h-8">
          {lineTotal === undefined ? '—' : formatCurrency(lineTotal, '')}
        </span>
      </td>
      <td data-line-actions="" className="w-px py-2 ps-2 pe-4 align-top">
        <div className="flex h-10 items-center justify-end gap-0.5 sm:h-8">
          {canViewCost && line.productId && (
            <ProductCostInsightPopover productId={line.productId} currencyPrefix={currencyPrefix} />
          )}
          <IconButton variant="transparent" size="xs" aria-label={t('lines.removeLine', { n })} disabled={!canRemove} onClick={() => onRemoveLine(index)}>
            <Trash2 />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}
