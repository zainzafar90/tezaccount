import { useRef, type KeyboardEvent } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../../app/format-currency';
import { AsyncEntityCombobox } from '../../../components/ui/async-entity-combobox';
import type { ComboboxOption } from '../../../components/ui/combobox';
import { Select } from '../../../components/ui/select';
import type { SearchProductHit } from '../../masters/masters-search.api';
import type { InvoicePreviewResponse } from '../sales-preview.api';
import { stockLotLabel } from '../stock-lot-label';
import { InvoiceLineContext } from './invoice-line-context';
import { InvoicePriceWarnings } from './invoice-price-warnings';
import { ProductCostInsightPopover } from './product-cost-insight-popover';
import { isSalesLineQtyOutOfRange, MAX_SALES_LINE_QTY, type SalesDraftLine } from './sales-line-draft.reducer';

export interface SalesLineRowProps {
  index: number;
  isLastRow: boolean;
  kind: 'quotation' | 'invoice';
  line: SalesDraftLine;
  product?: SearchProductHit;
  fallbackOption?: ComboboxOption;
  businessUnits: Array<{ id: string; code: string; name: string }>;
  currencyPrefix: string;
  previewLine?: InvoicePreviewResponse['lines'][number];
  fallbackTotal?: number;
  showAdvancedCols: boolean;
  warnOnOversale: boolean;
  canViewCost: boolean; canRemove: boolean; readOnly?: boolean; customerId?: string;
  showDiscount?: boolean;
  showTax?: boolean;
  registerProductInput?: (el: HTMLInputElement | null) => void;
  onAdvanceNextRow?: () => void;
  onCreateProduct?: (idx: number, query: string) => void;
  onSelectProduct: (idx: number, productId: string, hit?: SearchProductHit) => void;
  onUpdateLine: (idx: number, patch: Partial<SalesDraftLine>) => void;
  onRemoveLine: (idx: number) => void;
}

export function isSalesRowImeEvent(e: { keyCode?: number; nativeEvent: { isComposing?: boolean; keyCode?: number } }): boolean {
  return Boolean(e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229);
}

const cellInputCls ='font-mono-num h-8 w-full rounded-md border border-[var(--ui-border-base)] bg-[var(--ui-bg-field)] px-2 text-end text-[13px]/5 text-[var(--ui-fg-base)] outline-none transition-[background-color,border-color,box-shadow] hover:bg-[var(--ui-bg-field-hover)] focus:border-emerald-600 focus:bg-[var(--ui-bg-base)] focus:shadow-[var(--ui-shadow-focus)] dark:focus:border-emerald-500';

