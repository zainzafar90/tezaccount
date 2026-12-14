import { PAYMENT_MODES, PURCHASE_REGISTER_OPTIONS } from '@tezaccount/shared';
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

const TAB_SECTION = {
  bills: 'purchases',
  orders: 'purchase-orders',
  payments: 'purchase-payments',
} as const;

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
    const next = nextSortState(sortBy, sortDir, key, key === 'supplier' ? 'asc' : 'desc');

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
      ...list.params,
      ...ranges.params, supplierId, bankAccountId, registerOnly: true, slim: true,
      tab, filter,
      statusFilter: tab === 'bills' && statusFilter !== 'all' ? statusFilter : undefined,
      paymentMode: tab === 'payments' && paymentMode !== 'all' ? paymentMode : undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      sortBy: sortBy || undefined,
      sortDir,
    },
  };
}

export type PurchasesFilters = ReturnType<typeof usePurchasesFilters>;

export type PurchasesTab = 'bills' | 'orders' | 'payments';
