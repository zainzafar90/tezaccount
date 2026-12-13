import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { requestJson } from '../../app/http-client';
import { invalidateLedgerQueries } from '../../app/query-keys';
import { Button } from '../../components/ui/button';
import { Combobox } from '../../components/ui/combobox';
import { Input } from '../../components/ui/input';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { ReviewOption } from '../governance/document-review';
import { emptyPoLine, isPoLineComplete, isPoLineTouched, type PoLineDraft } from './purchase-order-line-draft';
import { PurchaseOrderLines } from './purchase-order-lines';
import type { PurchasesOverviewDto } from './purchases.types';
import { apiErrorMessage } from '../../app/api-error-message';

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
  const [lines, setLines] = useState<PoLineDraft[]>([emptyPoLine('po-1')]);
  const [submitting, setSubmitting] = useState(false);
  const idemKeyRef = useRef(crypto.randomUUID());

  async function handlePost() {
    if (submitting) {
      return;
    }

    const touched = lines.filter(isPoLineTouched);
    const validLines = touched
      .filter(isPoLineComplete)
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

        <PurchaseOrderLines
          lines={lines}
          products={data.products}
          onAdd={() => setLines((prev) => [...prev, emptyPoLine(`po-${Date.now()}-${prev.length}`)])}
          onUpdate={(idx, patch) => setLines((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)))}
          onRemove={(idx) => setLines((prev) => prev.filter((_, i) => i !== idx))}
        />

        <ReviewOption checked={requestApproval} onChange={setRequestApproval} />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" size="sm" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button {...postButtonProps} size="sm" variant="primary" disabled={submitting}>
            {submitting ? t('actions.creatingPo') : t('actions.createPurchaseOrder')}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
