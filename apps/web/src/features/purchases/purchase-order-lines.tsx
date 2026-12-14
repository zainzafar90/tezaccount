import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { Combobox } from '../../components/ui/combobox';
import { IconButton } from '../../components/ui/icon-button';
import { Input } from '../../components/ui/input';
import { useLineEntryKeys } from '../../components/ui/line-entry-keys';
import { TableContainer } from '../../components/ui/table-container';
import type { PurchasesOverviewDto } from './purchases.types';

export interface PurchaseOrderLinesProps {
  lines: PoLineDraft[];
  products: PurchasesOverviewDto['products'];
  onAdd: () => void;
  onUpdate: (idx: number, patch: Partial<PoLineDraft>) => void;
  onRemove: (idx: number) => void;
}

const HEAD_NUM = 'h-10 px-2 text-end';
const CELL = 'px-2 py-2';

export interface PoLineDraft {
  key: string;
  productId: string;
  qty: string;
  unitCostMajor: string;
}

export function emptyPoLine(key: string): PoLineDraft {
  return { key, productId: '', qty: '1', unitCostMajor: '' };
}

export function isPoLineTouched(line: PoLineDraft): boolean {
  return Boolean(line.productId || line.unitCostMajor.trim());
}

export function isPoLineComplete(line: PoLineDraft): boolean {
  return Boolean(line.productId) && Number(line.qty) > 0 && Number(line.unitCostMajor) > 0;
}

export function PurchaseOrderLines({ lines, products, onAdd, onUpdate, onRemove }: PurchaseOrderLinesProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const lineKeys = useLineEntryKeys(lines.length, onAdd);
  const options = products.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}`, description: String(p.purchaseCost) }));

  function handlePick(idx: number, line: PoLineDraft, productId: string) {
    const picked = products.find((item) => item.id === productId);

    onUpdate(idx, { productId, unitCostMajor: picked?.purchaseCost ? String(picked.purchaseCost) : line.unitCostMajor });
    lineKeys.onPicked();
  }

  return (
    <div className="rounded-lg bg-ui-bg-base shadow-elevation-card-rest">
      <div className="flex items-center justify-between gap-2 border-b border-ui-border-base px-4 py-3">
        <h3 className="text-sm font-semibold text-ui-fg-base">{t('order.orderLines')}</h3>
        <Button type="button" size="xs" variant="outline" onClick={onAdd}>
          <Plus className="size-3.5" /> {t('actions.addLine')}
        </Button>
      </div>
      <TableContainer flush>
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="h-10 w-full ps-4 pe-2 text-start">{t('common:fields.product')}</th>
              <th className={HEAD_NUM}>{t('lines.qty')}</th>
              <th className={HEAD_NUM}>{t('order.unitCost')}</th>
              <th className="relative h-10 w-px ps-2 pe-4"><span className="sr-only">{t('common:fields.actions')}</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ui-border-base">
            {lines.map((line, idx) => (
              <tr key={line.key} {...lineKeys.rowProps(idx, isPoLineComplete(line))}>
                <td className="py-2 ps-4 pe-2">
                  <Combobox
                    ariaLabel={t('order.productAria', { number: idx + 1 })}
                    className="min-w-[220px]"
                    value={line.productId}
                    options={options}
                    onChange={(productId) => handlePick(idx, line, productId)}
                  />
                </td>
                <td className={CELL}>
                  <div className="w-20">
                    <Input type="number" min="1" step="1" inputMode="numeric" isMono className="text-end" value={line.qty}
                      aria-label={t('order.qtyAria', { number: idx + 1 })} onChange={(e) => onUpdate(idx, { qty: e.target.value })} />
                  </div>
                </td>
                <td className={CELL}>
                  <div className="w-28">
                    <Input isMono className="text-end" value={line.unitCostMajor} placeholder={t('order.unitCost')}
                      aria-label={t('order.unitCostAria', { number: idx + 1 })} onChange={(e) => onUpdate(idx, { unitCostMajor: e.target.value })} />
                  </div>
                </td>
                <td data-line-actions="" className="w-px py-2 ps-2 pe-4 text-end">
                  <IconButton variant="transparent" size="xs" aria-label={t('order.removeLine', { number: idx + 1 })} disabled={lines.length === 1} onClick={() => onRemove(idx)}>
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
