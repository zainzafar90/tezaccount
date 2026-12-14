import { Download, Save, Search, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useUrlParam } from '../../app/url-state';
import { Button, buttonClasses } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { FIELD_CLASSES } from '../../components/ui/field-styles';
import { IconButton } from '../../components/ui/icon-button';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { PriceListDto, PriceListProduct } from './price-lists.api';
import { usePriceListPage, usePriceListPageBounds, usePriceListProducts } from './price-lists.queries';

export interface DraftRate {
  price: string;
  override: boolean;
}

interface RateRowHandlers {
  currencyPrefix: string;
  onChangeDraft: (productId: string, next: DraftRate) => void;
  onRemoveRate: (productId: string) => void;
}

export interface PriceListRatesCardProps extends RateRowHandlers {
  active: PriceListDto;
  draftRates: Record<string, DraftRate>;
  isLocked: boolean;
  onSave: () => void;
}

const PAGE_SIZE = 50;

function PriceListRateRow({ product, draft, currencyPrefix, locked, onChangeDraft, onRemoveRate }: RateRowHandlers & {
  product: PriceListProduct;
  draft?: DraftRate;
  locked: boolean;
}) {
  const { t } = useTranslation('inventory');
  const priceVal = draft?.price ?? product.customPrice ?? '';
  const overrideVal = draft?.override ?? product.overrideDiscounts ?? true;
  const label = product.code + ' · ' + product.name;
  const removeLabel = t('priceLists.rates.removeRate', { product: product.name });

  return (
    <TableRow>
      <TableCell className="max-w-64">
        <span title={label} className="block truncate font-medium text-ui-fg-base">{label}</span>
      </TableCell>
      <TableCell isNumeric>{formatDisplayCurrency(Number(product.salePrice), currencyPrefix)}</TableCell>
      <TableCell align="end">
        <input type="number" aria-label={t('priceLists.rates.columns.customRate') + ' ' + product.code} min={0.01} disabled={locked}
          step="0.01" value={priceVal} placeholder={t('priceLists.rates.standardPlaceholder')}
          onChange={(e) => onChangeDraft(product.id, { price: e.target.value, override: overrideVal })}
          className={cn('font-mono-num h-8 w-28 px-2 text-end text-sm placeholder:text-ui-fg-muted sm:h-7', FIELD_CLASSES)} />
      </TableCell>
      <TableCell align="center">
        <input type="checkbox" aria-label={t('priceLists.rates.columns.overrideDiscounts') + ' ' + product.code}
          disabled={locked || !priceVal} checked={!!priceVal && overrideVal}
          onChange={(e) => onChangeDraft(product.id, { price: priceVal, override: e.target.checked })}
          className="size-4 cursor-pointer accent-emerald-600" />
      </TableCell>
      <TableActionsCell>
        {product.customPrice !== null && (
          <IconButton variant="transparent" size="xs" disabled={locked} aria-label={removeLabel} title={removeLabel}
            onClick={() => onRemoveRate(product.id)} className="hover:text-ui-fg-error">
            <Trash2 />
          </IconButton>
        )}
      </TableActionsCell>
    </TableRow>
  );
}

export function PriceListRatesCard({ active, draftRates, isLocked, onSave, ...row }: PriceListRatesCardProps) {
  const { t } = useTranslation('inventory');
  const paging = usePriceListPage('rate', PAGE_SIZE);
  const [filter, setFilter] = useUrlParam('customOnly', '0');
  const customOnly = filter === '1';
  const query = usePriceListProducts(active.id, paging.filter, customOnly);

  usePriceListPageBounds(paging, query);

  const locked = isLocked || paging.isSearchPending || query.isPlaceholderData;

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
            <a href={`/api/inventory/price-lists/${encodeURIComponent(active.id)}/export.csv`} className={buttonClasses('outline', 'sm')}>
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
              <PriceListRateRow key={prod.id} product={prod} draft={draftRates[prod.id]} locked={locked} {...row} />
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush {...paging.pagination} total={query.data?.total ?? 0} />
    </Container>
  );
}
