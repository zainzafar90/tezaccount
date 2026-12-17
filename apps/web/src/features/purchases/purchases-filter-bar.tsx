import { PAYMENT_MODES, PURCHASE_REGISTER_OPTIONS } from '@tezaccount/shared';
import type { ReactNode } from 'react';
import type { ParseKeys } from 'i18next';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AsyncEntityCombobox } from '../../components/ui/async-entity-combobox';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SegmentedButtons } from '../masters/directory-filters';
import type { SearchPartyHit } from '../masters/masters-search.api';
import type { PurchasesOverviewDto } from './purchases.types';
import type { NavigateFn } from '../../app/nav-items';
import { useUrlParam } from '../../app/url-state';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { parseIsoDate } from '../../components/ui/date-picker-utils';
import { useRegisterRanges } from '../../components/ui/register-ranges';
import { nextSortState, type SortDir } from '../../components/ui/sortable-header';
import { canViewPurchaseAmounts, hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';

export type PurchaseStatusFilter = 'all' | 'open' | 'paid';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TAB_SECTION = { bills: 'purchases', orders: 'purchase-orders', payments: 'purchase-payments' } as const;
const HALF = 'w-[calc(50%-0.25rem)]';

function validDate(raw: string) {
  return raw.length === 10 && parseIsoDate(raw) ? raw : '';
}

export function usePurchasesFilters(tab: PurchasesTab, onNavigate: NavigateFn) {
  const list = useUrlPagedList('', 50);
  const [rawStatus, setStatus] = useUrlParam('statusFilter', 'all');
  const [rawMode, setMode] = useUrlParam('paymentMode', 'all');
  const [rawFilter, setFilter] = useUrlParam(tab === 'bills' ? 'billType' : 'purchaseStatus', 'all');
  const [supplier, setSupplier] = useUrlParam('supplierId', '');
  const [bank, setBank] = useUrlParam('bankAccountId', '');
  const [rawFrom, setFrom] = useUrlParam('fromDate', '');
  const [rawTo, setTo] = useUrlParam('toDate', '');
  const [sortBy, setSortBy] = useUrlParam('sortBy', 'date');
  const [rawSortDir, setSortDir] = useUrlParam('sortDir', 'desc');
  const { data: session } = useSessionQuery();
  const canFilterCost = canViewPurchaseAmounts(session);
  const canFilterSupplier = hasSessionPermission(session, 'suppliers', 'view');
  const sortDir: SortDir = rawSortDir === 'asc' ? 'asc' : 'desc';
  const filter = PURCHASE_REGISTER_OPTIONS[tab].find(value => value === rawFilter);
  const statusFilter: PurchaseStatusFilter = rawStatus === 'open' || rawStatus === 'paid' ? rawStatus : 'all';
  const paymentMode = PAYMENT_MODES.find(mode => mode === rawMode) ?? 'all';
  const supplierId = UUID.test(supplier) && canFilterSupplier ? supplier : undefined;
  const bankAccountId = tab === 'payments' && UUID.test(bank) ? bank : undefined;
  const dateFrom = validDate(rawFrom);
  const dateTo = validDate(rawTo);
  const ranges = useRegisterRanges({
    documents: tab === 'orders' ? 'numbers' : true, amount: canFilterCost,
    balance: canFilterCost && (tab === 'payments' ? 'unallocated' : tab === 'bills'), resetPage: () => list.setPage(0),
  });

  const resetPage = <T extends string>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    list.setPage(0);
  };

  function handleSort(key: string) {
    const next = nextSortState(sortBy, sortDir, key, key === 'supplier' ? 'asc' : 'desc', { sortBy: 'date', sortDir: 'desc' });

    setSortBy(next.sortBy);
    setSortDir(next.sortDir);
    list.setPage(0);
  }

  function selectTab(next: PurchasesTab) {
    if (next !== tab) {
      onNavigate(TAB_SECTION[next], { q: list.search, fromDate: dateFrom, toDate: dateTo });
    }
  }

  return {
    list, filter, statusFilter, paymentMode, supplierId, bankAccountId, dateFrom, dateTo, sortBy, sortDir,
    ranges, canFilterCost, canFilterSupplier, handleSort, selectTab,
    setFilter: resetPage(setFilter), setStatus: resetPage<PurchaseStatusFilter>(setStatus), setMode: resetPage(setMode),
    setSupplier: resetPage(setSupplier), setBank: resetPage(setBank), setFrom: resetPage(setFrom), setTo: resetPage(setTo),
    params: {
      ...list.params, ...ranges.params, supplierId, bankAccountId, registerOnly: true, slim: true, tab, filter,
      statusFilter: tab === 'bills' && statusFilter !== 'all' ? statusFilter : undefined,
      paymentMode: tab === 'payments' && paymentMode !== 'all' ? paymentMode : undefined,
      dateFrom: dateFrom || undefined, dateTo: dateTo || undefined, sortBy: sortBy || undefined, sortDir,
    },
  };
}

