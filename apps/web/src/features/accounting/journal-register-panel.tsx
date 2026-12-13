import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { UrlPagedList } from '../../app/use-url-paged-list';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import type { JournalRegisterDto } from './accounting.api';
import { JournalDetailDrawer } from './journal-detail-drawer';
import { JournalRegisterTable } from './journal-register-table';
import { JournalReverseDialog, type JournalReverseTarget } from './journal-reverse-dialog';

export interface JournalRegisterPanelProps {
  register: JournalRegisterDto;
  list: UrlPagedList;
}

export function JournalRegisterPanel({ register, list }: JournalRegisterPanelProps) {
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
