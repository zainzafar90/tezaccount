import { useState } from 'react';
import type { ParseKeys } from 'i18next';
import { Pencil, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { ActionMenu } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { TableContainer } from '../../components/ui/table-container';
import { AccountFormDrawer, type EditableAccountSeed } from './account-form-drawer';
import { categoryLabel } from './accounting-labels';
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
  const { currencyPrefix } = useLocale();
  const coaQuery = useChartOfAccounts();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<EditableAccountSeed | null>(null);

  if (coaQuery.isError) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-rose-500/20 bg-rose-500/10 p-4 text-[13px] text-rose-700 dark:text-rose-300">
        <span>{t('coa.loadFailed', { message: apiErrorMessage(coaQuery.error) })}</span>
        <Button size="xs" variant="outline" onClick={() => void coaQuery.refetch()}>{t('common:actions.retry')}</Button>
      </div>
    );
  }

  if (coaQuery.isPending || !coaQuery.data) {
    return <div className="py-8 text-center text-[13px] text-[var(--ui-fg-muted)]">{t('coa.loading')}</div>;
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_TABS.map((tab) => (
            <Button
              key={tab.id}
              size="xs"
              variant={category === tab.id ? 'dark' : 'outline'}
              onClick={() => setCategory(tab.id)}
            >
              {t(tab.labelKey)}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <ListSearchInput value={search} onChange={setSearch} ariaLabel={t('coa.searchAria')} placeholder={t('coa.searchPlaceholder')} />
          <Button size="sm" variant="primary" onClick={openCreate}>
            <Plus className="size-3.5" />
            <span>{t('coa.newAccount')}</span>
          </Button>
        </div>
      </div>

      <TableContainer>
        <table className="w-full min-w-[680px] table-fixed text-start">
          <colgroup>
            <col style={{ width: '12%' }} />
            <col style={{ width: '38%' }} />
            <col style={{ width: '24%' }} />
            <col style={{ width: '18%' }} />
            <col style={{ width: 64 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.code')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('coa.columns.accountSection')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('coa.columns.typeFlags')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('coa.columns.liveBalance')}</th>
              <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">
                  {t('coa.empty')}
                </td>
              </tr>
            ) : (
              rows.map((acct) => (
                <tr key={acct.id} className={acct.status === 'inactive' ? 'opacity-50' : ''}>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 font-medium text-[var(--ui-fg-base)]">
                    {acct.code}
                  </td>
                  <td className="px-3.5 py-2">
                    <p className="truncate font-medium text-[var(--ui-fg-base)]" title={acct.name}>{acct.name}</p>
                    <p className="truncate text-xs text-[var(--ui-fg-muted)]">
                      {acct.sectionCode} · {acct.sectionName}
                      {acct.bankName ? ` · ${acct.bankName}` : ''}
                    </p>
                  </td>
                  <td className="px-3.5 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge color="zinc">{categoryLabel(t, acct.category)}</Badge>
                      {acct.isBankOrCash && <Badge color="emerald">{t('coa.bankCash')}</Badge>}
                      {acct.isControlAccount && <Badge color="sky">{t('coa.control')}</Badge>}
                      {acct.status === 'inactive' && <Badge color="rose">{t('coa.inactive')}</Badge>}
                    </div>
                  </td>
                  <td className={`font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium ${acct.balance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[var(--ui-fg-base)]'}`}>
                    {formatDisplayCurrency(acct.balance, currencyPrefix)}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end">
                    <ActionMenu
                      variant="icon"
                      ariaLabel={`${t('common:fields.actions')} ${acct.code}`}
                      items={[{ label: t('common:actions.edit'), icon: <Pencil />, onClick: () => openEdit(acct) }]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>

      {drawerOpen && (
        <AccountFormDrawer
          isOpen
          sections={data.sections}
          today={data.today}
          editing={editing}
          onClose={() => setDrawerOpen(false)}
        />
      )}
    </div>
  );
}
