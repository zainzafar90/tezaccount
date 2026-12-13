import { useState } from 'react';
import type { ParseKeys } from 'i18next';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { AccountFormDrawer, type EditableAccountSeed } from './account-form-drawer';
import { AccountingTabs } from './accounting-tabs';
import { CoaAccountsTable } from './coa-accounts-table';
import { useChartOfAccounts } from './accounts.queries';

type CoaTabKey = ParseKeys<['accounting', 'common']>;

const CATEGORY_TABS: Array<{ id: string; labelKey: CoaTabKey }> = [
  { id: 'all', labelKey: 'common:choices.all' },
  { id: 'asset', labelKey: 'tabs.assets' },
  { id: 'liability', labelKey: 'tabs.liabilities' },
  { id: 'equity', labelKey: 'tabs.equity' },
  { id: 'income', labelKey: 'tabs.income' },
  { id: 'expense', labelKey: 'tabs.expenses' },
];

export function CoaManagerPanel() {
  const { t } = useTranslation(['accounting', 'common']);
  const coaQuery = useChartOfAccounts();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<EditableAccountSeed | null>(null);

  if (coaQuery.isError) {
    return (
      <ContainerSection>
        <QueryErrorState title={t('coa.loadFailed', { message: apiErrorMessage(coaQuery.error) })} onRetry={() => void coaQuery.refetch()} />
      </ContainerSection>
    );
  }

  if (coaQuery.isPending || !coaQuery.data) {
    return <ContainerSection className="py-10 text-center text-sm text-ui-fg-muted">{t('coa.loading')}</ContainerSection>;
  }

  const data = coaQuery.data;
  const q = search.trim().toLowerCase();
  const rows = data.accounts.filter((a) => {
    if (category !== 'all' && a.category !== category) {
      return false;
    }

    if (!q) {
      return true;
    }

    return a.code.toLowerCase().includes(q) || a.name.toLowerCase().includes(q) || a.sectionName.toLowerCase().includes(q);
  });

  function openCreate() {
    setEditing(null);
    setDrawerOpen(true);
  }

  function openEdit(seed: EditableAccountSeed) {
    setEditing(seed);
    setDrawerOpen(true);
  }

  return (
    <>
      <ContainerSection className="flex flex-wrap items-center justify-between gap-3">
        <AccountingTabs
          ariaLabel={t('coa.categoriesAria')}
          active={category}
          onChange={setCategory}
          tabs={CATEGORY_TABS.map((tab) => ({ id: tab.id, label: t(tab.labelKey) }))}
        />
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <ListSearchInput value={search} onChange={setSearch} placeholder={t('coa.searchPlaceholder')} />
          <Button size="sm" variant="outline" onClick={openCreate} className="shrink-0">
            <Plus className="size-4" />
            <span>{t('coa.newAccount')}</span>
          </Button>
        </div>
      </ContainerSection>

      <CoaAccountsTable rows={rows} onEdit={openEdit} />

      {drawerOpen && (
        <AccountFormDrawer
          isOpen
          sections={data.sections}
          today={data.today}
          editing={editing}
          onClose={() => setDrawerOpen(false)}
        />
      )}
    </>
  );
}
