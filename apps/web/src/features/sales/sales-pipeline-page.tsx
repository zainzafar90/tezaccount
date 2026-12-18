import { keepPreviousData } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import { formatMinor } from '@tezaccount/shared';
import { useEffect } from 'react';
import { FilePlus2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, NavigateFn } from '../../app/nav-items';
import { queryKeys } from '../../app/query-keys';
import { useUrlParam } from '../../app/url-state';
import { usePageParam } from '../../app/use-page-param';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SegmentedButtons, useDirectoryPagePending } from '../masters/directory-filters';
import { fetchQuotations } from '../quotations/quotations.api';
import { SalesOrderList } from './sales-order-list';
import { SalesDispatchNotes, SalesPipelineQuotes } from './sales-pipeline-tables';
import { SalesRegisterFilters } from './sales-register-filters';
import { fetchSalesOrders, useSalesPipelineMutations } from './sales.api';
import { useSalesRegisterFilters } from './use-sales-register-filters';

export type SalesPipelineTab = 'quotations' | 'orders';

export interface SalesPipelinePageProps {
  initialTab?: SalesPipelineTab;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
  onNavigate?: NavigateFn;
}

export function SalesPipelinePage({
  initialTab = 'quotations', initialAction, actionSeq, onConsumeAction, onNavigate,
}: SalesPipelinePageProps) {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation(['sales', 'common']);
  const [tab, setTab] = useUrlParam('tab', initialTab);
  const [quotePage, setQuotePage] = usePageParam('quotePage');
  const filters = useSalesRegisterFilters('orders');
  const orders = useTenantQuery({
    queryKey: [...queryKeys.salesPipeline, 'orders', filters.params],
    queryFn: ({ signal }) => fetchSalesOrders(filters.params, signal),
    placeholderData: keepPreviousData,
  });
  const data = orders.data;
  const showQuotes = tab === 'quotations' && data?.totalQuotations !== undefined;
  const quotes = useTenantQuery({
    queryKey: [...queryKeys.salesPipeline, 'quotation-tab', quotePage],
    queryFn: ({ signal }) => fetchQuotations({ limit: 50, offset: quotePage * 50 }, signal),
    enabled: showQuotes,
    placeholderData: keepPreviousData,
  });
  const muts = useSalesPipelineMutations(msg => toast.success(msg), msg => toast.error(msg));
  const canCreate = showQuotes ? data?.canCreateQuote : data?.canCreateOrder;
  const quoteDocType = showQuotes ? 'SQ' : 'SO';

  const pending = useDirectoryPagePending(filters, data?.totalOrders, orders.isPlaceholderData);

  useEffect(() => {
    if (data && initialAction === 'new') {
      onConsumeAction?.();

      if (canCreate) {
        onNavigate?.('sales-quotation-workbench', { quoteDocType });
      }
    }
  }, [initialAction, actionSeq, onConsumeAction, onNavigate, quoteDocType, canCreate, data]);

  if (orders.isPending) {
    return <PageSkeleton variant="table" label={t('pipeline.loadingOrders')} />;
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <SalesRegisterFilters filters={filters} />
        <QueryErrorState title={t('pipeline.loadFailed')} error={orders.error} onRetry={() => void orders.refetch()} />
      </div>
    );
  }

  const subtitle = showQuotes ? t('pipeline.quotationCount', { count: data.totalQuotations }) : (
    <>
      {t('pipeline.orderCount', {
        orders: t('pipeline.orders', { count: data.totalOrders }),
        dispatches: t('pipeline.dispatches', { count: data.dispatches.length }),
      })}
      {' · '}{t('common:fields.total')} <bdi>{formatMinor(BigInt(data.totalMinor), currencyPrefix)}</bdi>
    </>
  );

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          level="h1"
          title={showQuotes ? t('pipeline.quotations') : t('pipeline.salesOrders')}
          subtitle={subtitle}
          actions={canCreate && (
            <Button size="sm" variant="primary" onClick={() => onNavigate?.('sales-quotation-workbench', { quoteDocType })}>
              <FilePlus2 className="size-3.5" /> {showQuotes ? t('pipeline.newQuotation') : t('pipeline.newOrder')}
            </Button>
          )}
        />
        <ContainerSection className="space-y-3">
          {data.totalQuotations !== undefined && (
            <SegmentedButtons
              label={t('pipeline.salesOrders')}
              value={showQuotes ? 'quotations' : 'orders'}
              options={[
                { id: 'quotations', label: t('pipeline.quotationsTab', { n: data.totalQuotations }) },
                { id: 'orders', label: t('pipeline.ordersTab', { n: data.totalOrders }) },
              ]}
              onChange={setTab}
            />
          )}
          {!showQuotes && <SalesRegisterFilters filters={filters} />}
        </ContainerSection>
        {!showQuotes && (
          <>
            <SalesOrderList
              data={data} mutations={muts} refreshing={pending || orders.isFetching}
              sortBy={filters.sortBy} sortDir={filters.sortDir} onSort={filters.handleSort}
            />
            <PaginationBar flush page={filters.page} pageSize={filters.pageSize} total={data.totalOrders} onPageChange={filters.setPage} />
          </>
        )}
        {showQuotes && (
          <SalesPipelineQuotes
            data={quotes.data} error={quotes.error} isError={quotes.isError} isFetching={quotes.isFetching}
            canCreateOrder={data.canCreateOrder} converting={muts.convertQuote.isPending}
            page={quotePage} onPageChange={setQuotePage} onRetry={() => void quotes.refetch()} onConvert={(id) => muts.convertQuote.mutate(id)}
          />
        )}
      </Container>
      {!showQuotes && data.dispatches.length > 0 && (
        <SalesDispatchNotes dispatches={data.dispatches} busy={pending || orders.isFetching || muts.dispatchOrder.isPending || muts.invoiceOrder.isPending} />
      )}
    </div>
  );
}
