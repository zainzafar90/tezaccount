import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../../app/format-currency';
import { Button } from '../../../components/ui/button';
import type { ComboboxOption } from '../../../components/ui/combobox';
import type { SearchProductHit } from '../../masters/masters-search.api';
import type { MatrixLinePick } from '../../masters/family-matrix-grid';
import { ProductFamilyMatrixAdderButton } from '../../masters/product-family-matrix-adder';
import type { InvoicePreviewResponse } from '../sales-preview.api';
import { computeSalesDraftTotals, isValidSalesLineQty, type PricedSalesProduct, type SalesDraftLine } from './sales-line-draft.reducer';
import { SalesLineRow } from './sales-line-row';

export interface SalesLinesEditorProps {
  kind: 'quotation' | 'invoice';
  lines: SalesDraftLine[];
  selectedProducts: ReadonlyMap<string, SearchProductHit & PricedSalesProduct>;
  fallbackProductOptions?: ReadonlyMap<string, ComboboxOption>;
  businessUnits?: Array<{ id: string; code: string; name: string; status?: string }>;
  currencyPrefix: string;
  defaultCustomerDiscountPct?: number;
  roundOffSales?: boolean;
  preview?: InvoicePreviewResponse;
  persistedDocument?: { total: number; totalQty: number; lineTotalsByKey: ReadonlyMap<string, number> };
  readOnly?: boolean;
  warnOnOversale?: boolean;
  canViewCost?: boolean;
  customerId?: string;
  showDiscount?: boolean;
  showTax?: boolean;
  onCreateProduct?: (idx: number, query: string) => void;
  onAddLine: () => void;
  onAddMatrixRows?: (picks: MatrixLinePick[]) => void;
  onSelectProduct: (idx: number, productId: string, hit?: SearchProductHit) => void;
  onUpdateLine: (idx: number, patch: Partial<SalesDraftLine>) => void;
  onRemoveLine: (idx: number) => void;
}

