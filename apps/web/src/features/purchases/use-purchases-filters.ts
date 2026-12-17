import { PAYMENT_MODES, PURCHASE_REGISTER_OPTIONS } from '@tezaccount/shared';
import type { NavigateFn } from '../../app/nav-items';
import { parseCsvValues } from '../../app/url-list-param';
import { useUrlParam } from '../../app/url-state';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { parseIsoDate } from '../../components/ui/date-picker-utils';
import { useRegisterRanges } from '../../components/ui/register-ranges';
import type { SelectOption } from '../../components/ui/select';
import { nextSortState, type SortDir } from '../../components/ui/sortable-header';
import { canViewPurchaseAmounts, hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useMastersSearch, type SearchPartyHit } from '../masters/masters-search.api';

export type PurchaseStatusFilter = 'all' | 'open' | 'paid';

export type PurchasesTab = 'bills' | 'orders' | 'payments';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAB_SECTION = { bills: 'purchases', orders: 'purchase-orders', payments: 'purchase-payments' } as const;

function validDate(raw: string) {
  return raw.length === 10 && parseIsoDate(raw) ? raw : '';
}

export function usePurchasesFilters(tab: PurchasesTab, onNavigate: NavigateFn) {
  const list = useUrlPagedList('', 50);
  const [rawStatus, setStatus] = useUrlParam('statusFilter', '');
  const [rawMode, setMode] = useUrlParam('paymentMode', '');
  const [rawFilter, setFilter] = useUrlParam(tab === 'bills' ? 'billType' : 'purchaseStatus', '');
  const [supplierKey, setSupplierKey] = useUrlParam('supplierIds', '');
  const [singleSupplier, setSingleSupplier] = useUrlParam('supplierId', '');
  const [bank, setBank] = useUrlParam('bankAccountId', '');
  const [rawFrom, setFrom] = useUrlParam('fromDate', '');
  const [rawTo, setTo] = useUrlParam('toDate', '');
  const [sortBy, setSortBy] = useUrlParam('sortBy', 'date');
  const [rawSortDir, setSortDir] = useUrlParam('sortDir', 'desc');
  const { data: session } = useSessionQuery();
  const canFilterCost = canViewPurchaseAmounts(session);
  const canFilterSupplier = hasSessionPermission(session, 'suppliers', 'view');
  const sortDir: SortDir = rawSortDir === 'asc' ? 'asc' : 'desc';
  const filters = parseCsvValues(rawFilter, PURCHASE_REGISTER_OPTIONS[tab]);
  const statusFilters = parseCsvValues(rawStatus, ['open', 'paid']);
  const paymentModes = parseCsvValues(rawMode, PAYMENT_MODES);
  const supplierIds = canFilterSupplier
    ? (supplierKey || singleSupplier).split(',').filter(id => UUID.test(id)).slice(0, 50)
    : [];
  const selectedQuery = useMastersSearch<SearchPartyHit>('suppliers', '', supplierIds.length > 0, 50, { ids: supplierIds });
  const selectedSuppliers: SelectOption[] = supplierIds.map((value) => {
    const hit = selectedQuery.data?.items.find((item) => item.id === value);

    return { value, label: hit?.businessName ?? value, description: hit?.accountNumber };
  });
  const bankAccountIds = tab === 'payments' ? parseCsvValues(bank).filter(id => UUID.test(id)).slice(0, 50) : [];
  const dateFrom = validDate(rawFrom);
  const dateTo = validDate(rawTo);
  const ranges = useRegisterRanges({
    documents: tab === 'orders' ? 'numbers' : true, amount: canFilterCost,
    balance: canFilterCost && (tab === 'payments' ? 'unallocated' : tab === 'bills'), resetPage: () => list.setPage(0),
  });

  const resetCsv = (setter: (value: string) => void) => (values: string[]) => {
    setter(values.join(','));
    list.setPage(0);
  };

  const resetDate = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    list.setPage(0);
  };

  function handleSort(key: string) {
    const next = nextSortState(sortBy, sortDir, key, key === 'supplier' ? 'asc' : 'desc', { sortBy: 'date', sortDir: 'desc' });

    setSortBy(next.sortBy);
    setSortDir(next.sortDir);
    list.setPage(0);
  }

  function onSuppliersChange(options: SelectOption[]) {
    setSingleSupplier('');
    setSupplierKey(options.slice(0, 50).map((option) => option.value).join(','));
    list.setPage(0);
  }

  function selectTab(next: PurchasesTab) {
    if (next !== tab) {
      onNavigate(TAB_SECTION[next], { q: list.search, fromDate: dateFrom, toDate: dateTo });
    }
  }

  return {
    list, filters, statusFilters, paymentModes, supplierIds, selectedSuppliers, bankAccountIds, dateFrom, dateTo,
    sortBy, sortDir, ranges, canFilterCost, canFilterSupplier, handleSort, selectTab, onSuppliersChange,
    setFilters: resetCsv(setFilter), setStatuses: resetCsv(setStatus), setModes: resetCsv(setMode),
    setBanks: resetCsv(setBank), setFrom: resetDate(setFrom), setTo: resetDate(setTo),
    params: {
      ...list.params, ...ranges.params, supplierIds: supplierIds.length ? supplierIds : undefined,
      bankAccountIds: bankAccountIds.length ? bankAccountIds : undefined, registerOnly: true, slim: true, tab,
      filters: filters.length ? filters : undefined,
      statusFilters: tab === 'bills' && statusFilters.length ? statusFilters : undefined,
      paymentModes: tab === 'payments' && paymentModes.length ? paymentModes : undefined,
      dateFrom: dateFrom || undefined, dateTo: dateTo || undefined, sortBy: sortBy || undefined, sortDir,
    },
  };
}

export type PurchasesFilters = ReturnType<typeof usePurchasesFilters>;
