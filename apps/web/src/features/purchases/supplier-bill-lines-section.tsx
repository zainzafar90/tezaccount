import { useEffect, useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { SupplierBillLineRole } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Button } from '../../components/ui/button';
import { Combobox } from '../../components/ui/combobox';
import { Input } from '../../components/ui/input';
import type { PurchasesOverviewDto } from './purchases.types';
import { SupplierBillExpenseRows } from './supplier-bill-expense-rows';
import { formatPurchaseAmount } from './supplier-bill-rows';

export interface BillProdRow {
  key: string;
  productId: string;
  qty: string;
  unitCost: string;
  taxRatePct: string;
  lotCode: string;
  serialNumber?: string;
  warrantyDays: string;
  shelfExpiryDate?: string;
}

export interface BillExpRow {
  key: string;
  lineRole?: SupplierBillLineRole;
  accountCode: string;
  description: string;
  amount: string;
  taxRatePct: string;
  assetCode?: string;
  assetCategory?: string;
  usefulLifeMonths?: string;
  depreciationMethod?: 'slm' | 'wdv';
  wdvRatePct?: string;
}

export interface SupplierBillLinesProps {
  products: PurchasesOverviewDto['products'];
  expAccounts: Array<{ id: string; code: string; name: string }>;
  fixedAssetAccounts?: Array<{ id: string; code: string; name: string }>;
  clearingAccountCode?: string;
  allowLineRoles?: boolean;
  billCurrency?: string;
  basePreviewTotal?: number | null;
  prodRows: BillProdRow[];
  expRows: BillExpRow[];
  prodTotal: number;
  expTotal: number;
  total: number;
  currencyPrefix: string;
  showTax: boolean;
  showExpenses: boolean;
  onCreateProduct: (idx: number, query: string) => void;
  onAddProd: () => void;
  onUpdateProd: (idx: number, patch: Partial<BillProdRow>) => void;
  onRemoveProd: (idx: number) => void;
  onAddExp: () => void;
  onUpdateExp: (idx: number, patch: Partial<BillExpRow>) => void;
  onRemoveExp: (idx: number) => void;
}

