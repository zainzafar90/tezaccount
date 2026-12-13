import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { requestJson } from '../../app/http-client';
import { invalidateLedgerQueries } from '../../app/query-keys';
import { Button } from '../../components/ui/button';
import { Combobox } from '../../components/ui/combobox';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { ReviewOption } from '../governance/document-review';
import type { PurchasesOverviewDto } from './purchases.types';

interface PoLineDraft {
  key: string;
  productId: string;
  qty: string;
  unitCostMajor: string;
}

export interface PurchaseOrderDrawerProps {
  isOpen: boolean;
  data: PurchasesOverviewDto;
  onClose: () => void;
}

export function PurchaseOrderDrawer({ isOpen, data, onClose }: PurchaseOrderDrawerProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const qc = useQueryClient();
  const [requestApproval, setRequestApproval] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [orderDate, setOrderDate] = useState(data.today);
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PoLineDraft[]>([
    { key: 'po-1', productId: '', qty: '1', unitCostMajor: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const idemKeyRef = useRef(crypto.randomUUID());
  const prodRefs = useRef<Map<number, HTMLInputElement>>(new Map());
  const qtyRefs = useRef<Map<number, HTMLInputElement>>(new Map());
  const pendingFocusRow = useRef<number | null>(null);

  useEffect(() => {
    const row = pendingFocusRow.current;

    if (row === null || row >= lines.length) {
      return;
    }

    pendingFocusRow.current = null;
    const input = prodRefs.current.get(row);

    input?.focus();
    input?.select();
  }, [lines.length]);

  function addLineAndFocus() {
    pendingFocusRow.current = lines.length;
    setLines((prev) => [...prev, { key: `po-${Date.now()}-${prev.length}`, productId: '', qty: '1', unitCostMajor: '' }]);
  }

  async function handlePost() {
    if (submitting) {
      return;
    }

    const touched = lines.filter((l) => l.productId || l.unitCostMajor.trim());
    const validLines = touched
      .filter((l) => l.productId && Number(l.qty) > 0 && Number(l.unitCostMajor) > 0)
      .map((l) => ({ productId: l.productId, qty: Number(l.qty), unitCostMajor: l.unitCostMajor.trim() }));

    if (!supplierId || validLines.length === 0 || validLines.length !== touched.length) {
      toast.error(t('order.validation'));

      return;
    }

    setSubmitting(true);

    try {
      const res = await requestJson<{ purchaseOrder: { poNumber: string } }>('/api/purchases/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': idemKeyRef.current },
        body: JSON.stringify({
          supplierId, requestApproval,
          orderDate,
          expectedDate: expectedDate || undefined,
          notes: notes.trim() || undefined,
          lines: validLines,
        }),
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

  const { formProps, postButtonProps } = usePostingForm(() => handlePost());

  return (
    <SheetDialog isOpen={isOpen} onClose={onClose} size="2xl" title={t('order.title')} subtitle={t('order.subtitle')}>
      <form {...formProps} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Combobox
              label={t('common:fields.supplier')}
              value={supplierId}
              options={data.suppliers.map((s) => ({ value: s.id, label: s.businessName, description: s.accountNumber }))}
              onChange={setSupplierId}
            />
          </div>
          <Input type="date" label={t('order.orderDate')} value={orderDate} onChange={(e) => setOrderDate(e.target.value)} required />
          <Input type="date" label={t('order.expectedDelivery')} value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
          <Input label={t('common:fields.notes')} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('order.memoPlaceholder')} />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--ui-fg-subtle)]">{t('order.orderLines')}</span>
            <Button type="button" size="xs" variant="outline" onClick={addLineAndFocus}>
              <Plus className="size-3" /> {t('actions.addLine')}
            </Button>
          </div>
          {lines.map((line, idx) => (
            <div key={line.key} className="grid grid-cols-12 items-end gap-2">
              <div className="col-span-6">
                <Combobox
                  ariaLabel={t('order.productAria', { number: idx + 1 })}
                  value={line.productId}
                  inputRef={(el) => {
                    if (el) {
                      prodRefs.current.set(idx, el);
                    } else {
                      prodRefs.current.delete(idx);
                    }
                  }}
                  options={data.products.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}`, description: String(p.purchaseCost) }))}
                  onCommitSelect={() => {
                    globalThis.requestAnimationFrame(() => {
                      const q = qtyRefs.current.get(idx);

                      q?.focus();
                      q?.select();
                    });
                  }}
                  onChange={(productId) => {
                    const p = data.products.find((item) => item.id === productId);

                    setLines((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, productId, unitCostMajor: p?.purchaseCost ? String(p.purchaseCost) : row.unitCostMajor } : row))
                    );
                  }}
                />
              </div>
              <div className="col-span-2">
                <Input
                  ref={(el) => {
                    if (el) {
                      qtyRefs.current.set(idx, el);
                    } else {
                      qtyRefs.current.delete(idx);
                    }
                  }}
                  type="number" min="1" step="1" inputMode="numeric" value={line.qty}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setLines((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))}
                  isMono
                />
              </div>
              <div className="col-span-3">
                <Input
                  placeholder={t('order.unitCost')} value={line.unitCostMajor}
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => {
                    const ime = e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229;
                    const unmodified = !ime && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;

                    if (unmodified && (e.key === 'Tab' || e.key === 'Enter') && line.productId && idx === lines.length - 1) {
                      e.preventDefault();
                      e.stopPropagation();
                      addLineAndFocus();
                    }
                  }}
                  onChange={(e) => setLines((prev) => prev.map((r, i) => (i === idx ? { ...r, unitCostMajor: e.target.value } : r)))}
                  isMono
                />
              </div>
              <div className="col-span-1 text-end">
                <Button type="button" size="xs" variant="ghost" disabled={lines.length === 1} aria-label={t('common:actions.remove')} onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}>
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <ReviewOption checked={requestApproval} onChange={setRequestApproval} />
        <div className="flex justify-end gap-2 border-t border-[var(--ui-border-base)] pt-3">
          <Button type="button" size="sm" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button {...postButtonProps} size="sm" variant="primary" disabled={submitting}>
            {submitting ? t('actions.creatingPo') : t('actions.createPurchaseOrder')}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
