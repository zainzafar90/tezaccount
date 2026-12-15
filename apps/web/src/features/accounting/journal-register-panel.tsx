import { useState, type FormEvent } from 'react';
import { Eye, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { UrlPagedList } from '../../app/use-url-paged-list';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import { Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { useManualJournalMutations } from './accounting.queries';
import type { JournalRegisterDto } from './accounting.types';
import { JournalDetailDrawer } from './journal-detail-drawer';

type JournalRegisterRow = JournalRegisterDto['journals'][number];

interface JournalReverseTarget {
  id: string;
  voucherNo: string;
}

const REVERSIBLE_TYPES = new Set(['JN', 'EP', 'ER', 'TRI', 'TRO']);

function isReversible(entry: JournalRegisterRow): boolean {
  return entry.status === 'posted' && !entry.reversalOfEntryId && REVERSIBLE_TYPES.has(entry.voucherType);
}

function JournalReverseDialog({ target, today, onClose }: { target: JournalReverseTarget; today: string; onClose: () => void }) {
  const { t } = useTranslation(['accounting', 'common']);
  const { reverseJournal } = useManualJournalMutations();
  const [reversalDate, setReversalDate] = useState(today);
  const [reason, setReason] = useState('');

  async function handleConfirmReverse(e: FormEvent) {
    e.preventDefault();

    try {
      const res = await reverseJournal.mutateAsync({
        journalId: target.id,
        payload: { reversalDate: reversalDate || today, reason: reason.trim() || `Reversed ${target.voucherNo}` },
      });

      toast.success(t('journal.reversed', { voucherNo: res.reversal.reversalVoucherNo }));
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <SheetDialog isOpen title={t('journal.reverseTitle', { voucherNo: target.voucherNo })} subtitle={t('journal.reverseSubtitle')} size="md" onClose={onClose}>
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

function JournalRegisterTable({ journals, currencyPrefix, onView, onReverse }: {
  journals: JournalRegisterRow[];
  currencyPrefix: string;
  onView: (entry: JournalRegisterRow) => void;
  onReverse: (entry: JournalRegisterRow) => void;
}) {
  const { t } = useTranslation(['accounting', 'common']);

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="min-w-48">{t('journal.entryNo')}</TableHeaderCell>
            <TableHeaderCell className="w-32">{t('common:fields.date')}</TableHeaderCell>
            <TableHeaderCell className="min-w-56">{t('common:fields.memo')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-40">{t('common:fields.amount')}</TableHeaderCell>
            <TableHeaderCell className="w-36">{t('common:fields.status')}</TableHeaderCell>
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {journals.length === 0 && <TableEmptyRow colSpan={6}>{t('journal.empty')}</TableEmptyRow>}
          {journals.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell>
                <button
                  type="button"
                  onClick={() => onView(entry)}
                  className="cursor-pointer rounded-sm font-mono-num font-medium text-ui-fg-base outline-none hover:text-ui-fg-interactive focus-visible:shadow-borders-focus"
                >
                  {entry.voucherNo}
                </button>
              </TableCell>
              <TableCell className="font-mono-num"><DateText value={entry.entryDate} /></TableCell>
              <TableCell className="max-w-sm truncate" title={entry.memo}>{entry.memo}</TableCell>
              <TableCell isNumeric className="text-ui-fg-base">{formatDisplayCurrency(entry.totalDebit, currencyPrefix)}</TableCell>
              <TableCell><StatusBadge status={entry.status} /></TableCell>
              <TableActionsCell>
                <RowActionMenu
                  groups={[
                    [{ label: t('journal.view'), icon: <Eye />, onClick: () => onView(entry) }],
                    [isReversible(entry) && { label: t('journal.reverse'), icon: <RotateCcw />, danger: true, onClick: () => onReverse(entry) }],
                  ]}
                />
              </TableActionsCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function JournalRegisterPanel({ register, list }: { register: JournalRegisterDto; list: UrlPagedList }) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [reverseTarget, setReverseTarget] = useState<JournalReverseTarget | null>(null);
  const subtitle = register.filteredTotalDebit === null
    ? undefined
    : t('journal.filteredTotal', { count: register.totalEntries, amount: formatDisplayCurrency(register.filteredTotalDebit, currencyPrefix) });

  return (
    <Container>
      <ContainerHeader title={t('journal.registerTitle')} subtitle={subtitle} />
      <ContainerSection className="flex justify-end">
        <ListSearchInput value={list.search} onChange={list.setSearch} />
      </ContainerSection>
      <JournalRegisterTable
        journals={register.journals}
        currencyPrefix={currencyPrefix}
        onView={(entry) => setDetailId(entry.id)}
        onReverse={(entry) => setReverseTarget({ id: entry.id, voucherNo: entry.voucherNo })}
      />
      <PaginationBar flush page={list.page} pageSize={list.pageSize} total={register.totalEntries} onPageChange={list.setPage} />

      <JournalDetailDrawer journalId={detailId} currencyPrefix={currencyPrefix} onClose={() => setDetailId(null)} />
      {reverseTarget && <JournalReverseDialog target={reverseTarget} today={register.today} onClose={() => setReverseTarget(null)} />}
    </Container>
  );
}
