import { useState, type FormEvent } from 'react';
import { Eye, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { UrlPagedList } from '../../app/use-url-paged-list';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import type { JournalRegisterDto } from './accounting.api';
import { useManualJournalMutations } from './accounting.queries';
import { JournalDetailDrawer } from './journal-detail-drawer';

export interface JournalRegisterPanelProps {
  register: JournalRegisterDto;
  list: UrlPagedList;
}

const REVERSIBLE_TYPES = new Set(['JN', 'EP', 'ER', 'TRI', 'TRO']);

export function JournalRegisterPanel({ register, list }: JournalRegisterPanelProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();
  const { reverseJournal } = useManualJournalMutations();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [reverseTarget, setReverseTarget] = useState<{ id: string; voucherNo: string } | null>(null);
  const [reversalDate, setReversalDate] = useState(register.today);
  const [reason, setReason] = useState('');

  async function handleConfirmReverse(e: FormEvent) {
    e.preventDefault();

    if (!reverseTarget) {
      return;
    }

    try {
      const res = await reverseJournal.mutateAsync({
        journalId: reverseTarget.id,
        payload: {
          reversalDate: reversalDate || register.today,
          reason: reason.trim() || `Reversed ${reverseTarget.voucherNo}`,
        },
      });

      toast.success(t('journal.reversed', { voucherNo: res.reversal.reversalVoucherNo }));
      setReverseTarget(null);
      setReason('');
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-[var(--ui-fg-base)]">{t('journal.registerTitle')}</h3>
        <ListSearchInput value={list.search} onChange={list.setSearch} />
      </div>
      {register.filteredTotalDebit !== null && (
        <p className="font-mono-num text-xs text-[var(--ui-fg-muted)]">
          {t('journal.filteredTotal', { count: register.totalEntries, amount: formatDisplayCurrency(register.filteredTotalDebit, currencyPrefix) })}
        </p>
      )}
      <TableContainer>
        <table className="w-full min-w-[700px] table-fixed text-start">
          <colgroup>
            <col style={{ width: '17%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '34%' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: 80 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="px-3.5 py-2.5 text-start">{t('journal.entryNo')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.date')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.memo')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('common:fields.amount')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('common:fields.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {register.journals.map((entry) => {
              const items: ActionMenuItem[] = [];

              if (entry.status === 'posted' && !entry.reversalOfEntryId && REVERSIBLE_TYPES.has(entry.voucherType)) {
                items.push({
                  label: t('journal.reverse'),
                  icon: <RotateCcw />,
                  danger: true,
                  onClick: () => {
                    setReverseTarget({ id: entry.id, voucherNo: entry.voucherNo });
                    setReversalDate(register.today);
                    setReason('');
                  },
                });
              }

              return (
                <tr key={entry.id}>
                  <td className="font-mono-num truncate px-3.5 py-2 font-medium text-[var(--ui-fg-base)]">
                    {entry.voucherNo}
                  </td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-[var(--ui-fg-muted)]">
                    <DateText value={entry.entryDate} />
                  </td>
                  <td className="truncate px-3.5 py-2 text-[var(--ui-fg-subtle)]" title={entry.memo}>{entry.memo}</td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-base)]">
                    {formatDisplayCurrency(entry.totalDebit, currencyPrefix)}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={entry.status} /></td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end">
                    <div className="inline-flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        aria-label={t('journal.view')}
                        title={t('journal.view')}
                        onClick={() => setDetailId(entry.id)}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
                      >
                        <Eye className="size-3.5" />
                      </button>
                      <ActionMenu variant="icon" ariaLabel={`${t('common:fields.actions')} ${entry.voucherNo}`} items={items} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableContainer>

      <PaginationBar page={list.page} pageSize={list.pageSize} total={register.totalEntries} onPageChange={list.setPage} />

      <JournalDetailDrawer journalId={detailId} currencyPrefix={currencyPrefix} onClose={() => setDetailId(null)} />

      <SheetDialog
        isOpen={Boolean(reverseTarget)}
        title={reverseTarget ? t('journal.reverseTitle', { voucherNo: reverseTarget.voucherNo }) : t('journal.reverseTitleBare')}
        subtitle={t('journal.reverseSubtitle')}
        size="md"
        onClose={() => setReverseTarget(null)}
      >
        <form onSubmit={(e) => void handleConfirmReverse(e)} className="space-y-4">
          <Input type="date" label={t('journal.reversalDate')} value={reversalDate} onChange={(e) => setReversalDate(e.target.value)} required />
          <Input label={t('journal.reason')} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('journal.reasonPlaceholder')} required />
          <div className="flex justify-end gap-2 border-t border-[var(--ui-border-base)] pt-3">
            <Button type="button" variant="outline" onClick={() => setReverseTarget(null)}>{t('common:actions.cancel')}</Button>
            <Button type="submit" variant="danger" disabled={reverseJournal.isPending}>
              {reverseJournal.isPending ? t('journal.reversing') : t('journal.confirmReversal')}
            </Button>
          </div>
        </form>
      </SheetDialog>
    </div>
  );
}
