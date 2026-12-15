import { documentReviewTypes, isDocumentReview, type ReviewTarget } from '@tezaccount/shared';
import { useState } from 'react';
import { Check, FileSearch, X } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { StatusDot, type BadgeColor } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { useSessionQuery } from '../auth/auth.queries';
import type { GovernanceApprovalDto } from './governance.api';
import { formatEntity } from './audit-filters';
import { DocumentReviewDialog } from './document-review';
import { useGovernanceMutations } from './governance.queries';
import { apiErrorMessage } from '../../app/api-error-message';

type ApprovalDecision = 'approved' | 'rejected';
type ApprovalStatusKey = 'pending' | 'approved' | 'rejected';

const PAGE_SIZE = 25;

const APPROVAL_COLORS: Record<string, BadgeColor> = {
  pending: 'amber',
  approved: 'emerald',
  rejected: 'rose',
};

export interface ApprovalsPanelProps {
  approvals: GovernanceApprovalDto[];
}

const REVIEW_TYPES: Record<string, ReviewTarget['type']> = { [documentReviewTypes.PO]: 'PO', [documentReviewTypes.SQ]: 'SQ' };

interface ApprovalDecisionDialogProps {
  decision: ApprovalDecision;
  itemLabel: string;
  pending: boolean;
  onConfirm: (notes: string) => void;
  onClose: () => void;
}

function ApprovalDecisionDialog({ decision, itemLabel, pending, onConfirm, onClose }: ApprovalDecisionDialogProps) {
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

export function ApprovalsPanel({ approvals }: ApprovalsPanelProps) {
  const { t } = useTranslation(['governance', 'common']);
  const { t: tc } = useTranslation('common');
  const [page, setPage] = useState(0);
  const [reviewing, setReviewing] = useState<ReviewTarget | null>(null);
  const [deciding, setDeciding] = useState<{ approval: GovernanceApprovalDto; decision: ApprovalDecision } | null>(null);
  const { decideApproval } = useGovernanceMutations();
  const session = useSessionQuery();
  const canDecide = session.data?.actorRole === 'owner' || session.data?.actorRole === 'manager';
  const pageCount = Math.max(1, Math.ceil(approvals.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = approvals.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  function entityLabel(raw: string): string {
    return t(`approvals.entities.${raw}` as ParseKeys<'governance'>, { defaultValue: formatEntity(raw) });
  }

  function statusLabel(status: string): string {
    return t(`approvals.status.${status as ApprovalStatusKey}`, { defaultValue: formatEntity(status) });
  }

  async function decide(approvalId: string, decision: ApprovalDecision, notes: string) {
    try {
      await decideApproval.mutateAsync({ approvalId, decision, notes: notes.trim() || undefined });
      toast.success(decision === 'approved' ? t('approvals.toast.approved') : t('approvals.toast.rejected'));
      setDeciding(null);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-56 min-w-48">{t('approvals.item')}</TableHeaderCell>
              <TableHeaderCell className="w-48 min-w-40">{t('approvals.requestedBy')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('common:fields.notes')}</TableHeaderCell>
              <TableHeaderCell className="w-40">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {pageRows.length === 0 && <TableEmptyRow colSpan={5}>{t('approvals.empty')}</TableEmptyRow>}
            {pageRows.map((a) => {
              const pending = a.status === 'pending';
              const document = isDocumentReview(a.entityType);
              const decidable = pending && !document && canDecide;

              return (
                <TableRow key={a.id}>
                  <TableCell className="font-medium text-ui-fg-base">{entityLabel(a.entityType)}</TableCell>
                  <TableCell className="max-w-48 truncate" title={a.requestedByName}>{a.requestedByName}</TableCell>
                  <TableCell className="max-w-72 truncate" title={a.notes ?? undefined}>{a.notes ?? '—'}</TableCell>
                  <TableCell>
                    <StatusDot color={APPROVAL_COLORS[a.status] ?? 'amber'}>{statusLabel(a.status)}</StatusDot>
                    {pending && !document && !canDecide && <p className="text-xs text-ui-fg-muted">{t('approvals.awaitingManager')}</p>}
                  </TableCell>
                  <TableActionsCell>
                    <RowActionMenu
                      groups={[
                        [pending && document && {
                          label: tc('review.title'), icon: <FileSearch />, onClick: () => setReviewing({ type: REVIEW_TYPES[a.entityType] ?? 'SO', id: a.entityId }),
                        }],
                        [decidable && { label: t('approvals.approve'), icon: <Check />, onClick: () => setDeciding({ approval: a, decision: 'approved' }) }],
                        [decidable && { label: t('approvals.reject'), icon: <X />, danger: true, onClick: () => setDeciding({ approval: a, decision: 'rejected' }) }],
                      ]}
                    />
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={approvals.length} onPageChange={setPage} />
      {reviewing && <DocumentReviewDialog target={reviewing} onClose={() => setReviewing(null)} />}
      {deciding && (
        <ApprovalDecisionDialog
          decision={deciding.decision}
          itemLabel={entityLabel(deciding.approval.entityType)}
          pending={decideApproval.isPending}
          onConfirm={(notes) => void decide(deciding.approval.id, deciding.decision, notes)}
          onClose={() => setDeciding(null)}
        />
      )}
    </>
  );
}