export function SalesLineRow({
  index, isLastRow, kind, line, product, fallbackOption, businessUnits, currencyPrefix,
  previewLine, fallbackTotal, showAdvancedCols, warnOnOversale, canViewCost, canRemove, readOnly = false,
  customerId = '', showDiscount = true, showTax = true, registerProductInput, onAdvanceNextRow,
  onCreateProduct, onSelectProduct, onUpdateLine, onRemoveLine,
}: SalesLineRowProps) {
  const { t } = useTranslation('sales');
  const qtyRef = useRef<HTMLInputElement | null>(null);
  const lots = product?.lots ?? [];
  const qtyNum = Number(line.qty) || 0;
  const qtyTooLarge = isSalesLineQtyOutOfRange(line.qty);
  const isOversold = kind === 'invoice' && warnOnOversale && product !== undefined && !qtyTooLarge && qtyNum > product.stockOnHand;
  let lineTotal: number | undefined;

  if (!qtyTooLarge) {
    lineTotal = previewLine ? previewLine.lineTotal : fallbackTotal;
  }

  let lastEditable: 'rate' | 'disc' | 'tax' = 'rate';

  if (showTax) {
    lastEditable = 'tax';
  } else if (showDiscount) {
    lastEditable = 'disc';
  }

  function handleCellKeyDown(field: 'qty' | 'rate' | 'disc' | 'tax', e: KeyboardEvent<HTMLInputElement>) {
    if (isSalesRowImeEvent(e)) {
      return;
    }

    const unmodified = !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;
    const plainEnter = e.key === 'Enter' && unmodified;
    const forwardTab = e.key === 'Tab' && unmodified;

    if (field === lastEditable && (forwardTab || plainEnter)) {
      if (line.productId && onAdvanceNextRow && (isLastRow || plainEnter)) {
        e.preventDefault();
        e.stopPropagation();
        onAdvanceNextRow();

        return;
      }
    }

    if (plainEnter) {
      e.preventDefault();
    }
  }

  function handleProductCommitted() {
    globalThis.requestAnimationFrame(() => {
      qtyRef.current?.focus();
      qtyRef.current?.select();
    });
  }

  return (
    <tr className="transition-colors hover:bg-[var(--ui-bg-base-hover)]">
      <td className="px-3 py-1.5">
        <AsyncEntityCombobox<SearchProductHit>
          ariaLabel={t('lines.productAria', { n: index + 1 })} entityType="products" value={line.productId} disabled={readOnly}
          fallbackOption={fallbackOption} placeholder={t('lines.productPlaceholder')} compact inputRef={registerProductInput}
          createLabel={!readOnly && onCreateProduct ? t('lines.addProductInline') : undefined}
          onCreate={!readOnly && onCreateProduct ? (q) => onCreateProduct(index, q) : undefined}
          mapOption={(p) => ({
            value: p.id, label: `${p.code} · ${p.name}`, description: t('lines.stockQty', { qty: p.stockOnHand }), keywords: `${p.code} ${p.name}`,
          })}
          onCommitSelect={handleProductCommitted} onSelect={(prodId, hit) => onSelectProduct(index, prodId, hit)}
        />
        {kind === 'invoice' && line.productId && (
          <InvoiceLineContext productId={line.productId} customerId={customerId} onUseLastRate={(unitPrice) => onUpdateLine(index, { unitPrice })} />
        )}
        {previewLine?.priceSource === 'price_list' && (
          <p className="mt-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            {t('lines.priceListApplied', { price: previewLine.unitPrice })}
          </p>
        )}
        {kind === 'invoice' && <InvoicePriceWarnings line={previewLine} canViewCost={canViewCost} />}
        {isOversold && (
          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
            <AlertTriangle className="size-3 shrink-0" /> {t('lines.oversold', { stock: product.stockOnHand })}
          </p>
        )}
        {qtyTooLarge && (
          <p role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
            {t('lines.qtyTooLarge', { max: MAX_SALES_LINE_QTY.toLocaleString() })}
          </p>
        )}
      </td>

      {kind === 'invoice' && showAdvancedCols && (
        <td className="px-2 py-1.5">
          <Select
            ariaLabel={t('lines.lotAria', { n: index + 1 })} compact value={line.lotId} disabled={readOnly}
            options={[{ value: '', label: t('lines.autoFifo') }, ...lots.map((lot) => ({ value: lot.id, label: `${stockLotLabel(lot)} (${lot.qtyRemaining})` }))]}
            onChange={(val) => onUpdateLine(index, { lotId: val })}
          />
        </td>
      )}

      {kind === 'invoice' && showAdvancedCols && (
        <td className="px-2 py-1.5">
          <Select
            ariaLabel={t('lines.divisionAria', { n: index + 1 })} compact value={line.businessUnitId} disabled={readOnly}
            options={[{ value: '', label: t('lines.defaultDivision') }, ...businessUnits.map((u) => ({ value: u.id, label: u.name }))]}
            onChange={(val) => onUpdateLine(index, { businessUnitId: val })}
          />
        </td>
      )}

      <td className="px-2 py-1.5">
        <input
          ref={qtyRef} type="number" step="any" min="0.0001" max={MAX_SALES_LINE_QTY} inputMode="decimal" value={line.qty} disabled={readOnly}
          aria-label={t('lines.qtyAria', { n: index + 1 })} aria-invalid={qtyTooLarge} onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => handleCellKeyDown('qty', e)}
          onChange={(e) => onUpdateLine(index, { qty: e.target.value })}
          className={qtyTooLarge ? `${cellInputCls} border-rose-500 focus:border-rose-500` : cellInputCls}
        />
      </td>
      <td className="px-2 py-1.5">
        <input
          value={line.unitPrice} disabled={readOnly} aria-label={t('lines.rateAria', { n: index + 1 })} aria-invalid={previewLine?.requiredUnitPriceMinor !== undefined}
          onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => handleCellKeyDown('rate', e)}
          onChange={(e) => onUpdateLine(index, { unitPrice: e.target.value })} placeholder={t('lines.auto')} className={cellInputCls}
        />
      </td>
      {showDiscount && (
        <td className="px-2 py-1.5">
          <input
            type="number" step="any" min="0" max="100" value={line.discountPct} disabled={readOnly} placeholder="0" className={cellInputCls}
            aria-label={t('lines.discountAria', { n: index + 1 })} onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => handleCellKeyDown('disc', e)}
            onChange={(e) => onUpdateLine(index, { discountPct: e.target.value })}
          />
        </td>
      )}
      {showTax && (
        <td className="px-2 py-1.5">
          <input
            type="number" step="any" min="0" max="100" value={line.taxRatePct} disabled={readOnly} className={cellInputCls}
            aria-label={t('lines.taxAria', { n: index + 1 })} onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => handleCellKeyDown('tax', e)}
            onChange={(e) => onUpdateLine(index, { taxRatePct: e.target.value })}
          />
        </td>
      )}
      <td className="font-mono-num whitespace-nowrap px-3 py-1.5 text-end font-medium text-[var(--ui-fg-base)]">
        {lineTotal === undefined ? '—' : formatCurrency(lineTotal, '')}
      </td>
      <td className="px-2 py-1.5 text-end">
        <div className="inline-flex items-center gap-0.5">
          {canViewCost && line.productId && (
            <ProductCostInsightPopover productId={line.productId} currencyPrefix={currencyPrefix} />
          )}
          <button
            type="button" onClick={() => onRemoveLine(index)} disabled={!canRemove}
            title={t('lines.removeLine')} aria-label={t('lines.removeLine')}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-muted)] transition-colors hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-30 dark:hover:text-rose-400"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
}
