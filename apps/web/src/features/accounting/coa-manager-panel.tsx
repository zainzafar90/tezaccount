import { useState } from 'react';
import type { ParseKeys } from 'i18next';
import { Pencil, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { ContainerSection } from '../../components/ui/container';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { AccountFormDrawer, type EditableAccountSeed } from './account-form-drawer';
import { AccountingTabs } from './accounting-toolbar';
import { categoryLabel, type CoaAccountDto } from './accounting.types';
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

function CoaAccountsTable({ rows, onEdit }: { rows: CoaAccountDto[]; onEdit: (account: CoaAccountDto) => void }) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="w-28">{t('common:fields.code')}</TableHeaderCell>
            <TableHeaderCell className="min-w-64">{t('coa.columns.accountSection')}</TableHeaderCell>
            <TableHeaderCell className="min-w-52">{t('coa.columns.typeFlags')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-40">{t('coa.columns.liveBalance')}</TableHeaderCell>
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <TableEmptyRow colSpan={5}>{t('coa.empty')}</TableEmptyRow>}
          {rows.map((acct) => {
            const inactive = acct.status === 'inactive';
            const section = `${acct.sectionCode} · ${acct.sectionName}${acct.bankName ? ` · ${acct.bankName}` : ''}`;

            return (
              <TableRow key={acct.id}>
                <TableCell className="font-mono-num font-medium text-ui-fg-base">{acct.code}</TableCell>
                <TableCell className="max-w-96">
                  <p title={acct.name} className={cn('truncate font-medium', inactive ? 'text-ui-fg-muted' : 'text-ui-fg-base')}>
                    {acct.name}
                  </p>
                  <p title={section} className="truncate text-xs text-ui-fg-muted">{section}</p>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Badge color="zinc">{categoryLabel(t, acct.category)}</Badge>
                    {acct.isBankOrCash && <Badge color="emerald">{t('coa.bankCash')}</Badge>}
                    {acct.isControlAccount && <Badge color="sky">{t('coa.control')}</Badge>}
                    {inactive && <Badge color="rose">{t('coa.inactive')}</Badge>}
                  </div>
                </TableCell>
                <TableCell isNumeric className={cn('font-medium', acct.balance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ui-fg-base')}>
                  {formatDisplayCurrency(acct.balance, currencyPrefix)}
                </TableCell>
                <TableActionsCell>
                  <RowActionMenu groups={[[{ label: t('common:actions.edit'), icon: <Pencil />, onClick: () => onEdit(acct) }]]} />
                </TableActionsCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function CoaManagerPanel() {
  const { t } = useTranslation(['accounting', 'common']);
  const coaQuery = useChartOfAccounts();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<EditableAccountSeed | null>(null);

  if (coaQuery.isError) {
    return <ContainerSection><QueryErrorState title={t('coa.loadFailed', { message: apiErrorMessage(coaQuery.error) })} onRetry={() => void coaQuery.refetch()} /></ContainerSection>;
  }

  if (coaQuery.isPending || !coaQuery.data) {
    return <ContainerSection className="py-10 text-center text-sm text-ui-fg-muted">{t('coa.loading')}</ContainerSection>;
  }

  const data = coaQuery.data;
  const q = search.trim().toLowerCase();
  const rows = data.accounts.filter((a) => {
    const inCategory = category === 'all' || a.category === category;

    return inCategory && (!q || [a.code, a.name, a.sectionName].some((v) => v.toLowerCase().includes(q)));
  });

  function openDrawer(seed: EditableAccountSeed | null) {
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
          <Button size="sm" variant="outline" onClick={() => openDrawer(null)} className="shrink-0">
            <Plus className="size-4" />
            <span>{t('coa.newAccount')}</span>
          </Button>
        </div>
      </ContainerSection>

      <CoaAccountsTable rows={rows} onEdit={openDrawer} />

      {drawerOpen && (
        <AccountFormDrawer isOpen sections={data.sections} today={data.today} editing={editing} onClose={() => setDrawerOpen(false)} />
      )}
    </>
  );
}
