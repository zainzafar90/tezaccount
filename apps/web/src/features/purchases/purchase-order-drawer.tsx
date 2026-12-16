import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { requestJson } from '../../app/http-client';
import { invalidateLedgerQueries } from '../../app/query-keys';
import { Button } from '../../components/ui/button';
import { Combobox } from '../../components/ui/combobox';
import { IconButton } from '../../components/ui/icon-button';
import { Input } from '../../components/ui/input';
import { useLineEntryKeys } from '../../components/ui/line-entry-keys';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { TableContainer } from '../../components/ui/table-container';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { ReviewOption } from '../governance/document-review';
import { mergeMatrixRows, type MatrixLinePick } from '../masters/family-matrix-grid';
import { ProductFamilyMatrixAdderButton } from '../masters/product-family-matrix-adder';
import type { PurchasesOverviewDto } from './purchases.types';

export interface PurchaseOrderDrawerProps {
  isOpen: boolean;
  data: PurchasesOverviewDto;
  onClose: () => void;
}

export interface PoLineDraft {
  key: string;
  productId: string;
  qty: string;
  unitCostMajor: string;
}

interface PurchaseOrderLinesProps {
  lines: PoLineDraft[];
  products: PurchasesOverviewDto['products'];
  setLines: Dispatch<SetStateAction<PoLineDraft[]>>;
}

const HEAD_NUM = 'h-10 px-2 text-end';
const CELL = 'px-2 py-2';

export function emptyPoLine(key: string): PoLineDraft {
  return { key, productId: '', qty: '1', unitCostMajor: '' };
}

export function isPoLineTouched(line: PoLineDraft): boolean {
  return Boolean(line.productId || line.unitCostMajor.trim());
}

export function isPoLineComplete(line: PoLineDraft): boolean {
  return Boolean(line.productId) && Number(line.qty) > 0 && Number(line.unitCostMajor) > 0;
}

function PurchaseOrderLines({ lines, products, setLines }: PurchaseOrderLinesProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const onAdd = () => setLines((prev) => [...prev, emptyPoLine(`po-${Date.now()}-${prev.length}`)]);
  const lineKeys = useLineEntryKeys(lines.length, onAdd);
  const options = products.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}`, description: String(p.purchaseCost) }));

  function onUpdate(idx: number, patch: Partial<PoLineDraft>) {
    setLines((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function handlePick(idx: number, line: PoLineDraft, productId: string) {
    const picked = products.find((item) => item.id === productId);

    onUpdate(idx, { productId, unitCostMajor: picked?.purchaseCost ? String(picked.purchaseCost) : line.unitCostMajor });
    lineKeys.onPicked();
  }

  function handleMatrixAdd(picks: MatrixLinePick[]) {
    setLines((prev) => mergeMatrixRows(prev, picks, (pick, idx) => ({
      key: `pomx-${Date.now()}-${idx}`, productId: pick.member.id, qty: String(pick.qty),
      unitCostMajor: pick.member.purchaseCost > 0 ? String(pick.member.purchaseCost) : '',
    }), (row) => !isPoLineTouched(row)));
  }

  return (
    <div className="rounded-lg bg-ui-bg-base shadow-elevation-card-rest">
      <div className="flex items-center justify-between gap-2 border-b border-ui-border-base px-4 py-3">
        <h3 className="text-sm font-semibold text-ui-fg-base">{t('order.orderLines')}</h3>
        <div className="flex items-center gap-2">
          <ProductFamilyMatrixAdderButton mode="purchase" onAddRows={handleMatrixAdd} />
          <Button type="button" size="xs" variant="outline" onClick={onAdd}><Plus className="size-3.5" /> {t('actions.addLine')}</Button>
        </div>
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
                  <Combobox ariaLabel={t('order.productAria', { number: idx + 1 })} className="min-w-[220px]" value={line.productId}
                    options={options} onChange={(productId) => handlePick(idx, line, productId)} />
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
                  <IconButton variant="transparent" size="xs" aria-label={t('order.removeLine', { number: idx + 1 })} disabled={lines.length === 1}
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}><Trash2 /></IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableContainer>
    </div>
  );
}

export function PurchaseOrderDrawer({ isOpen, data, onClose }: PurchaseOrderDrawerProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const qc = useQueryClient();
  const [requestApproval, setRequestApproval] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [orderDate, setOrderDate] = useState(data.today);
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PoLineDraft[]>([emptyPoLine('po-1')]);
  const [submitting, setSubmitting] = useState(false);
  const idemKeyRef = useRef(crypto.randomUUID());
  const { formProps, postButtonProps } = usePostingForm(() => handlePost());

  async function handlePost() {
    const touched = lines.filter(isPoLineTouched);
    const validLines = touched.filter(isPoLineComplete).map((l) => ({ productId: l.productId, qty: Number(l.qty), unitCostMajor: l.unitCostMajor.trim() }));

    if (submitting) {
      return;
    }

    if (!supplierId || validLines.length === 0 || validLines.length !== touched.length) {
      toast.error(t('order.validation'));

      return;
    }

    setSubmitting(true);

    try {
      const res = await requestJson<{ purchaseOrder: { poNumber: string } }>('/api/purchases/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': idemKeyRef.current },
        body: JSON.stringify({ supplierId, requestApproval, orderDate, expectedDate: expectedDate || undefined, notes: notes.trim() || undefined, lines: validLines }),
      });

      idemKeyRef.current = crypto.randomUUID();
      await invalidateLedgerQueries(qc);
      toast.success(t('order.created', { number: res.purchaseOrder.poNumber }));
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SheetDialog isOpen={isOpen} onClose={onClose} size="2xl" title={t('order.title')} subtitle={t('order.subtitle')}>
      <form {...formProps} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Combobox label={t('common:fields.supplier')} value={supplierId} onChange={setSupplierId}
              options={data.suppliers.map((s) => ({ value: s.id, label: s.businessName, description: s.accountNumber }))} />
          </div>
          <Input type="date" label={t('order.orderDate')} value={orderDate} onChange={(e) => setOrderDate(e.target.value)} required />
          <Input type="date" label={t('order.expectedDelivery')} value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
          <Input label={t('common:fields.notes')} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('order.memoPlaceholder')} />
        </div>
        <PurchaseOrderLines lines={lines} products={data.products} setLines={setLines} />
        <ReviewOption checked={requestApproval} onChange={setRequestApproval} />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" size="sm" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button {...postButtonProps} size="sm" variant="primary" disabled={submitting}>{submitting ? t('actions.creatingPo') : t('actions.createPurchaseOrder')}</Button>
        </div>
      </form>
    </SheetDialog>
  );
}
