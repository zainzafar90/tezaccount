import { keepPreviousData } from '@tanstack/react-query';
import { useTenantQuery } from '../../../app/use-tenant-query';
import type { ParseKeys } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../../app/locale-context';
import { queryKeys } from '../../../app/query-keys';
import { useUrlListParam } from '../../../app/url-list-param';
import { useUrlPagedList } from '../../../app/use-url-paged-list';
import { useUrlParam } from '../../../app/url-state';
import type { NavigateFn } from '../../../app/nav-params';
import { AsyncMultiSelect } from '../../../components/ui/async-multi-select';
import { ContainerSection } from '../../../components/ui/container';
import { ListSearchInput } from '../../../components/ui/list-search-input';
import { MultiSelect } from '../../../components/ui/multi-select';
import { PaginationBar } from '../../../components/ui/pagination-bar';
import { QueryErrorState } from '../../../components/ui/query-error-state';
import type { SelectOption } from '../../../components/ui/select';
import { TableContainer } from '../../../components/ui/table-container';
import { useMastersSearch, type SearchPartyHit } from '../../masters/masters-search.api';
import { fetchClaimList, type ClaimListFilter, type ClaimListParams } from './claims-list.api';
import { WarrantyClaimsTable } from './warranty-claims-table';

const HIGHLIGHT_MS = 6000;
const STATUS_CHOICES = ['open', 'settled', 'rejected'] as const;

export function useClaimListParams() {
  const list = useUrlPagedList('c', 25);
  const resetPage = () => list.setPage(0);
  const [statuses, setStatuses] = useUrlListParam('cstatus', undefined, { allowed: STATUS_CHOICES, onReset: resetPage });
  const [customerIds, setCustomerIds] = useUrlListParam('ccustomerIds', undefined, { onReset: resetPage });
  const [highlightId, setHighlightId] = useUrlParam('highlight', '');
  const [pickedCustomers, setPickedCustomers] = useState<Record<string, SelectOption>>({});
  const needNames = customerIds.some((id) => !pickedCustomers[id]);
  const hydrate = useMastersSearch<SearchPartyHit>('customers', '', needNames, 100);
  const selectedCustomers = customerIds.map((id) => {
    if (pickedCustomers[id]) {
      return pickedCustomers[id];
    }

    const hit = hydrate.data?.items.find((item) => item.id === id);

    return hit ? { value: hit.id, label: hit.businessName, description: hit.accountNumber } : { value: id, label: id };
  });

  function onCustomersChange(next: SelectOption[]) {
    setPickedCustomers((prev) => {
      const merged = { ...prev };

      for (const opt of next) {
        merged[opt.value] = opt;
      }

      return merged;
    });
    setCustomerIds(next.map((opt) => opt.value));
  }

  function focusClaim(claimId: string) {
    list.setSearch('');
    setStatuses([]);
    setCustomerIds([]);
    setHighlightId(claimId);
  }

  return {
    ...list,
    statuses: statuses as ClaimListFilter[],
    setStatuses,
    selectedCustomers,
    onCustomersChange,
    highlightId,
    setHighlightId,
    focusClaim,
    params: {
      ...list.params,
      statuses: statuses.length > 0 ? (statuses as ClaimListFilter[]) : undefined,
      customerIds: customerIds.length > 0 ? customerIds : undefined,
    },
  };
}

function useClaimList(params: ClaimListParams, enabled = true) {
  return useTenantQuery({
    queryKey: [...queryKeys.salesClaims, params] as const,
    queryFn: ({ signal }) => fetchClaimList(params, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

const FILTER_LABELS: Record<(typeof STATUS_CHOICES)[number], ParseKeys<'sales'>> = {
  open: 'warrantyClaims.filters.open',
  settled: 'warrantyClaims.filters.settled',
  rejected: 'warrantyClaims.filters.rejected',
};

export function WarrantyClaimsPanel({ onNavigate }: { onNavigate: NavigateFn }) {
  const { t } = useTranslation(['sales', 'common']);
  const { currencyPrefix } = useLocale();
  const claims = useClaimListParams();
  const query = useClaimList(claims.params);
  const { setHighlightId, setPage } = claims;

  const rows = query.data?.claims ?? [];
  const counts = query.data?.counts;
  const orgCurrency = query.data?.baseCurrency;
  const displayCurrency = orgCurrency && orgCurrency !== 'PKR' ? orgCurrency : currencyPrefix;
  const baseDigits = query.data?.baseDigits ?? 2;
  const highlighted = rows.some((row) => row.id === claims.highlightId || row.claimNumber === claims.highlightId);
  const statusOptions = STATUS_CHOICES.map((value) => ({
    value,
    label: t(FILTER_LABELS[value]),
    description: counts ? String(counts[value]) : undefined,
  }));

  useEffect(() => {
    if (query.isPlaceholderData || !query.data) {
      return;
    }

    const maxPage = Math.max(0, Math.ceil(query.data.total / claims.pageSize) - 1);

    if (claims.page > maxPage) {
      setPage(maxPage);
    }
  }, [claims.page, claims.pageSize, query.data, query.isPlaceholderData, setPage]);

  useEffect(() => {
    if (!highlighted) {
      return undefined;
    }

    const timer = window.setTimeout(() => setHighlightId(''), HIGHLIGHT_MS);

    return () => window.clearTimeout(timer);
  }, [highlighted, setHighlightId]);

  return (
    <>
      <ContainerSection className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-56">
            <AsyncMultiSelect
              ariaLabel={t('invoices.filters.allCustomers')}
              entityType="customers"
              value={claims.selectedCustomers}
              allLabel={t('invoices.filters.allCustomers')}
              searchPlaceholder={t('invoices.filters.customerSearch')}
              countLabel={(count) => t('invoices.filters.customersCount', { count })}
              clearLabel={t('invoices.filters.allCustomers')}
              mapOption={(item) => ({ value: item.id, label: item.businessName, description: item.accountNumber })}
              onChange={claims.onCustomersChange}
            />
          </div>
          <MultiSelect
            ariaLabel={t('warrantyClaims.statusLabel')}
            allLabel={t('warrantyClaims.statusLabel')}
            clearLabel={t('warrantyClaims.filters.all')}
            countLabel={(count) => t('common:choices.selectedCount', { count })}
            value={claims.statuses}
            options={statusOptions}
            className="w-full sm:w-44"
            onChange={claims.setStatuses}
          />
          <div className="w-full sm:ms-auto sm:w-64">
            <ListSearchInput value={claims.search} onChange={claims.setSearch} placeholder={t('warrantyClaims.searchPlaceholder')} />
          </div>
        </div>
        {query.isError && (
          <QueryErrorState title={t('warrantyClaims.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />
        )}
      </ContainerSection>
      <TableContainer flush>
        <WarrantyClaimsTable
          rows={rows}
          highlightId={claims.highlightId}
          currencyPrefix={displayCurrency}
          baseDigits={baseDigits}
          emptyLabel={query.isPending ? t('warrantyClaims.loading') : t('warrantyClaims.empty')}
          onNavigate={onNavigate}
        />
      </TableContainer>
      <PaginationBar flush page={claims.page} pageSize={claims.pageSize} total={query.data?.total ?? 0} disabled={query.isPlaceholderData} onPageChange={claims.setPage} />
    </>
  );
}
