import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { LcRow } from './lc-register-card';
import { useManufacturingMutations } from './manufacturing.queries';

export interface LcSettleDialogProps {
  lc: LcRow | null;
  today: string;
  baseCurrency: string;
  cost: (amount: number, currency?: string) => string;
  onClose: () => void;
}

export function LcSettleDialog({ lc, today, baseCurrency, cost, onClose }: LcSettleDialogProps) {
  const { t } = useTranslation(['manufacturing', 'common']);
  const { settleLc } = useManufacturingMutations();
  const [draft, setDraft] = useState<{ id: string; date: string; rate: string } | null>(null);
  const current = lc && draft?.id === lc.id ? draft : null;
  const settledDate = current?.date ?? today;
  const settlementRate = current?.rate ?? (lc ? String(lc.exchangeRate) : '');

  function update(next: { date?: string; rate?: string }) {
    if (lc) {
      setDraft({ id: lc.id, date: next.date ?? settledDate, rate: next.rate ?? settlementRate });
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();

    if (!lc) {
      return;
    }

    try {
      const res = await settleLc.mutateAsync({
        id: lc.id,
        body: { settledDate: settledDate || today, settlementRate: settlementRate.trim() },
      });

      toast.success(t('page.toast.lcSettled', { lcNumber: res.lc.lcNumber }));
      setDraft(null);
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  function close() {
    setDraft(null);
    onClose();
  }

  return (
    <SheetDialog
      isOpen={Boolean(lc)}
      onClose={close}
      title={lc ? t('page.lc.settleTitle', { number: lc.lcNumber }) : t('page.lc.settle')}
      subtitle={t('page.lc.settleEffect')}
      size="md"
    >
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <div className="grid grid-cols-2 gap-3">
          <Input type="date" label={t('page.lc.settleDate')} value={settledDate} onChange={(e) => update({ date: e.target.value })} required />
          <Input label={t('page.lc.settleRate', { from: lc?.currencyCode, to: baseCurrency })} value={settlementRate}
            onChange={(e) => update({ rate: e.target.value })} isMono required />
        </div>
        {lc && (
          <p className="rounded-lg bg-ui-bg-subtle px-3 py-2 font-mono-num text-sm text-ui-fg-subtle">
            {t('page.lc.values', { amount: cost(lc.foreignAmount, lc.currencyCode), base: cost(lc.baseAmount) })}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={close}>{t('common:actions.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={settleLc.isPending}>{t('page.lc.settle')}</Button>
        </div>
      </form>
    </SheetDialog>
  );
}
