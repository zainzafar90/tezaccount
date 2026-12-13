import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { useTransfersPage } from './warehouses.queries';

export interface TransfersTableProps {
  currencyPrefix: string;
}

const TRANSFERS_PAGE_SIZE = 25;

export function TransfersTable({ currencyPrefix }: TransfersTableProps) {
  const { t } = useTranslation('inventory');
  const list = useUrlPagedList('t', TRANSFERS_PAGE_SIZE);
  const query = useTransfersPage(list.params);
  const transfers = query.data?.transfers ?? [];
  const total = query.data?.totalTransfers ?? 0;
  const totalCost = query.data?.filteredTotalCost ?? null;
  const subtitle = totalCost === null
    ? undefined
    : t('warehouses.locations.transfersTotal', { count: total, amount: formatDisplayCurrency(totalCost, currencyPrefix) });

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