export type PurchasesFilters = ReturnType<typeof usePurchasesFilters>;

export type PurchasesTab = 'bills' | 'orders' | 'payments';

export interface PurchasesFilterBarProps {
  tab: PurchasesTab;
  filters: PurchasesFilters;
  totals: Record<PurchasesTab, number>;
  suppliers: PurchasesOverviewDto['suppliers'];
  bankAccounts: PurchasesOverviewDto['bankAccounts'];
  trailing?: ReactNode;
}

const TABS: ReadonlyArray<readonly [PurchasesTab, ParseKeys<'purchases'>]> = [
  ['orders', 'page.tabs.orders'], ['bills', 'page.tabs.bills'], ['payments', 'page.tabs.payments'],
];

export function PurchasesFilterBar({ tab, filters, totals, suppliers, bankAccounts, trailing }: PurchasesFilterBarProps) {
  const { t } = useTranslation(['purchases', 'common', 'sales']);
  const selected = suppliers.find(item => item.id === filters.supplierId);
  const byTab = {
    bills: [{ value: 'VI', label: t('page.invoiceType') }, { value: 'VC', label: t('page.creditType') }],
    orders: [
      { value: 'pending_approval', label: t('common:status.pending_approval') }, { value: 'rejected', label: t('common:status.rejected') },
      { value: 'approved', label: t('common:status.approved') }, { value: 'partially_fulfilled', label: t('common:status.partially_fulfilled') },
      { value: 'fulfilled', label: t('common:status.fulfilled') }, { value: 'voided', label: t('common:status.voided') },
    ],
    payments: [{ value: 'posted', label: t('common:status.posted') }, { value: 'voided', label: t('common:status.voided') }],
  };
  const filterLabel = tab === 'bills' ? t('page.billType') : t('common:fields.status');
  const all = { value: 'all', label: t('common:choices.all') };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedButtons
          label={t('page.tabs.label')} value={tab} onChange={filters.selectTab}
          options={TABS.map(([id, key]) => ({ id, label: t(key, { total: totals[id] }) }))}
        />
        {trailing}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-56 sm:max-w-xs sm:flex-1">
          <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-ui-fg-muted" />
          <Input value={filters.list.search} maxLength={120} onChange={(e) => filters.list.setSearch(e.target.value)} placeholder={t('page.searchPlaceholder')} hasLeadingIcon />
        </div>

        {filters.canFilterSupplier && (
          <div className="w-full sm:w-52">
            <AsyncEntityCombobox<SearchPartyHit>
              entityType="suppliers" value={filters.supplierId ?? ''} ariaLabel={t('common:fields.supplier')}
              placeholder={t('newBill.searchSupplier')} onSelect={filters.setSupplier}
              fallbackOption={selected && { value: selected.id, label: selected.businessName }}
              mapOption={item => ({ value: item.id, label: item.businessName, description: item.accountNumber })}
            />
          </div>
        )}
        <Select
          className={`${HALF} sm:w-40`} ariaLabel={filterLabel} value={filters.filter ?? 'all'}
          onChange={filters.setFilter} options={[{ value: 'all', label: filterLabel }, ...byTab[tab]]}
        />

        {tab === 'bills' && (
          <Select
            className={`${HALF} sm:w-36`} ariaLabel={t('common:fields.status')} value={filters.statusFilter}
            options={[all, { value: 'open', label: t('page.statusFilter.open') }, { value: 'paid', label: t('page.statusFilter.paid') }]}
            onChange={(val) => filters.setStatus(val as PurchaseStatusFilter)}
          />
        )}

        {tab === 'payments' && (
          <Select
            className={`${HALF} sm:w-40`} ariaLabel={t('payment.method')} value={filters.paymentMode} onChange={filters.setMode}
            options={[all, ...PAYMENT_MODES.map(value => ({ value, label: t(`sales:paymentModes.${value}`) }))]}
          />
        )}

        <Input type="date" aria-label={t('common:fields.from')} value={filters.dateFrom} onChange={(e) => filters.setFrom(e.target.value)} className={`${HALF} sm:w-36`} />
        <Input type="date" aria-label={t('common:fields.to')} value={filters.dateTo} onChange={(e) => filters.setTo(e.target.value)} className={`${HALF} sm:w-36`} />
        {tab === 'payments' && bankAccounts.length > 0 && (
          <Select
            className="w-full sm:w-44" ariaLabel={t('payments.filterAccount')} value={filters.bankAccountId ?? ''} onChange={filters.setBank}
            options={[{ value: '', label: t('payments.columns.cashBank') }, ...bankAccounts.map(account => ({ value: account.id, label: account.name }))]}
          />
        )}
        {filters.ranges.controls}
      </div>
    </div>
  );
}
