import { useTranslation } from 'react-i18next';
import { formatMinor, type TradeArea, type TradeKind, type TradeRegister, type TradeRow } from '@tezaccount/shared';
import type { AppSection, NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { useRegisterColumns } from '../views/register-columns';
import { StatusBadge } from '../../components/ui/status-badge';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { TradeRegisterFilters } from './trade-register-filters';
import { useTradeRegister } from './use-trade-register';

const source: Record<TradeKind, AppSection> = {
  SI: 'sales-invoices', SC: 'sales-returns', SR: 'sales-receipts',
  VI: 'purchases', VC: 'purchases', VP: 'purchase-payments', VPW: 'purchase-payments',
};

function amount(value: string | null) {
  return value === null ? '—' : formatMinor(BigInt(value), '').trim();
}

interface TableProps {
  register?: TradeRegister;
  layout: ReturnType<typeof useRegisterColumns>;
  loading: boolean;
  onReset?: () => void;
  onNavigate: NavigateFn;
}

const cellClasses = {
  date: 'w-32 font-mono-num',
  kind: 'w-40',
  number: 'w-44 font-mono-num',
  party: '',
  status: 'w-36',
  currency: 'w-36',
  total: 'w-28 font-medium text-ui-fg-base',
  remaining: 'w-32',
};

const PHONE_TABLE = 'max-lg:block max-lg:w-full! max-lg:min-w-0! max-lg:whitespace-normal';

const PHONE_ROW = 'max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:items-center max-lg:gap-x-3 max-lg:gap-y-1 max-lg:px-4 max-lg:py-3';

const PHONE_CELL = 'max-lg:block max-lg:h-auto max-lg:w-auto max-lg:min-w-0 max-lg:p-0 max-lg:wrap-anywhere max-lg:first:ps-0 max-lg:last:pe-0';

function TradeTable({ register, layout, loading, onReset, onNavigate }: TableProps) {
  const { t } = useTranslation('nav');
  const columns = layout.keys.filter((key): key is keyof typeof cellClasses => Object.hasOwn(cellClasses, key));
  const rows = register?.rows ?? [];

  function content(row: TradeRow, key: typeof columns[number]) {
    switch (key) {
      case 'date':
        return <DateText value={row.date} />;
      case 'kind':
        return <span className="block max-w-32 truncate" title={t(`trade.${row.kind}`)}>{t(`trade.${row.kind}`)}</span>;
      case 'status':
        return <StatusBadge status={row.status} />;
      case 'party':
        return (
          <>
            <span className="block max-w-40 truncate font-medium text-ui-fg-base" title={row.party}>{row.party}</span>
            <span className="block font-mono-num text-xs text-ui-fg-muted">{row.account}</span>
          </>
        );
      case 'number':
        return (
          <>
            <button type="button" className="cursor-pointer text-start font-medium text-ui-fg-interactive hover:underline"
              aria-label={t('trade.open', { number: row.number })} onClick={() => onNavigate(source[row.kind], {
                q: row.number, numberFrom: row.number, numberTo: row.number,
              })}>
              {row.number}
            </button>
            {row.reference && <span className="block max-w-36 truncate text-xs text-ui-fg-muted" title={row.reference}>{row.reference}</span>}
          </>
        );
      case 'total':
      case 'remaining':
        return (
          <>
            <span className="me-1 text-ui-fg-muted lg:hidden">{layout.label(key) ?? t(`trade.${key}`)}</span>
            <bdi>{register && row.currency !== register.currency && register.currency + ' '}{amount(key === 'total' ? row.totalMinor : row.remainingMinor)}</bdi>
          </>
        );
      default:
        return row[key];
    }
  }

  return (
    <TableContainer flush>
      <Table style={layout.style} className={cn(layout.wrap, PHONE_TABLE, '[&_thead_th:first-child]:ps-6 [&_thead_th:last-child]:pe-6')}>
        {layout.widths}
        <TableHead className="max-lg:hidden">
          <tr>{layout.headers}</tr>
        </TableHead>
        <TableBody aria-busy={loading} className="max-lg:block">
          {loading && <TableEmptyRow colSpan={layout.span}><span role="status">{t('trade.loading')}</span></TableEmptyRow>}
          {register && rows.length === 0 && (
            <TableEmptyRow colSpan={layout.span}>
              <p>{t('trade.empty')}</p>
              {onReset && <Button size="sm" variant="outline" className="mt-3" onClick={onReset}>{t('trade.reset')}</Button>}
            </TableEmptyRow>
          )}
          {rows.map(row => (
            <TableRow key={row.kind + row.id} className={PHONE_ROW}>
              {columns.map(key => (
                <TableCell key={key} className={cn(cellClasses[key], PHONE_CELL)} isNumeric={key === 'total' || key === 'remaining'}>
                  {layout.label(key) && key !== 'total' && key !== 'remaining' && (
                    <span className="me-1 text-xs text-ui-fg-muted lg:hidden">{layout.label(key)}</span>
                  )}
                  {content(row, key)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function TradeRegisterPage({ area, onNavigate }: { area: TradeArea; onNavigate: NavigateFn }) {
  const { t } = useTranslation('nav');
  const filters = useTradeRegister(area);
  const { query, summary, page, pageSize, setPage } = filters;
  const data = query.data;
  const layout = useRegisterColumns(area === 'sales' ? 'sales-all' : 'purchases-all', {
    sortBy: filters.sortBy, sortDir: filters.sortDir, onSort: filters.handleSort,
    hideCost: data?.hideCost || !filters.sortKeys.includes('total'),
  });
  const note = data?.hideCost ? t('trade.hidden') : t('trade.notice', { currency: data?.currency });

  if (summary.isError && !summary.data) {
    return <QueryErrorState title={t('trade.error')} error={summary.error} onRetry={() => void summary.refetch()} />;
  }

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          level="h1"
          title={t(`trade.${area}`)}
          subtitle={data ? note : t('trade.loading')}
          badge={data && <span className="text-sm text-ui-fg-muted">{t('trade.documents', { count: data.count })}</span>}
        />
        <ContainerSection className="space-y-3">
          <TradeRegisterFilters filters={filters} />
          {data && layout.editor}
        </ContainerSection>
        {query.isError && (
          <ContainerSection>
            <QueryErrorState title={t('trade.error')} error={query.error} onRetry={() => void query.refetch()} />
          </ContainerSection>
        )}
        {!query.isError && (
          <TradeTable register={data} layout={layout} loading={query.isPending} onReset={page > 0 ? () => setPage(0) : undefined} onNavigate={onNavigate} />
        )}
        {data && data.rows.length > 0 && <PaginationBar flush page={page} pageSize={pageSize} total={data.count} onPageChange={setPage} />}
      </Container>
    </div>
  );
}
