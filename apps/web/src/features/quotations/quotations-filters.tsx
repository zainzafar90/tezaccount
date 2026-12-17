import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isoYearMonth, monthDateRange } from '../../app/format-date';
import { parseCsvValues } from '../../app/url-list-param';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { useUrlParam } from '../../app/url-state';
import { AsyncMultiSelect } from '../../components/ui/async-multi-select';
import { Button } from '../../components/ui/button';
import { DatePicker } from '../../components/ui/date-picker';
import { parseIsoDate } from '../../components/ui/date-picker-utils';
import { Input } from '../../components/ui/input';
import { MultiSelect } from '../../components/ui/multi-select';
import { useRegisterRanges } from '../../components/ui/register-ranges';
import type { SelectOption } from '../../components/ui/select';
import { nextSortState, type SortDir } from '../../components/ui/sortable-header';
import { useMastersSearch, type SearchPartyHit } from '../masters/masters-search.api';

type QuotationStatusOption = 'pending_approval' | 'awaiting_acceptance' | 'accepted' | 'review_rejected' | 'customer_declined' | 'in_progress' | 'invoiced' | 'ordered' | 'rejected';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SORT_KEYS = ['date', 'number', 'reference', 'customer', 'qty', 'total', 'status'];
const STATUS_ORDER: readonly QuotationStatusOption[] = [
  'in_progress', 'pending_approval', 'awaiting_acceptance', 'accepted', 'review_rejected', 'customer_declined', 'invoiced', 'ordered', 'rejected',
];

export function useQuotationFilters() {
  const list = useUrlPagedList('', 50);
  const [customerKey, setCustomerKey] = useUrlParam('customerIds', '');
  const [single, setSingle] = useUrlParam('customerId', '');
  const [from, setFrom] = useUrlParam('dateFrom', '');
  const [to, setTo] = useUrlParam('dateTo', '');
  const [mobile, setMobile] = useUrlParam('mobile', '');
  const [state, setState] = useUrlParam('status', '');
  const [sort, setSort] = useUrlParam('sortBy', 'date');
  const [direction, setDirection] = useUrlParam('sortDir', 'desc');
  const debouncedMobile = useDebouncedValue(mobile, 220);
  const resetPage = () => list.setPage(0);
  const ranges = useRegisterRanges({ amount: true, documents: true, resetPage });
  const customerIds = (customerKey || single).split(',').filter(id => UUID.test(id)).slice(0, 50);
  const selected = useMastersSearch<SearchPartyHit>('customers', '', customerIds.length > 0, 50, { ids: customerIds });
  const customers = customerIds.map(value => {
    const hit = selected.data?.items.find(customer => customer.id === value);

    return { value, label: hit?.businessName ?? value, description: hit?.accountNumber };
  });
  const statuses = parseCsvValues(state, STATUS_ORDER);
  const dateFrom = from.length === 10 && parseIsoDate(from) ? from : undefined;
  const dateTo = to.length === 10 && parseIsoDate(to) ? to : undefined;
  const sortBy = SORT_KEYS.includes(sort) ? sort : 'date';
  const sortDir: SortDir = direction === 'asc' ? 'asc' : 'desc';
  const hasFilters = Boolean(list.search || customers.length || dateFrom || dateTo || mobile
    || statuses.length || Object.values(ranges.params).some(Boolean));

  function handleSort(key: string) {
    const next = nextSortState(sortBy, sortDir, key);

    setSort(next.sortBy);
    setDirection(next.sortDir);
    resetPage();
  }

  function change(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      resetPage();
    };
  }

  function selectCustomers(options: SelectOption[]) {
    setSingle('');
    setCustomerKey(options.slice(0, 50).map(option => option.value).join(','));
    resetPage();
  }

  function setStatuses(next: string[]) {
    setState(next.join(','));
    resetPage();
  }

  function selectMonth(offset: number) {
    const range = monthDateRange(isoYearMonth(offset));

    setFrom(range.from);
    setTo(range.to);
    resetPage();
  }

  function clear() {
    list.setSearch('');
    selectCustomers([]);
    setMobile('');
    setFrom('');
    setTo('');
    setState('');
    ranges.clear();
  }

  return {
    ...list, customers, selectCustomers, mobile, selectMonth, hasFilters, clear, controls: ranges.controls,
    setMobile: change(setMobile), setFrom: change(setFrom), setTo: change(setTo), statuses, setStatuses,
    sortBy, sortDir, handleSort,
    params: {
      ...list.params, ...ranges.params, q: list.params.q?.slice(0, 120),
      customerIds, statuses: statuses.length ? statuses : undefined, dateFrom, dateTo,
      mobile: debouncedMobile.trim().slice(0, 40) || undefined,
      sortBy: sortBy === 'date' && sortDir === 'desc' ? undefined : sortBy, sortDir,
    } as const,
  };
}

