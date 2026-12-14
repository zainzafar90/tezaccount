import type { ReactNode } from 'react';
import { History, Store } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useUrlParam } from '../../app/url-state';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { ShopifyStockDialog } from './shopify-stock-dialog';
import { StockHistoryPanel } from './stock-history-panel';
import { useShopifyStockAccess } from './use-shopify-stock-access';
import type { WarehouseLocationDto } from './warehouses.api';
import { useTransfersPage, useWarehouseMutations, useWarehousesPage } from './warehouses.queries';

export interface WarehousesLocationsPanelProps {
  header: ReactNode;
  warehouses: WarehouseLocationDto[];
  currencyPrefix: string;
}

const LOCATIONS_PAGE_SIZE = 12;
const TRANSFERS_PAGE_SIZE = 25;

function TransfersTable({ currencyPrefix }: { currencyPrefix: string }) {
  const { t } = useTranslation('inventory');
  const list = useUrlPagedList('t', TRANSFERS_PAGE_SIZE);
  const query = useTransfersPage(list.params);
  const transfers = query.data?.transfers ?? [];
  const total = query.data?.totalTransfers ?? 0;
  const totalCost = query.data?.filteredTotalCost ?? null;
  const subtitle = totalCost === null ? undefined : t('warehouses.locations.transfersTotal', {
    count: total, amount: formatDisplayCurrency(totalCost, currencyPrefix),
  });

  return (
    <Container>
      <ContainerHeader title={t('warehouses.locations.transfersTitle')} subtitle={subtitle} />
      <ContainerSection>
        <ListSearchInput value={list.search} onChange={list.setSearch} />
      </ContainerSection>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-36">{t('warehouses.locations.columns.ref')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('warehouses.locations.columns.date')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('warehouses.locations.columns.product')}</TableHeaderCell>
              <TableHeaderCell className="min-w-56">{t('warehouses.locations.columns.route')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-24">{t('warehouses.locations.columns.qty')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('warehouses.locations.columns.value')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {transfers.length === 0 && <TableEmptyRow colSpan={6}>{t('warehouses.locations.empty')}</TableEmptyRow>}
            {transfers.map((tr) => (
              <TableRow key={tr.id}>
                <TableCell className="font-mono-num font-medium text-ui-fg-base" dir="ltr">{tr.transferNumber}</TableCell>
                <TableCell className="font-mono-num"><DateText value={tr.transferDate} /></TableCell>
                <TableCell className="max-w-72">
                  <span title={tr.productName} className="block truncate text-ui-fg-base">{tr.productName}</span>
                </TableCell>
                <TableCell>
                  {tr.fromWarehouseName} <span className="inline-block rtl:rotate-180">&rarr;</span> {tr.toWarehouseName}
                </TableCell>
                <TableCell isNumeric>{tr.qtyBase}</TableCell>
                <TableCell isNumeric className="text-ui-fg-base">{formatDisplayCurrency(tr.totalCost, currencyPrefix)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={list.page} pageSize={TRANSFERS_PAGE_SIZE} total={total} onPageChange={list.setPage} />
    </Container>
  );
}

export function WarehousesLocationsPanel({ header, warehouses, currencyPrefix }: WarehousesLocationsPanelProps) {
  const { t } = useTranslation('inventory');
  const [history, setHistory] = useUrlParam('stockHistory', '');
  const [comparison, setComparison] = useUrlParam('shopifyStock', '');
  const canCompare = useShopifyStockAccess();
  const list = useUrlPagedList('w', LOCATIONS_PAGE_SIZE);
  const query = useWarehousesPage(list.params);
  const { updateWarehouse } = useWarehouseMutations();
  const total = query.data?.totalWarehouses ?? 0;

  async function update(id: string, payload: Record<string, unknown>, success: string) {
    try {
      await updateWarehouse.mutateAsync({ id, payload });
      toast.success(success);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  function actionGroups(wh: WarehouseLocationDto) {
    const editable = !wh.isDefault && wh.warehouseType !== 'quarantine_claim';
    const next = wh.status === 'active' ? 'inactive' : 'active';

    return [
      [editable && wh.status === 'active' && {
        label: t('warehouses.locations.setDefault'),
        disabled: updateWarehouse.isPending,
        onClick: () => void update(wh.id, { isDefault: true }, t('warehouses.toast.defaultUpdated')),
      }],
      [editable && {
        label: wh.status === 'active' ? t('warehouses.locations.archive') : t('warehouses.locations.activate'),
        disabled: updateWarehouse.isPending,
        onClick: () => void update(wh.id, { status: next }, next === 'active' ? t('warehouses.toast.markedActive') : t('warehouses.toast.markedInactive')),
      }],
    ];
  }

  return (
    <>
      <Container>
        {header}
        <ContainerSection className="flex flex-wrap items-center gap-2">
          <ListSearchInput value={list.search} onChange={list.setSearch} />
          <Button size="sm" variant="outline" aria-expanded={history === '1'} onClick={() => setHistory(history === '1' ? '' : '1')}>
            <History className="size-4" /> {t('history.title')}
          </Button>
          {canCompare && (
            <Button size="sm" aria-haspopup="dialog" onClick={() => setComparison('1')}>
              <Store className="size-4" /> {t('shopify.title')}
            </Button>
          )}
          {query.data && (
            <span className="font-mono-num text-sm text-ui-fg-subtle sm:ms-auto">
              {t('warehouses.locations.totalOnHand', { units: query.data.totalUnitsOnHand, count: total })}
            </span>
          )}
        </ContainerSection>
        <ContainerSection className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(query.data?.warehouses ?? []).map((wh) => (
            <article key={wh.id} aria-label={wh.name} className="rounded-lg bg-ui-bg-component p-4 shadow-borders-base">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono-num text-sm text-ui-fg-subtle">{wh.code}</span>
                  <p title={wh.name} className="mt-0.5 truncate text-sm font-medium text-ui-fg-base">{wh.name}</p>
                </div>
                <RowActionMenu groups={actionGroups(wh)} />
              </div>
              <p className="mt-3 font-mono-num text-lg font-medium text-ui-fg-base">
                {wh.totalUnitsOnHand} <span className="text-sm font-normal text-ui-fg-subtle">{t('warehouses.locations.units')}</span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={wh.warehouseType} />
                {wh.status !== 'active' && <StatusBadge status={wh.status} />}
                {wh.isDefault && <Badge color="emerald">{t('warehouses.locations.default')}</Badge>}
              </div>
            </article>
          ))}
        </ContainerSection>
        <PaginationBar flush page={list.page} pageSize={LOCATIONS_PAGE_SIZE} total={total} onPageChange={list.setPage} />
      </Container>
      {canCompare && comparison === '1' && <ShopifyStockDialog warehouses={warehouses} onClose={() => setComparison('')} />}
      {history === '1' && <StockHistoryPanel warehouses={warehouses} />}
      <TransfersTable currencyPrefix={currencyPrefix} />
    </>
  );
}
