import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';

export type ApprovalDecision = 'approved' | 'rejected';

export interface ApprovalDecisionDialogProps {
  decision: ApprovalDecision;
  itemLabel: string;
  pending: boolean;
  onConfirm: (notes: string) => void;
  onClose: () => void;
}

export function ApprovalDecisionDialog({ decision, itemLabel, pending, onConfirm, onClose }: ApprovalDecisionDialogProps) {
  const { t } = useTranslation(['governance', 'common']);
  const [notes, setNotes] = useState('');
  const approving = decision === 'approved';

  return (
    <SheetDialog
      isOpen
      size="md"
      title={approving ? t('approvals.dialog.approveTitle') : t('approvals.dialog.rejectTitle')}
      subtitle={itemLabel}
      onClose={() => !pending && onClose()}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(notes);
        }}
      >
        <Input
          id="approval-note"
          label={t('approvals.dialog.note')}
          value={notes}
          maxLength={500}
          placeholder={t('approvals.notePlaceholder')}
          onChange={(e) => setNotes(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" size="sm" variant={approving ? 'primary' : 'danger'} disabled={pending}>
            {approving ? t('approvals.approve') : t('approvals.reject')}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
