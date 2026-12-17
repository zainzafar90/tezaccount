import { PAYMENT_MODES } from '@tezaccount/shared';
import { parseCsvValues } from '../../app/url-list-param';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { useUrlParam } from '../../app/url-state';
import { parseIsoDate } from '../../components/ui/date-picker-utils';
import { useRegisterRanges } from '../../components/ui/register-ranges';
import type { SelectOption } from '../../components/ui/select';
import { nextSortState, type SortDir } from '../../components/ui/sortable-header';
import { useMastersSearch, type SearchPartyHit } from '../masters/masters-search.api';

type Register = 'invoices' | 'returns' | 'receipts' | 'orders';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES = {
  invoices: ['approved', 'partially_paid', 'overdue', 'voided'],
  returns: ['voided'],
  receipts: ['posted', 'unallocated', 'voided'],
  orders: ['pending_approval', 'rejected', 'approved', 'dispatched', 'completed', 'fulfilled', 'cancelled', 'in_progress', 'partially_dispatched', 'partially_invoiced'],
};
const BASE_SORT = ['date', 'customer', 'accountNumber', 'reference', 'createdAt', 'status'];
const SORT_KEYS = {
  orders: [...BASE_SORT, 'number', 'dueDate', 'total'],
  invoices: [...BASE_SORT, 'number', 'dueDate', 'total', 'balanceDue', 'docType', 'tax', 'subtotal', 'discount'],
  receipts: [...BASE_SORT, 'voucherNo', 'cashAmount', 'totalSettled', 'paymentMode', 'whtAmount', 'unallocated'],
};

export function useSalesRegisterFilters(kind: Register) {
  const receipts = kind === 'receipts';
  const invoices = kind === 'returns' || kind === 'invoices';
  const list = useUrlPagedList('', 50);
  const [customerKey, setCustomerKey] = useUrlParam('customerIds', '');
  const [single, setSingle] = useUrlParam('customerId', '');
  const [from, setFrom] = useUrlParam('dateFrom', '');
  const [to, setTo] = useUrlParam('dateTo', '');
  const [type, setType] = useUrlParam('docType', 'all');
  const [status, setStatus] = useUrlParam('statusFilter', '');
  const [state, setState] = useUrlParam('documentStatus', '');
  const [mode, setMode] = useUrlParam('paymentMode', '');
  const [bankId, setBankId] = useUrlParam('bankAccountId', '');
  const [sort, setSort] = useUrlParam('sortBy', 'date');
  const [dir, setDir] = useUrlParam('sortDir', 'desc');
  const resetPage = () => list.setPage(0);
  const ranges = useRegisterRanges({ amount: true, balance: receipts ? 'unallocated' : kind === 'invoices', documents: true, resetPage });
  const customerIds = (customerKey || single).split(',').filter(id => UUID.test(id)).slice(0, 50);
  const selected = useMastersSearch<SearchPartyHit>('customers', '', customerIds.length > 0, 50, { ids: customerIds });
  const customers = customerIds.map(value => {
    const hit = selected.data?.items.find(c => c.id === value);

    return { value, label: hit?.businessName ?? value, description: hit?.accountNumber };
  });
  const dateFrom = from.length === 10 && parseIsoDate(from) ? from : undefined;
  const dateTo = to.length === 10 && parseIsoDate(to) ? to : undefined;
  const doc = kind === 'returns' ? 'SC' : type;
  const docType = invoices && (doc === 'SI' || doc === 'SC') ? doc : undefined;
  let allowedGrouped: string[] = [];

  if (kind === 'invoices') {
    allowedGrouped = ['open', 'paid'];
  } else if (kind === 'returns') {
    allowedGrouped = ['paid'];
  }

  const statusFilters = parseCsvValues(status, allowedGrouped);
  const documentStatuses = parseCsvValues(state, STATES[kind]);
  const selectedStatuses = [...statusFilters, ...documentStatuses];
  const paymentModes = receipts ? parseCsvValues(mode, PAYMENT_MODES) : [];
  const bankAccountIds = receipts ? parseCsvValues(bankId).filter(id => UUID.test(id)).slice(0, 50) : [];
  const sortKeys = SORT_KEYS[kind === 'returns' ? 'invoices' : kind];
  const sortBy = sortKeys.includes(sort) ? sort : 'date';
  const sortDir: SortDir = dir === 'asc' ? 'asc' : 'desc';
  const hasFilters = Boolean(list.search || customerIds.length || dateFrom || dateTo || paymentModes.length || bankAccountIds.length
    || (kind === 'invoices' && docType) || selectedStatuses.length || Object.values(ranges.params).some(Boolean)
    || sortBy !== 'date' || sortDir !== 'desc');

  function handleSort(key: string) {
    const next = nextSortState(sortBy, sortDir, key, key === 'customer' || key === 'accountNumber' ? 'asc' : 'desc', { sortBy: 'date', sortDir: 'desc' });

    setSort(next.sortBy);
    setDir(next.sortDir);
    resetPage();
  }

  function change(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      resetPage();
    };
  }

  function onCustomersChange(options: SelectOption[]) {
    setSingle('');
    setCustomerKey(options.slice(0, 50).map(option => option.value).join(','));
    resetPage();
  }

  function onStatusesChange(values: string[]) {
    const grouped = values.filter((v) => allowedGrouped.includes(v));
    const concrete = values.filter((v) => STATES[kind].includes(v));

    setStatus(grouped.join(','));
    setState(concrete.join(','));
    resetPage();
  }

  function setModes(values: string[]) {
    setMode(values.join(','));
    resetPage();
  }

  function setBanks(values: string[]) {
    setBankId(values.slice(0, 50).join(','));
    resetPage();
  }

  function clear() {
    list.setSearch('');
    onCustomersChange([]);
    setFrom('');
    setTo('');
    setType('all');
    onStatusesChange([]);
    setModes([]);
    setBanks([]);
    setSort('date');
    setDir('desc');
    ranges.clear();
  }

  return {
    ...list, kind, sortBy, sortDir, handleSort, customers, onCustomersChange, selectedStatuses, onStatusesChange,
    paymentModes, setModes, bankAccountIds, setBanks,
    hasFilters, clear, controls: ranges.controls, setType: change(setType), setFrom: change(setFrom), setTo: change(setTo),
    params: {
      ...list.params, ...ranges.params, q: list.params.q?.slice(0, 120), dateFrom, dateTo, customerIds, docType,
      statusFilters: statusFilters.length ? statusFilters : undefined,
      documentStatuses: documentStatuses.length ? documentStatuses : undefined,
      paymentModes: paymentModes.length ? paymentModes : undefined,
      bankAccountIds: bankAccountIds.length ? bankAccountIds : undefined,
      sortBy, sortDir,
    } as const,
  };
}
