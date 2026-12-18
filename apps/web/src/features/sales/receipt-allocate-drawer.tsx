import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { useAllocateReceiptAdvanceMutation } from './sales-register.queries';
import { apiErrorMessage } from '../../app/api-error-message';

export interface AllocateAdvanceTarget {
  receiptId: string;
  voucherNo: string;
  customerName: string;
  unallocated: number;
  defaultDate: string;
}

export function ReceiptAllocateDrawer({
  target,
  currencyPrefix,
  onClose,
}: {
  target: AllocateAdvanceTarget | null;
  currencyPrefix: string;
  onClose: () => void;
}) {
  const { t } = useTranslation(['sales', 'common']);
  const [allocationDate, setAllocationDate] = useState(target?.defaultDate ?? '');
  const [allocationMode, setAllocationMode] = useState<'pro_rata' | 'priority_waterfall'>('pro_rata');
  const allocMut = useAllocateReceiptAdvanceMutation();
  const idemKeyRef = useRef(crypto.randomUUID());

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!target) {
      return;
    }

    try {
      const res = await allocMut.mutateAsync({
        receiptId: target.receiptId,
        payload: {
          allocationDate: allocationDate || target.defaultDate,
          allocationMode,
          idempotencyKey: idemKeyRef.current,
        },
      });

      idemKeyRef.current = crypto.randomUUID();
      toast.success(t('allocate.toast.applied', { amount: isolateLtr(formatDisplayCurrency(res.allocation.appliedAmount, currencyPrefix)) }));
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <SheetDialog
      isOpen={Boolean(target)}
      title={target ? t('allocate.titleWithNo', { voucherNo: target.voucherNo }) : t('allocate.title')}
      subtitle={target ? t('allocate.subtitle', { customer: target.customerName, amount: isolateLtr(formatDisplayCurrency(target.unallocated, currencyPrefix)) }) : undefined}
      size="md"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <Input type="date" label={t('allocate.allocationDate')} value={allocationDate} onChange={(e) => setAllocationDate(e.target.value)} required />
        <Select
          label={t('record.form.splitMethod')}
          value={allocationMode}
          onChange={(v) => setAllocationMode(v as 'pro_rata' | 'priority_waterfall')}
          options={[
            { value: 'pro_rata', label: t('record.form.proRata') },
            { value: 'priority_waterfall', label: t('record.form.priorityOrder') },
          ]}
        />
        <p className="text-xs text-ui-fg-muted">
          {t('allocate.hint')}
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" disabled={allocMut.isPending}>
            {allocMut.isPending ? t('allocate.applying') : t('allocate.applyToOpen')}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
