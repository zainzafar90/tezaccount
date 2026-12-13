import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { useManualJournalMutations } from './accounting.queries';

export interface JournalReverseTarget {
  id: string;
  voucherNo: string;
}

export interface JournalReverseDialogProps {
  target: JournalReverseTarget;
  today: string;
  onClose: () => void;
}

export function JournalReverseDialog({ target, today, onClose }: JournalReverseDialogProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const { reverseJournal } = useManualJournalMutations();
  const [reversalDate, setReversalDate] = useState(today);
  const [reason, setReason] = useState('');

  async function handleConfirmReverse(e: FormEvent) {
    e.preventDefault();

    try {
      const res = await reverseJournal.mutateAsync({
        journalId: target.id,
        payload: {
          reversalDate: reversalDate || today,
          reason: reason.trim() || `Reversed ${target.voucherNo}`,
        },
      });

      toast.success(t('journal.reversed', { voucherNo: res.reversal.reversalVoucherNo }));
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <SheetDialog
      isOpen
      title={t('journal.reverseTitle', { voucherNo: target.voucherNo })}
      subtitle={t('journal.reverseSubtitle')}
      size="md"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleConfirmReverse(e)} className="space-y-4">
        <Input type="date" label={t('journal.reversalDate')} value={reversalDate} onChange={(e) => setReversalDate(e.target.value)} required />
        <Input label={t('journal.reason')} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('journal.reasonPlaceholder')} required />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" disabled={reverseJournal.isPending}>
            {reverseJournal.isPending ? t('journal.reversing') : t('journal.confirmReversal')}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