export function SalesLinesEditor({
  kind, lines, selectedProducts, fallbackProductOptions, businessUnits = [], currencyPrefix, defaultCustomerDiscountPct = 0,
  roundOffSales = false, preview, persistedDocument, readOnly = false, warnOnOversale = false, canViewCost = false, customerId,
  showDiscount = true, showTax = true, onCreateProduct, onAddLine, onAddMatrixRows, onSelectProduct, onUpdateLine, onRemoveLine,
}: SalesLinesEditorProps) {
  const { t } = useTranslation(['sales', 'common']);
  const [showAdvancedCols, setShowAdvancedCols] = useState(false);
  const productRefs = useRef<Map<number, HTMLInputElement>>(new Map());
  const pendingFocusRowRef = useRef<number | null>(null);

  useEffect(() => {
    const targetRow = pendingFocusRowRef.current;

    if (targetRow === null || targetRow >= lines.length) {
      return;
    }

    pendingFocusRowRef.current = null;
    const input = productRefs.current.get(targetRow);

    if (input) {
      input.focus();
      input.select();
    }
  }, [lines.length]);

  const validPreviewIndexByRow = useMemo(() => {
    const map = new Map<number, number>();
    let validOrdinal = 0;

    lines.forEach((line, idx) => {
      if (line.productId && isValidSalesLineQty(line.qty)) {
        map.set(idx, validOrdinal);
        validOrdinal += 1;
      }
    });

    return map;
  }, [lines]);

  function handleAddAndFocus() {
    pendingFocusRowRef.current = lines.length;
    onAddLine();
  }

  function handleAdvanceNextRow(idx: number) {
    if (idx < lines.length - 1) {
      const nextInput = productRefs.current.get(idx + 1);

      nextInput?.focus();
      nextInput?.select();

      return;
    }

    pendingFocusRowRef.current = idx + 1;
    onAddLine();
  }

  const totals = computeSalesDraftTotals(lines, selectedProducts, defaultCustomerDiscountPct);
  const canEstimate = kind === 'quotation' || !customerId;
  const estimate = roundOffSales ? Math.round(totals.estimatedTotal) : totals.estimatedTotal;
  const displayTotal = persistedDocument?.total ?? preview?.total ?? (canEstimate ? estimate : undefined);
  const displayQty = persistedDocument?.totalQty ?? totals.totalQty;
  const activeUnits = businessUnits.filter((u) => u.status !== 'inactive');
  const showDivisionCol = showAdvancedCols || activeUnits.length > 1;
  const soleDivision = kind === 'invoice' && activeUnits.length === 1 ? activeUnits[0] : undefined;
  let advancedLabel = t('lines.showAdvanced');

  if (showAdvancedCols) {
    advancedLabel = activeUnits.length > 1 ? t('lines.hideBatchOnly') : t('lines.hideAdvanced');
  }

  return (
    <div className="ui-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ui-border-base)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-medium text-[var(--ui-fg-base)]">{t('lines.title')}</h3>
          {soleDivision && (
            <span className="text-xs text-[var(--ui-fg-muted)]">
              {t('lines.soleDivisionHint', { division: soleDivision.name })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {kind === 'invoice' && (
            <Button type="button" size="xs" variant="outline" onClick={() => setShowAdvancedCols((v) => !v)}>
              <SlidersHorizontal className="size-3.5" /> {advancedLabel}
            </Button>
          )}
          {!readOnly && onAddMatrixRows && <ProductFamilyMatrixAdderButton mode="sale" onAddRows={onAddMatrixRows} />}
          {!readOnly && (
            <Button type="button" size="xs" variant="outline" onClick={handleAddAndFocus}>
              <Plus className="size-3.5" /> {t('lines.addLine')}
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-start text-[13px]/5">
          <thead>
            <tr className="border-b border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] text-xs font-medium text-[var(--ui-fg-muted)]">
              <th className="min-w-[260px] whitespace-nowrap px-3 py-2 text-start">{t('common:fields.product')}</th>
              {kind === 'invoice' && showAdvancedCols && <th className="min-w-[130px] whitespace-nowrap px-2 py-2 text-start">{t('lines.columns.batchLot')}</th>}
              {kind === 'invoice' && showDivisionCol && <th className="min-w-[120px] whitespace-nowrap px-2 py-2 text-start">{t('lines.columns.division')}</th>}
              <th className="w-20 whitespace-nowrap px-2 py-2 text-end">{t('lines.columns.qty')}</th>
              <th className="w-28 whitespace-nowrap px-2 py-2 text-end">{t('common:fields.rate')}</th>
              {showDiscount && <th className="w-20 whitespace-nowrap px-2 py-2 text-end">{t('lines.columns.discPct')}</th>}
              {showTax && <th className="w-20 whitespace-nowrap px-2 py-2 text-end">{t('lines.columns.taxPct')}</th>}
              <th className="w-28 whitespace-nowrap px-3 py-2 text-end">{t('lines.columns.net')}</th>
              <th className="w-14 px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ui-border-base)]">
            {lines.map((line, idx) => {
              const validIdx = validPreviewIndexByRow.get(idx);

              return (
                <SalesLineRow
                  key={line.key} index={idx} isLastRow={idx === lines.length - 1} line={line}
                  product={selectedProducts.get(line.productId)} fallbackOption={fallbackProductOptions?.get(line.productId)}
                  previewLine={validIdx !== undefined ? preview?.lines[validIdx] : undefined}
                  fallbackTotal={persistedDocument?.lineTotalsByKey.get(line.key) ?? (canEstimate ? totals.lineTotals[idx] : undefined)}
                  canRemove={!readOnly && lines.length > 1} onAdvanceNextRow={() => handleAdvanceNextRow(idx)}
                  {...{ kind, businessUnits, currencyPrefix, showAdvancedCols, showDivisionCol, warnOnOversale, canViewCost, readOnly, customerId, showDiscount, showTax }}
                  {...{ onCreateProduct, onSelectProduct, onUpdateLine, onRemoveLine }}
                  registerProductInput={(el) => {
                    if (el) {
                      productRefs.current.set(idx, el);
                    } else {
                      productRefs.current.delete(idx);
                    }
                  }}
                />
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] px-4 py-2.5 text-xs">
        <span className="text-[var(--ui-fg-muted)]">{t('lines.rateHint')}</span>
        <div className="flex items-center gap-4">
          <span className="font-mono-num font-medium text-[var(--ui-fg-subtle)]">
            {t('lines.totalQty', { qty: displayQty })}
          </span>
          <span className="font-mono-num text-[13px] font-medium text-[var(--ui-fg-base)]">
            {t('lines.total', { amount: displayTotal === undefined ? '—' : isolateLtr(formatDisplayCurrency(displayTotal, currencyPrefix)) })}
          </span>
        </div>
      </div>
    </div>
  );
}
