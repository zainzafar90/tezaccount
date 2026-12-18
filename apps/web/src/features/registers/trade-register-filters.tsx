import { useTenantQuery } from '../../app/use-tenant-query';
import { TRADE_SORTS, type TradeArea, type TradeRegister } from '@tezaccount/shared';
import { ArrowDown, ArrowUp, Search, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { requestJson } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';
import { useShellSummary } from '../../app/shell-summary.queries';
import { useActiveBranch } from '../../app/use-active-branch';
import { parseCsvValues } from '../../app/url-list-param';
import { useUrlParam } from '../../app/url-state';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { AsyncMultiSelect } from '../../components/ui/async-multi-select';
import { Button } from '../../components/ui/button';
import { DatePicker } from '../../components/ui/date-picker';
import { Input } from '../../components/ui/input';
import { MultiSelect } from '../../components/ui/multi-select';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { useRegisterRanges } from '../../components/ui/register-ranges';
import { Select } from '../../components/ui/select';
import { nextSortState, type SortDir } from '../../components/ui/sortable-header';
import { canViewPurchaseAmounts, hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useMastersSearch, type SearchPartyHit } from '../masters/masters-search.api';
import { ReportMasterFields } from '../reports/report-master-fields';

const states = ['draft', 'pending_approval', 'approved', 'partially_paid', 'paid', 'posted', 'voided'] as const;

function readFields(raw: string): string[][] | undefined {
  try {
    const data: unknown = JSON.parse(raw);

    return Array.isArray(data) && data.length === 4 && data.every(set => Array.isArray(set) && set.every(v => typeof v === 'string')) ? data : undefined;
  } catch {
    return undefined;
  }
}

export function useTradeRegister(area: TradeArea) {
  const { data: session } = useSessionQuery();
  const summary = useShellSummary(Boolean(session?.organization));
  const { activeBranch } = useActiveBranch();
  const branchId = activeBranch?.id ?? null;
  const list = useUrlPagedList('', 50);
  const [partyKey, setPartyKey] = useUrlParam('partyIds', '');
  const [from, setFrom] = useUrlParam('dateFrom', '');
  const [to, setTo] = useUrlParam('dateTo', '');
  const [kind, setKind] = useUrlParam('kind', '');
  const [status, setStatus] = useUrlParam('status', '');
  const [fieldKey, setFieldKey] = useUrlParam('masterFields', '');
  const [sort, setSort] = useUrlParam('sortBy', 'date');
  const [dir, setDir] = useUrlParam('sortDir', 'desc');
  const sales = area === 'sales';
  const entity: 'customers' | 'suppliers' = sales ? 'customers' : 'suppliers';
  const directory = hasSessionPermission(session, entity, 'view');
  const money = sales || canViewPurchaseAmounts(session);
  const resetPage = () => list.setPage(0);
  const change = (set: (v: string) => void) => (v: string) => {
    set(v);
    resetPage();
  };
  const ranges = useRegisterRanges({ amount: money, balance: money, documents: true, resetPage });
  const partyIds = directory && partyKey ? partyKey.split(',') : [];
  const parties = useMastersSearch<SearchPartyHit>(entity, '', partyIds.length > 0, 50, { ids: partyIds });
  const sortKeys = TRADE_SORTS.filter(k => money || (k !== 'total' && k !== 'remaining'));
  const sortBy = sortKeys.find(k => k === sort) ?? 'date';
  const sortDir: SortDir = dir === 'asc' ? 'asc' : 'desc';
  const kinds = parseCsvValues(kind);
  const statuses = parseCsvValues(status, states);
  const values = {
    ...list.params, ...ranges.params, dateFrom: from, dateTo: to,
    kinds: kinds.join(','), statuses: statuses.join(','), sortBy, sortDir,
    partyIds: partyIds.join(','), masterFields: directory ? fieldKey : '',
  };
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }

  const root = sales ? queryKeys.salesRegister : queryKeys.purchases;
  const query = useTenantQuery({
    queryKey: [...root, 'all', session?.organization?.id, session?.user.id, branchId, search.toString()],
    queryFn: ({ signal }) => requestJson<TradeRegister>(`/api/${area}/all?${search}`, { signal, branchId }),
    enabled: Boolean(session && summary.data), staleTime: 0, retry: false,
  });
  const options = useTenantQuery({
    queryKey: [...queryKeys.masters, 'trade-fields', session?.organization?.id, session?.user.id, area],
    queryFn: ({ signal }) => requestJson<string[][]>(`/api/${area}/all/fields`, { signal }),
    enabled: directory, staleTime: 60_000, retry: false,
  });

  function handleSort(key: string) {
    const next = nextSortState(sortBy, sortDir, key, ['date', 'total', 'remaining'].includes(key) ? 'desc' : 'asc', { sortBy: 'date', sortDir: 'desc' });

    setSort(next.sortBy);
    setDir(next.sortDir);
    resetPage();
  }

  function clear() {
    list.setSearch('');
    setKind(''); setStatus(''); setFrom(''); setTo(''); setFieldKey(''); setPartyKey('');
    setSort('date'); setDir('desc');
    ranges.clear();
  }

  const selected = partyIds.map(value => {
    const hit = parties.data?.items.find(item => item.id === value);

    return { value, label: hit?.businessName ?? value, description: hit?.accountNumber };
  });
  const toCsv = (set: (v: string) => void) => (next: string[]) => change(set)(next.join(','));

  return {
    ...list, query, summary, options, directory, entity, selected, sortKeys, sortBy, sortDir, clear, handleSort,
    extraCount: [from, to, partyKey, fieldKey, ...Object.values(ranges.params)].filter(Boolean).length,
    fields: readFields(fieldKey), kinds, statuses, from, to, controls: ranges.controls,
    onFields: change(setFieldKey), onParties: change(setPartyKey), onKinds: toCsv(setKind),
    onStatuses: toCsv(setStatus), onFrom: change(setFrom), onTo: change(setTo),
  };
}