export function SupplierBillLinesSection({
  products, expAccounts, fixedAssetAccounts = [], clearingAccountCode, allowLineRoles = false,
  billCurrency, basePreviewTotal, prodRows, expRows, prodTotal, expTotal, total, currencyPrefix,
  showTax, showExpenses, onCreateProduct, onAddProd, onUpdateProd, onRemoveProd, onAddExp, onUpdateExp, onRemoveExp,
}: SupplierBillLinesProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const display = (amount: number) => formatPurchaseAmount(amount, billCurrency ?? 'PKR', currencyPrefix);
  const prodRefs = useRef<Map<number, HTMLInputElement>>(new Map());
  const qtyRefs = useRef<Map<number, HTMLInputElement>>(new Map());
  const pendingFocusRow = useRef<number | null>(null);

  useEffect(() => {
    const row = pendingFocusRow.current;

    if (row === null || row >= prodRows.length) {
      return;
    }

    pendingFocusRow.current = null;
    const input = prodRefs.current.get(row);

    input?.focus();
    input?.select();
  }, [prodRows.length]);

  function handleAddAndFocus() {
    pendingFocusRow.current = prodRows.length;
    onAddProd();
  }

  return (
    <>
      <div className="ui-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-[var(--ui-fg-base)]">{t('lines.productsTitle')}</h3>
          <Button type="button" size="xs" variant="outline" className="shrink-0 whitespace-nowrap" onClick={handleAddAndFocus}>
            <Plus className="size-3.5" /> {t('lines.addProduct')}
          </Button>
        </div>
        <div className="space-y-2.5">
          {prodRows.map((row, idx) => (
            <div key={row.key} className="grid grid-cols-1 gap-2 rounded-lg border border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] p-3 md:grid-cols-12">
              <div className="md:col-span-3">
                <Combobox
                  label={t('common:fields.product')}
                  placeholder={t('lines.searchProduct')}
                  value={row.productId}
                  inputRef={(el) => {
                    if (el) {
                      prodRefs.current.set(idx, el);
                    } else {
                      prodRefs.current.delete(idx);
                    }
                  }}
                  options={products.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}`, keywords: `${p.code} ${p.name}` }))}
                  createLabel={t('lines.addProductInline')}
                  onCreate={(q) => onCreateProduct(idx, q)}
                  onCommitSelect={() => {
                    globalThis.requestAnimationFrame(() => {
                      const q = qtyRefs.current.get(idx);

                      q?.focus();
                      q?.select();
                    });
                  }}
                  onChange={(pid) => {
                    const chosen = products.find((p) => p.id === pid);
                    const isBaseCcy = !billCurrency || billCurrency === 'PKR';
                    const nextCost = isBaseCcy && chosen && chosen.purchaseCost > 0 ? String(chosen.purchaseCost) : row.unitCost;

                    onUpdateProd(idx, { productId: pid, unitCost: nextCost, serialNumber: '' });
                  }}
                />
              </div>
              <div className="md:col-span-1">
                <Input
                  ref={(el) => {
                    if (el) {
                      qtyRefs.current.set(idx, el);
                    } else {
                      qtyRefs.current.delete(idx);
                    }
                  }}
                  label={t('lines.qty')} type="number" min={0.0001} step="0.0001" inputMode="decimal" value={row.qty}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => onUpdateProd(idx, { qty: e.target.value })} isMono
                />
              </div>
              <div className="md:col-span-2">
                <Input
                  label={t('lines.unitCost')} value={row.unitCost}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => onUpdateProd(idx, { unitCost: e.target.value })} isMono
                />
              </div>
              <div className="md:col-span-1"><Input label={t('lines.batch')} placeholder={t('lines.auto')} value={row.lotCode} onChange={(e) => onUpdateProd(idx, { lotCode: e.target.value })} isMono /></div>
              <div className="md:col-span-2"><Input label={t('lines.expiryOptional')} type="date" value={row.shelfExpiryDate ?? ''} onChange={(e) => onUpdateProd(idx, { shelfExpiryDate: e.target.value })} /></div>
              <div className="md:col-span-1"><Input label={t('lines.warrantyDays')} type="number" min={0} value={row.warrantyDays} onChange={(e) => onUpdateProd(idx, { warrantyDays: e.target.value })} isMono /></div>
              {showTax && <div className="md:col-span-1"><Input label={t('lines.taxPct')} type="number" min={0} max={100} value={row.taxRatePct} onChange={(e) => onUpdateProd(idx, { taxRatePct: e.target.value })} isMono /></div>}
              <div className="flex items-end justify-end md:col-span-1">
                <Button type="button" size="xs" variant="ghost" aria-label={t('common:actions.remove')} onClick={() => onRemoveProd(idx)}><Trash2 className="size-3.5" /></Button>
              </div>
              <div className="md:col-span-3">
                <Input
                  label={t('goods.serial')} value={row.serialNumber ?? ''} maxLength={120}
                  onKeyDown={(e) => {
                    const ime = e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229;
                    const unmodified = !ime && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;

                    if (unmodified && (e.key === 'Tab' || e.key === 'Enter') && row.productId && idx === prodRows.length - 1) {
                      e.preventDefault();
                      e.stopPropagation();
                      handleAddAndFocus();
                    }
                  }}
                  onChange={e => onUpdateProd(idx, { serialNumber: e.target.value })} isMono
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {showExpenses && (
        <SupplierBillExpenseRows
          expAccounts={expAccounts} fixedAssetAccounts={fixedAssetAccounts} clearingAccountCode={clearingAccountCode}
          expRows={expRows} showTax={showTax} allowRoles={allowLineRoles}
          onAddExp={onAddExp} onUpdateExp={onUpdateExp} onRemoveExp={onRemoveExp}
        />
      )}
      <div className="ui-card flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px]">
        <span className="text-xs text-[var(--ui-fg-muted)]">{t('lines.totals', { products: display(prodTotal), expenses: display(expTotal) })}</span>
        <div className="text-end">
          <span className="font-mono-num font-medium text-[var(--ui-fg-base)]">{t('lines.billTotal', { total: display(total) })}</span>
          {basePreviewTotal !== null && basePreviewTotal !== undefined && (
            <p className="font-mono-num text-[11px] text-[var(--ui-fg-muted)]">≈ {formatDisplayCurrency(basePreviewTotal, currencyPrefix)}</p>
          )}
        </div>
      </div>
    </>
  );
}
