import { Download, Save, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useUrlParam } from '../../app/url-state';
import { Button, buttonClasses } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Table, TableActionsHeaderCell, TableBody, TableEmptyRow, TableHead, TableHeaderCell } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { PriceListRateRow } from './price-list-rate-row';
import type { PriceListDto } from './price-lists.api';
import { usePriceListProducts } from './price-lists.queries';
import { usePriceListPage, usePriceListPageBounds } from './use-price-list-page';

export interface PriceListRatesCardProps {
  active: PriceListDto;
  draftRates: Record<string, { price: string; override: boolean }>;
  currencyPrefix: string;
  isSaving: boolean;
  isRemoving?: boolean;
  onChangeDraft: (productId: string, next: { price: string; override: boolean }) => void;
  onSave: () => void;
  onRemoveRate: (productId: string) => void;
}

const PAGE_SIZE = 50;

export function PriceListRatesCard({
  active,
  draftRates,
  currencyPrefix,
  isSaving,
  isRemoving = false,
  onChangeDraft,
  onSave,
  onRemoveRate,
}: PriceListRatesCardProps) {
  const { t } = useTranslation('inventory');
  const paging = usePriceListPage('rate', PAGE_SIZE);
  const [filter, setFilter] = useUrlParam('customOnly', '0');
  const customOnly = filter === '1';
  const query = usePriceListProducts(active.id, paging.filter, customOnly);

  usePriceListPageBounds(paging, query);

  const locked = isSaving || isRemoving || paging.isSearchPending || query.isPlaceholderData;

  function toggleCustomOnly() {
    setFilter(customOnly ? '0' : '1');
    paging.pagination.onPageChange(0);
  }

  return (
    <Container>
      <ContainerHeader
        title={t('priceLists.rates.heading', { name: active.name })}
        subtitle={t('priceLists.rates.hint')}
        actions={(
          <>
            <a
              href={`/api/inventory/price-lists/${encodeURIComponent(active.id)}/export.csv`}
              className={buttonClasses('outline', 'sm')}
            >
              <Download className="size-4" /> {t('priceLists.rates.exportCsv')}
            </a>
            <Button size="sm" variant="dark" onClick={onSave} disabled={locked}>
              <Save className="size-4" /> {t('priceLists.rates.save')}
            </Button>
          </>
        )}
      />

      <ContainerSection className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ui-fg-muted" />
          <Input value={paging.search} maxLength={120} onChange={(e) => paging.onSearch(e.target.value)} placeholder={t('priceLists.rates.searchPlaceholder')} hasLeadingIcon />
        </div>
        <Button size="sm" variant={customOnly ? 'dark' : 'outline'} aria-pressed={customOnly} onClick={toggleCustomOnly}>
          {t('priceLists.rates.customOnly')}
        </Button>
      </ContainerSection>

      {query.isError && (
        <ContainerSection>
          <QueryErrorState title={t('priceLists.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />
        </ContainerSection>
      )}
      <TableContainer flush>
        <Table aria-busy={paging.isSearchPending || query.isFetching}>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-48">{t('priceLists.rates.columns.product')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('priceLists.rates.columns.standardPrice')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-36">{t('priceLists.rates.columns.customRate')}</TableHeaderCell>
              <TableHeaderCell align="center" className="w-36">{t('priceLists.rates.columns.overrideDiscounts')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {query.isPending && <TableEmptyRow colSpan={5}>{t('priceLists.loading')}</TableEmptyRow>}
            {query.data?.total === 0 && <TableEmptyRow colSpan={5}>{t('priceLists.noMatches')}</TableEmptyRow>}
            {query.data?.products.map((prod) => (
              <PriceListRateRow
                key={prod.id}
                product={prod}
                draft={draftRates[prod.id]}
                currencyPrefix={currencyPrefix}
                locked={locked}
                onChangeDraft={onChangeDraft}
                onRemoveRate={onRemoveRate}
              />
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush {...paging.pagination} total={query.data?.total ?? 0} />
    </Container>
  );
}
