import { useTenantQuery } from '../../app/use-tenant-query';
import { useTranslation } from 'react-i18next';
import { requestJson } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';
import { useUrlListParam } from '../../app/url-list-param';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { useUrlParam } from '../../app/url-state';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DatePicker } from '../../components/ui/date-picker';
import { DateText } from '../../components/ui/date-text';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { MultiSelect } from '../../components/ui/multi-select';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Select } from '../../components/ui/select';
import type { WarehousesOverviewDto } from './warehouses.api';

interface StockHistory {
  total: number;
  onHand: string;
  rows: Array<{
    id: string;
    lotCode: string;
    serialNumber: string | null;
    code: string;
    product: string;
    warehouse: string;
    warehouseType: string;
    received: string;
    source: string | null;
    remaining: string;
    units: string;
    movements: Array<{ type: string; document: string | null; date: string | null; qty: string; reversed: boolean }>;
  }>;
}

export function StockHistoryPanel({ warehouses }: Pick<WarehousesOverviewDto, 'warehouses'>) {
  const { t } = useTranslation(['inventory', 'common']);
  const list = useUrlPagedList('lot', 25);
  const resetPage = () => list.setPage(0);
  const [warehouseIds, setWarehouseIds] = useUrlListParam('lotWarehouse', undefined, { onReset: resetPage });
  const [states, setStates] = useUrlListParam('lotState', undefined, { allowed: ['available', 'quarantine', 'depleted'], onReset: resetPage });
  const [serialized, setSerialized] = useUrlParam('serials', 'false');
  const [from, setFrom] = useUrlParam('lotFrom', '');
  const [to, setTo] = useUrlParam('lotTo', '');
  const [sort, setSort] = useUrlParam('lotSort', 'received');
  const [direction, setDirection] = useUrlParam('lotDir', 'desc');
  const params = new URLSearchParams({
    limit: String(list.pageSize), offset: String(list.params.offset),
    q: list.params.q ?? '', sortBy: sort, sortDir: direction, serialized,
  });

  for (const [key, value] of [
    ['warehouseIds', warehouseIds.join(',')],
    ['balances', states.join(',')],
    ['dateFrom', from],
    ['dateTo', to],
  ] as const) {
    if (value) {
      params.set(key, value);
    }
  }

  const query = useTenantQuery({
    queryKey: [...queryKeys.warehousesOverview, 'stock-history', params.toString()],
    queryFn: ({ signal }) => requestJson<StockHistory>('/api/inventory/stock-history?' + params.toString(), { signal }),
  });
  const data = query.data;
  const filter = (set: (next: string) => void) => (next: string) => {
    set(next);
    list.setPage(0);
  };
  const balanceOptions = [
    { value: 'available', label: t('history.available') },
    { value: 'quarantine', label: t('history.quarantine') },
    { value: 'depleted', label: t('history.depleted') },
  ];
  const countLabel = (count: number) => t('common:choices.selectedCount', { count });

  return (
    <Container>
      <ContainerHeader
        title={t('history.title')}
        subtitle={data && t('history.total', { count: data.total, units: Number(data.onHand) })}
      />
      <ContainerSection className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <ListSearchInput value={list.search} onChange={list.setSearch} placeholder={t('history.find')} />
          <label className="flex items-center gap-2 text-sm text-ui-fg-subtle">
            <input type="checkbox" checked={serialized === 'true'} onChange={e => filter(setSerialized)(String(e.target.checked))} />
            {t('history.only')}
          </label>
        </div>
        <div className="grid grid-cols-2 items-end gap-2 lg:grid-cols-5">
          <MultiSelect
            label={t('history.location')} allLabel={t('history.all')} clearLabel={t('history.all')}
            countLabel={countLabel} value={warehouseIds} onChange={setWarehouseIds}
            options={warehouses.map(w => ({ value: w.id, label: w.name }))}
          />
          <MultiSelect
            label={t('history.stock')} allLabel={t('history.all')} clearLabel={t('history.all')}
            countLabel={countLabel} value={states} onChange={setStates} options={balanceOptions}
          />
          <DatePicker ariaLabel={t('history.from')} placeholder={t('history.from')} value={from} onChange={filter(setFrom)} />
          <DatePicker ariaLabel={t('history.to')} placeholder={t('history.to')} value={to} onChange={filter(setTo)} />
          <div className="flex items-end gap-2">
            <Select label={t('history.sort')} value={sort} onChange={filter(setSort)} options={[
              { value: 'received', label: t('history.date') }, { value: 'product', label: t('history.product') },
              { value: 'serial', label: t('history.serial') }, { value: 'remaining', label: t('history.stock') },
            ]} />
            <Button aria-label={t('history.reverse')} variant="outline" onClick={() => filter(setDirection)(direction === 'asc' ? 'desc' : 'asc')}>
              {direction === 'asc' ? '↑' : '↓'}
            </Button>
          </div>
        </div>
        {query.isError && <QueryErrorState title={t('history.failed')} error={query.error} onRetry={() => void query.refetch()} />}
        {query.isPending && <p className="text-sm text-ui-fg-muted">{t('warehouses.loading')}</p>}
        {data?.total === 0 && <p className="py-6 text-center text-sm text-ui-fg-muted">{t('history.empty')}</p>}
      </ContainerSection>
      {data?.rows.map(row => (
        <div key={row.id} className="grid grid-cols-1 gap-2 px-4 py-3 text-sm text-ui-fg-subtle sm:grid-cols-4 sm:px-6">
          <div className="min-w-0 wrap-break-word">
            <div className="font-medium text-ui-fg-base">{row.product} · {row.code}</div>
            <span className="font-mono-num">{row.lotCode}</span>
            {row.serialNumber && <p className="font-mono-num text-emerald-700 dark:text-emerald-400">{row.serialNumber}</p>}
          </div>
          <div>
            <div className="text-ui-fg-base">{row.warehouse}</div>
            <DateText value={row.received} /> · {row.source}
          </div>
          <div>
            {t('history.balance', { units: Number(row.remaining), received: Number(row.units) })}
            {row.warehouseType === 'quarantine_claim' && <p>{t('history.quarantine')}</p>}
          </div>
          <div>
            {row.movements.map((m, index) => (
              <p key={index} className={m.reversed ? 'line-through' : ''}>
                {m.date && <DateText value={m.date} />} · {m.document ?? m.type} · {Number(m.qty)}
                {m.reversed && ' ' + t('history.reversed')}
              </p>
            ))}
          </div>
        </div>
      ))}
      <PaginationBar flush page={list.page} pageSize={list.pageSize} total={data?.total ?? 0} onPageChange={list.setPage} />
    </Container>
  );
}
