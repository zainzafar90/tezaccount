import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { queryKeys } from '../../app/query-keys';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { WarehousesOverviewDto } from './warehouses.api';
import { useStockAdjustments } from './warehouses.queries';

export interface StockAdjustmentsPanelProps {
  header: ReactNode;
  productUoms: WarehousesOverviewDto['productUoms'];
  currencyPrefix: string;
}

const ADJUSTMENTS_PAGE_SIZE = 25;

export function StockAdjustmentsPanel({ header, productUoms, currencyPrefix }: StockAdjustmentsPanelProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const queryClient = useQueryClient();
  const list = useUrlPagedList('a', ADJUSTMENTS_PAGE_SIZE);
  const query = useStockAdjustments(list.params);
  const adjustments = query.data?.adjustments ?? [];
  const total = query.data?.totalAdjustments ?? 0;
  const totalValue = query.data?.filteredTotalValue ?? null;
  const showLoadingRow = query.isPending
    || (query.isFetching && adjustments.length === 0 && (query.isPlaceholderData || query.isError));
  const showEmptyRow = !showLoadingRow && !query.isError && adjustments.length === 0;

  return (
    <>
      <Container>
        {header}
        <ContainerSection className="flex flex-wrap items-center justify-between gap-2">
          <ListSearchInput value={list.search} onChange={list.setSearch} />
          {totalValue !== null && (
            <span className="font-mono-num text-sm text-ui-fg-subtle">
              {t('adjustments.filteredTotal', { count: total, amount: formatDisplayCurrency(totalValue, currencyPrefix) })}
            </span>
          )}
        </ContainerSection>
        {query.isError && (
          <ContainerSection>
            <QueryErrorState
              title={t('adjustments.loadFailed')}
              error={query.error}
              onRetry={() => void queryClient.refetchQueries({ queryKey: [...queryKeys.warehousesOverview, 'adjustments'], type: 'active' })}
            />
          </ContainerSection>
        )}
        <TableContainer flush>
          <Table aria-busy={query.isPending || query.isFetching}>
            <TableHead>
              <tr>
                <TableHeaderCell className="w-36">{t('adjustments.columns.ref')}</TableHeaderCell>
                <TableHeaderCell className="w-32">{t('adjustments.columns.date')}</TableHeaderCell>
                <TableHeaderCell className="w-28">{t('adjustments.columns.type')}</TableHeaderCell>
                <TableHeaderCell className="min-w-56">{t('adjustments.columns.item')}</TableHeaderCell>
                <TableHeaderCell align="end" className="w-36">{t('adjustments.columns.value')}</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {showLoadingRow && <TableEmptyRow colSpan={5}>{t('adjustments.loading')}</TableEmptyRow>}
              {showEmptyRow && <TableEmptyRow colSpan={5}>{t('adjustments.empty')}</TableEmptyRow>}
              {adjustments.map((adj) => (
                <TableRow key={adj.id}>
                  <TableCell className="font-mono-num font-medium text-ui-fg-base" dir="ltr">{adj.voucherNo}</TableCell>
                  <TableCell className="font-mono-num"><DateText value={adj.date} /></TableCell>
                  <TableCell>
                    <Badge color={adj.direction === 'in' ? 'emerald' : 'amber'}>
                      {adj.direction === 'in' ? t('adjustments.stockIn') : t('adjustments.stockOut')}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-80">
                    <span title={adj.productName} className="block truncate text-ui-fg-base">{adj.productName}</span>
                  </TableCell>
                  <TableCell isNumeric className="text-ui-fg-base">
                    {adj.value === null ? t('adjustments.hidden') : formatDisplayCurrency(adj.value, currencyPrefix)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        <PaginationBar flush page={list.page} pageSize={ADJUSTMENTS_PAGE_SIZE} total={total} onPageChange={list.setPage} />
      </Container>

      <Container>
        <ContainerHeader title={t('adjustments.packSizes', { count: productUoms.length })} />
        <TableContainer flush>
          <Table>
            <TableHead>
              <tr>
                <TableHeaderCell className="min-w-56">{t('adjustments.packColumns.product')}</TableHeaderCell>
                <TableHeaderCell className="w-32">{t('adjustments.packColumns.packUnit')}</TableHeaderCell>
                <TableHeaderCell align="end" className="w-32">{t('adjustments.packColumns.unitsPerPack')}</TableHeaderCell>
                <TableHeaderCell align="end" className="w-36">{t('adjustments.packColumns.packPrice')}</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {productUoms.length === 0 && <TableEmptyRow colSpan={4}>{t('adjustments.packEmpty')}</TableEmptyRow>}
              {productUoms.map((pu) => (
                <TableRow key={pu.id}>
                  <TableCell className="max-w-80">
                    <span title={pu.productName} className="block truncate font-medium text-ui-fg-base">{pu.productName}</span>
                  </TableCell>
                  <TableCell><Badge color="zinc">{pu.uomCode}</Badge></TableCell>
                  <TableCell isNumeric>{pu.conversionFactor}</TableCell>
                  <TableCell isNumeric className="text-ui-fg-base">
                    {pu.salePrice !== null ? formatDisplayCurrency(pu.salePrice, currencyPrefix) : t('adjustments.packAuto')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Container>
    </>
  );
}