export function QuotationsFilters({ filters }: { filters: ReturnType<typeof useQuotationFilters> }) {
  const { t } = useTranslation('sales');
  const { t: common } = useTranslation('common');
  const labels: Record<QuotationStatusOption, string> = {
    pending_approval: common('status.pending_approval'), awaiting_acceptance: common('status.awaiting_acceptance'),
    review_rejected: common('status.review_rejected'), customer_declined: common('status.customer_declined'), accepted: common('status.accepted'),
    in_progress: t('quotations.filters.inProgress'), invoiced: t('quotations.filters.invoiced'),
    ordered: t('quotations.filters.ordered'), rejected: t('quotations.filters.rejected'),
  };
  const { dateFrom, dateTo } = filters.params;
  const mobileLabel = t('quotations.filters.mobile');
  const searchLabel = t('quotations.searchPlaceholder');
  const customerLabel = t('invoices.filters.customerPlaceholder');

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-ui-fg-muted" />
          <Input
            aria-label={searchLabel} placeholder={searchLabel} maxLength={120} hasLeadingIcon
            value={filters.search} onChange={(e) => filters.setSearch(e.target.value)}
          />
        </div>
        <div className="min-w-0 w-[calc(50%-0.25rem)] sm:w-56">
          <AsyncMultiSelect
            ariaLabel={customerLabel} entityType="customers" value={filters.customers} allLabel={customerLabel}
            searchPlaceholder={t('invoices.filters.customerSearch')} countLabel={(count) => t('invoices.filters.customersCount', { count })}
            clearLabel={t('invoices.filters.allCustomers')} onChange={filters.selectCustomers}
            mapOption={(c) => ({ value: c.id, label: c.businessName, description: c.accountNumber })}
          />
        </div>
        <div className="w-[calc(50%-0.25rem)] sm:w-40">
          <Input
            type="tel" maxLength={40} aria-label={mobileLabel} placeholder={mobileLabel}
            value={filters.mobile} onChange={(e) => filters.setMobile(e.target.value)}
          />
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-72">
          <DatePicker value={dateFrom ?? ''} placeholder={t('invoices.filters.dateFrom')} ariaLabel={t('invoices.filters.dateFrom')} onChange={filters.setFrom} />
          <DatePicker value={dateTo ?? ''} placeholder={t('invoices.filters.dateTo')} ariaLabel={t('invoices.filters.dateTo')} onChange={filters.setTo} />
        </div>
        {filters.controls}
        {filters.hasFilters && (
          <Button type="button" size="xs" variant="ghost" onClick={filters.clear}>
            <X className="size-3.5" /> {t('invoices.filters.clear')}
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <MultiSelect
          compact className="w-44" ariaLabel={common('fields.status')} allLabel={t('invoices.filters.anyStatus')}
          clearLabel={t('quotations.filters.all')} countLabel={(count) => common('choices.selectedCount', { count })}
          value={filters.statuses} onChange={filters.setStatuses}
          options={STATUS_ORDER.map(value => ({ value, label: labels[value] }))}
        />
        <div className="flex items-center gap-1">
          <Button size="xs" variant="ghost" onClick={() => filters.selectMonth(0)}>{t('statement.thisMonth')}</Button>
          <Button size="xs" variant="ghost" onClick={() => filters.selectMonth(-1)}>{t('statement.lastMonth')}</Button>
        </div>
      </div>
    </div>
  );
}
