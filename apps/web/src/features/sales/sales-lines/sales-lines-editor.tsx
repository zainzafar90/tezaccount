import { useMemo, useState } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../../app/format-currency';
import { Button } from '../../../components/ui/button';
import type { ComboboxOption } from '../../../components/ui/combobox';
import { useLineEntryKeys } from '../../../components/ui/line-entry-keys';
import { TableContainer } from '../../../components/ui/table-container';
import type { SearchProductHit } from '../../masters/masters-search.api';
import type { InvoicePreviewResponse } from '../sales-preview.api';
import { computeSalesDraftTotals, isSalesLineComplete, type SalesDraftLine } from './sales-line-draft.reducer';
import { SalesLineRow } from './sales-line-row';

export interface SalesLinesEditorProps {
  kind: 'quotation' | 'invoice';
  lines: SalesDraftLine[];
  selectedProducts: ReadonlyMap<string, SearchProductHit>;
  fallbackProductOptions?: ReadonlyMap<string, ComboboxOption>;
  businessUnits?: Array<{ id: string; code: string; name: string }>;
  currencyPrefix: string;
  defaultCustomerDiscountPct?: number;
  roundOffSales?: boolean;
  preview?: InvoicePreviewResponse;
  warnOnOversale?: boolean;
  canViewCost?: boolean;
  customerId?: string;
  showDiscount?: boolean;
  showTax?: boolean;
  onCreateProduct?: (idx: number, query: string) => void;
  onAddLine: () => void;
  onSelectProduct: (idx: number, productId: string, hit?: SearchProductHit) => void;
  onUpdateLine: (idx: number, patch: Partial<SalesDraftLine>) => void;
  onRemoveLine: (idx: number) => void;
}

const HEAD = 'h-10 px-2 text-start';
const HEAD_NUM = 'h-10 px-2 text-end';

export function SalesLinesEditor({
  kind,
  lines,
  selectedProducts,
  fallbackProductOptions,
  businessUnits = [],
  currencyPrefix,
  defaultCustomerDiscountPct = 0,
  roundOffSales = false,
  preview,
  warnOnOversale = false,
  canViewCost = false,
  customerId,
  showDiscount = true,
  showTax = true,
  onCreateProduct,
  onAddLine,
  onSelectProduct,
  onUpdateLine,
  onRemoveLine,
}: SalesLinesEditorProps) {
  const { t } = useTranslation(['sales', 'common']);
  const [showAdvancedCols, setShowAdvancedCols] = useState(false);
  const lineKeys = useLineEntryKeys(lines.length, onAddLine);

  const validPreviewIndexByRow = useMemo(() => {
    const map = new Map<number, number>();
    let validOrdinal = 0;

    lines.forEach((line, idx) => {
      if (line.productId && (Number(line.qty) || 0) > 0) {
        map.set(idx, validOrdinal);
        validOrdinal += 1;
      }
    });

    return map;
  }, [lines]);

  const totals = computeSalesDraftTotals(lines, selectedProducts, defaultCustomerDiscountPct);
  const canEstimate = kind === 'quotation' || !customerId;
  const estimate = roundOffSales ? Math.round(totals.estimatedTotal) : totals.estimatedTotal;
  const displayTotal = preview?.total ?? (canEstimate ? estimate : undefined);

  return (
    <div className="rounded-lg bg-ui-bg-base shadow-elevation-card-rest">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-border-base px-4 py-3">
        <h3 className="text-sm font-semibold text-ui-fg-base">{t('lines.title')}</h3>
        <div className="flex items-center gap-2">
          {kind === 'invoice' && (
            <Button type="button" size="xs" variant="outline" onClick={() => setShowAdvancedCols((v) => !v)}>
              <SlidersHorizontal className="size-3.5" /> {showAdvancedCols ? t('lines.hideAdvanced') : t('lines.showAdvanced')}
            </Button>
          )}
          <Button type="button" size="xs" variant="outline" onClick={onAddLine}>
            <Plus className="size-3.5" /> {t('lines.addLine')}
          </Button>
        </div>
      </div>

      <TableContainer flush>
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="h-10 w-full ps-4 pe-2 text-start">{t('common:fields.product')}</th>
              {kind === 'invoice' && showAdvancedCols && <th className={HEAD}>{t('lines.columns.batchLot')}</th>}
              {kind === 'invoice' && showAdvancedCols && <th className={HEAD}>{t('lines.columns.division')}</th>}
              <th className={HEAD_NUM}>{t('lines.columns.qty')}</th>
              <th className={HEAD_NUM}>{t('common:fields.rate')}</th>
              {showDiscount && <th className={HEAD_NUM}>{t('lines.columns.discPct')}</th>}
              {showTax && <th className={HEAD_NUM}>{t('lines.columns.taxPct')}</th>}
              <th className={HEAD_NUM}>{t('lines.columns.net')}</th>
              <th className="relative h-10 w-px ps-2 pe-4"><span className="sr-only">{t('common:fields.actions')}</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ui-border-base">
            {lines.map((line, idx) => {
              const validIdx = validPreviewIndexByRow.get(idx);

              return (
                <SalesLineRow
                  key={line.key}
                  index={idx}
                  kind={kind}
                  line={line}
                  rowProps={lineKeys.rowProps(idx, isSalesLineComplete(line))}
                  product={selectedProducts.get(line.productId)}
                  fallbackOption={fallbackProductOptions?.get(line.productId)}
                  businessUnits={businessUnits}
                  currencyPrefix={currencyPrefix}
                  previewLine={validIdx !== undefined ? preview?.lines[validIdx] : undefined}
                  fallbackTotal={canEstimate ? totals.lineTotals[idx] : undefined}
                  showAdvancedCols={showAdvancedCols}
                  warnOnOversale={warnOnOversale}
                  canViewCost={canViewCost}
                  canRemove={lines.length > 1}
                  customerId={customerId}
                  showDiscount={showDiscount}
                  showTax={showTax}
                  onCreateProduct={onCreateProduct}
                  onSelectProduct={(rowIdx, productId, hit) => {
                    onSelectProduct(rowIdx, productId, hit);
                    lineKeys.onPicked();
                  }}
                  onUpdateLine={onUpdateLine}
                  onRemoveLine={onRemoveLine}
                />
              );
            })}
          </tbody>
        </table>
      </TableContainer>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ui-border-base px-4 py-3 text-xs">
        <span className="text-ui-fg-muted">{t('lines.rateHint')}</span>
        <div className="flex items-center gap-4">
          <span className="font-mono-num font-medium text-ui-fg-subtle">
            {t('lines.totalQty', { qty: totals.totalQty })}
          </span>
          <span className="font-mono-num text-sm font-semibold text-ui-fg-base">
            {t('lines.total', { amount: displayTotal === undefined ? '—' : isolateLtr(formatDisplayCurrency(displayTotal, currencyPrefix)) })}
          </span>
        </div>
      </div>
    </div>
  );
}
