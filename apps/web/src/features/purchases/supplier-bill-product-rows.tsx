import type { Dispatch, SetStateAction } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { Combobox } from '../../components/ui/combobox';
import { IconButton } from '../../components/ui/icon-button';
import { Input } from '../../components/ui/input';
import { useLineEntryKeys } from '../../components/ui/line-entry-keys';
import { TableContainer } from '../../components/ui/table-container';
import { mergeMatrixRows, type MatrixLinePick } from '../masters/family-matrix-grid';
import { ProductFamilyMatrixAdderButton } from '../masters/product-family-matrix-adder';
import type { PurchasesOverviewDto } from './purchases.types';
import { emptyBillProdRow, isBillProdRowComplete, type BillProdRow } from './supplier-bill-rows';

export interface SupplierBillProductRowsProps {
  products: PurchasesOverviewDto['products'];
  billCurrency: string;
  prodRows: BillProdRow[];
  showTax: boolean;
  setProdRows: Dispatch<SetStateAction<BillProdRow[]>>;
  onCreateProduct: (idx: number, query: string) => void;
}

const HEAD = 'h-10 px-2 text-start';
const HEAD_NUM = 'h-10 px-2 text-end';
const CELL = 'px-2 py-2';

export function SupplierBillProductRows({
  products, billCurrency, prodRows, showTax, setProdRows, onCreateProduct,
}: SupplierBillProductRowsProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const onAddProd = () => setProdRows((p) => [...p, emptyBillProdRow(`p-${Date.now()}`)]);
  const lineKeys = useLineEntryKeys(prodRows.length, onAddProd);
  const options = products.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}`, keywords: `${p.code} ${p.name}` }));

  function onUpdateProd(idx: number, patch: Partial<BillProdRow>) {
    setProdRows((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function handlePick(idx: number, row: BillProdRow, productId: string) {
    const chosen = products.find((p) => p.id === productId);
    const isBaseCcy = !billCurrency || billCurrency === 'PKR';
    const unitCost = isBaseCcy && chosen && chosen.purchaseCost > 0 ? String(chosen.purchaseCost) : row.unitCost;

    onUpdateProd(idx, { productId, unitCost, serialNumber: '' });
    lineKeys.onPicked();
  }

  function handleMatrixAdd(picks: MatrixLinePick[]) {
    const isBaseCcy = !billCurrency || billCurrency === 'PKR';

    setProdRows((prev) =>
      mergeMatrixRows(
        prev,
        picks,
        (pick, idx) => ({
          ...emptyBillProdRow(`pmx-${Date.now()}-${idx}`),
          productId: pick.member.id,
          qty: String(pick.qty),
          unitCost: isBaseCcy && pick.member.purchaseCost > 0 ? String(pick.member.purchaseCost) : '',
        }),
        (row) => !row.productId && !row.unitCost.trim()
      )
    );
  }

  return (
    <div className="rounded-lg bg-ui-bg-base shadow-elevation-card-rest">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-border-base px-4 py-3">
        <h3 className="text-sm font-semibold text-ui-fg-base">{t('lines.productsTitle')}</h3>
        <div className="flex items-center gap-2">
          <ProductFamilyMatrixAdderButton mode="purchase" onAddRows={handleMatrixAdd} />
          <Button type="button" size="xs" variant="outline" className="shrink-0" onClick={onAddProd}>
            <Plus className="size-3.5" /> {t('lines.addProduct')}
          </Button>
        </div>
      </div>
      <TableContainer flush>
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="h-10 w-full ps-4 pe-2 text-start">{t('common:fields.product')}</th>
              <th className={HEAD_NUM}>{t('lines.qty')}</th>
              <th className={HEAD_NUM}>{t('lines.unitCost')}</th>
              <th className={HEAD}>{t('lines.batch')}</th>
              <th className={HEAD}>{t('lines.expiryOptional')}</th>
              <th className={HEAD_NUM}>{t('lines.warrantyDays')}</th>
              {showTax && <th className={HEAD_NUM}>{t('lines.taxPct')}</th>}
              <th className={HEAD}>{t('goods.serial')}</th>
              <th className="relative h-10 w-px ps-2 pe-4"><span className="sr-only">{t('common:fields.actions')}</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ui-border-base">
            {prodRows.map((row, idx) => (
              <tr key={row.key} {...lineKeys.rowProps(idx, isBillProdRowComplete(row))}>
                <td className="py-2 ps-4 pe-2">
                  <Combobox
                    ariaLabel={t('common:fields.product')}
                    placeholder={t('lines.searchProduct')}
                    className="min-w-[220px]"
                    value={row.productId}
                    options={options}
                    createLabel={t('lines.addProductInline')}
                    onCreate={(q) => onCreateProduct(idx, q)}
                    onChange={(productId) => handlePick(idx, row, productId)}
                  />
                </td>
                <td className={CELL}>
                  <div className="w-20">
                    <Input aria-label={t('lines.qty')} type="number" min={0.0001} step="0.0001" inputMode="decimal" isMono className="text-end"
                      value={row.qty} onChange={(e) => onUpdateProd(idx, { qty: e.target.value })} />
                  </div>
                </td>
                <td className={CELL}>
                  <div className="w-28">
                    <Input aria-label={t('lines.unitCost')} isMono className="text-end" value={row.unitCost} onChange={(e) => onUpdateProd(idx, { unitCost: e.target.value })} />
                  </div>
                </td>
                <td className={CELL}>
                  <div className="w-24">
                    <Input aria-label={t('lines.batch')} placeholder={t('lines.auto')} isMono value={row.lotCode} onChange={(e) => onUpdateProd(idx, { lotCode: e.target.value })} />
                  </div>
                </td>
                <td className={CELL}>
                  <Input aria-label={t('lines.expiryOptional')} type="date" className="w-40" value={row.shelfExpiryDate ?? ''} onChange={(e) => onUpdateProd(idx, { shelfExpiryDate: e.target.value })} />
                </td>
                <td className={CELL}>
                  <div className="w-20">
                    <Input aria-label={t('lines.warrantyDays')} type="number" min={0} isMono className="text-end" value={row.warrantyDays} onChange={(e) => onUpdateProd(idx, { warrantyDays: e.target.value })} />
                  </div>
                </td>
                {showTax && (
                  <td className={CELL}>
                    <div className="w-20">
                      <Input aria-label={t('lines.taxPct')} type="number" min={0} max={100} isMono className="text-end" value={row.taxRatePct} onChange={(e) => onUpdateProd(idx, { taxRatePct: e.target.value })} />
                    </div>
                  </td>
                )}
                <td className={CELL}>
                  <div className="w-40">
                    <Input aria-label={t('goods.serial')} isMono maxLength={120} value={row.serialNumber ?? ''} onChange={(e) => onUpdateProd(idx, { serialNumber: e.target.value })} />
                  </div>
                </td>
                <td data-line-actions="" className="w-px py-2 ps-2 pe-4 text-end">
                  <IconButton variant="transparent" size="xs" aria-label={t('lines.removeProduct', { n: idx + 1 })} onClick={() => setProdRows((p) => p.filter((_, i) => i !== idx))}>
                    <Trash2 />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableContainer>
    </div>
  );
}
