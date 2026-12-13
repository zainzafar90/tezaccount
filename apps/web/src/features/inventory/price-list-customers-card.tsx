import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import type { PriceListDto } from './price-lists.api';
import { useAssignPriceListCustomersMutation, usePriceListCustomers } from './price-lists.queries';
import { usePriceListPage, usePriceListPageBounds } from './use-price-list-page';

export function PriceListCustomersCard({ active }: { active: PriceListDto }) {
  const { t } = useTranslation('inventory');
  const paging = usePriceListPage('customer', 20);
  const query = usePriceListCustomers(active.id, paging.filter);

  usePriceListPageBounds(paging, query);

  const mutation = useAssignPriceListCustomersMutation();
  const loading = paging.isSearchPending || query.isFetching;

  async function toggle(customerId: string, assigned: boolean) {
    try {
      await mutation.mutateAsync({ id: active.id, customerId, assigned });
      toast.success(t('priceLists.toast.customersUpdated'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <Container>
      <ContainerHeader title={t('priceLists.assignedHeading')} />
      <ContainerSection className="space-y-3">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ui-fg-muted" />
          <Input
            aria-label={t('priceLists.searchCustomers')}
            placeholder={t('priceLists.searchCustomers')}
            maxLength={120}
            value={paging.search}
            onChange={(e) => paging.onSearch(e.target.value)}
            hasLeadingIcon
          />
        </div>
        {query.isError && <QueryErrorState title={t('priceLists.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />}
        {query.isPending && <p className="text-sm text-ui-fg-muted">{t('priceLists.loading')}</p>}
        {query.data?.total === 0 && <p className="py-4 text-center text-sm text-ui-fg-muted">{t('priceLists.noMatches')}</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-busy={loading}>
          {query.data?.customers.map((c) => (
            <label
              key={c.id}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-ui-bg-component px-3 py-2 text-sm shadow-borders-base transition-colors hover:bg-ui-bg-base-hover"
            >
              <span className="min-w-0 truncate">
                <span className="font-medium text-ui-fg-base">{c.name}</span>
                <span className="font-mono-num text-ui-fg-subtle"> ({c.accountNumber})</span>
              </span>
              <input
                type="checkbox"
                checked={c.assigned}
                disabled={mutation.isPending || loading || (!c.assigned && active.status !== 'active')}
                onChange={(e) => void toggle(c.id, e.target.checked)}
                className="size-4 shrink-0 cursor-pointer accent-emerald-600"
              />
            </label>
          ))}
        </div>
      </ContainerSection>
      <PaginationBar flush {...paging.pagination} total={query.data?.total ?? 0} />
    </Container>
  );
}