export function TradeRegisterFilters({ filters }: { filters: ReturnType<typeof useTradeRegister> }) {
  const { t } = useTranslation(['nav', 'common']);
  const [expanded, setExpanded] = useState(false);
  const { query, kinds, statuses, directory, entity, sortDir } = filters;
  const data = query.data;
  const partyLabel = t(entity === 'customers' ? 'trade.anyCustomer' : 'trade.anySupplier');
  const search = t(directory ? 'trade.searchPhone' : 'trade.search');
  const countLabel = (count: number) => t('common:choices.selectedCount', { count });
  const types = (data?.kinds ?? []).map(value => ({ value, label: t(`trade.${value}`) }));
  const statusOptions = states.map(value => ({ value, label: t(`common:status.${value}`) }));
  const sortOptions = filters.sortKeys.map(value => ({ value, label: t(`trade.${value}`) }));
  const Direction = sortDir === 'asc' ? ArrowUp : ArrowDown;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 items-center gap-2 md:grid-cols-4 xl:grid-cols-6">
        <div className="relative col-span-2 min-w-0">
          <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-ui-fg-muted" />
          <Input value={filters.search} aria-label={search} placeholder={search} maxLength={120}
            hasLeadingIcon onChange={event => filters.setSearch(event.target.value)} />
        </div>
        <MultiSelect ariaLabel={t('trade.kind')} allLabel={t('trade.allTypes')} clearLabel={t('trade.allTypes')}
          countLabel={countLabel} className="min-w-0" value={kinds} onChange={filters.onKinds} options={types} />
        <MultiSelect ariaLabel={t('trade.status')} allLabel={t('trade.allStates')} clearLabel={t('trade.allStates')}
          countLabel={countLabel} className="min-w-0" value={statuses} onChange={filters.onStatuses} options={statusOptions} />
        <div className="flex min-w-0 items-center gap-1 lg:hidden">
          <Select ariaLabel={t('trade.sort')} className="min-w-0 flex-1" value={filters.sortBy}
            options={sortOptions} onChange={filters.handleSort} />
          <Button variant="outline" aria-label={t(sortDir === 'asc' ? 'trade.descending' : 'trade.ascending')}
            onClick={() => filters.handleSort(filters.sortBy)}>
            <Direction className="size-4" />
          </Button>
        </div>
        <div className="flex items-center justify-end gap-1">
          <Button className="md:hidden" variant="outline" size="sm" aria-expanded={expanded}
            aria-controls="trade-extra-filters" onClick={() => setExpanded(!expanded)}>
            <SlidersHorizontal className="size-4" />{t('trade.filters')}{filters.extraCount > 0 && ' (' + filters.extraCount + ')'}
          </Button>
          <div className="hidden md:block">
            <Button size="sm" variant="ghost" onClick={filters.clear}>{t('trade.clear')}</Button>
          </div>
        </div>
      </div>
      <div id="trade-extra-filters" className={(expanded ? 'grid' : 'hidden') + ' grid-cols-2 items-center gap-2 md:grid md:grid-cols-4'}>
        {directory && (
          <AsyncMultiSelect
            className="col-span-2 md:col-span-1" entityType={entity} value={filters.selected}
            ariaLabel={partyLabel} allLabel={partyLabel} searchPlaceholder={t('trade.partySearch')}
            countLabel={count => t('trade.selected', { count })} clearLabel={t('trade.clear')}
            mapOption={item => ({ value: item.id, label: item.businessName, description: item.accountNumber })}
            onChange={items => filters.onParties(items.slice(0, 50).map(item => item.value).join(','))}
          />
        )}
        <DatePicker value={filters.from} ariaLabel={t('trade.from')} placeholder={t('trade.from')} onChange={filters.onFrom} />
        <DatePicker value={filters.to} ariaLabel={t('trade.to')} placeholder={t('trade.to')} onChange={filters.onTo} />
        <div className="col-span-2 flex items-center justify-between md:col-span-1 md:justify-end">
          {filters.controls}
          <Button size="sm" variant="ghost" className="md:hidden" onClick={filters.clear}>{t('trade.clear')}</Button>
        </div>
        {directory && filters.options.isError && (
          <QueryErrorState title={t('trade.fieldError')} error={filters.options.error} onRetry={() => void filters.options.refetch()} />
        )}
        {directory && (
          <ReportMasterFields choicesByField={filters.options.data} value={filters.fields}
            onChange={fields => filters.onFields(fields ? JSON.stringify(fields) : '')} />
        )}
      </div>
    </div>
  );
}
