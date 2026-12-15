import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ParseKeys } from 'i18next';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../../app/locale-context';
import { queryKeys } from '../../../app/query-keys';
import { useUrlPagedList } from '../../../app/use-url-paged-list';
import { useUrlParam } from '../../../app/url-state';
import type { NavigateFn } from '../../../app/nav-params';
import { ContainerSection } from '../../../components/ui/container';
import { ListSearchInput } from '../../../components/ui/list-search-input';
import { PaginationBar } from '../../../components/ui/pagination-bar';
import { QueryErrorState } from '../../../components/ui/query-error-state';
import { TableContainer } from '../../../components/ui/table-container';
import { ViewTabs } from '../view-tabs';
import { CLAIM_LIST_FILTERS, fetchClaimList, parseClaimListFilter, type ClaimListFilter, type ClaimListParams } from './claims-list.api';
import { WarrantyClaimsTable } from './warranty-claims-table';

const HIGHLIGHT_MS = 6000;

export function useClaimListParams() {
  const list = useUrlPagedList('c', 25);
  const [rawStatus, setRawStatus] = useUrlParam('cstatus', 'all');
  const [highlightId, setHighlightId] = useUrlParam('highlight', '');
  const status = parseClaimListFilter(rawStatus);

  function setStatus(next: ClaimListFilter) {
    setRawStatus(next);
    list.setPage(0);
  }

  function focusClaim(claimId: string) {
    list.setSearch('');
    setRawStatus('all');
    setHighlightId(claimId);
  }

  return {
    ...list, status, setStatus, highlightId, setHighlightId, focusClaim,
    params: { ...list.params, status },
  };
}

function useClaimList(params: ClaimListParams, enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.salesClaims, params] as const,
    queryFn: ({ signal }) => fetchClaimList(params, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

const FILTER_LABELS: Record<ClaimListFilter, ParseKeys<'sales'>> = {
  open: 'warrantyClaims.filters.open',
  settled: 'warrantyClaims.filters.settled',
  rejected: 'warrantyClaims.filters.rejected',
  all: 'warrantyClaims.filters.all',
};

export function WarrantyClaimsPanel({ onNavigate }: { onNavigate: NavigateFn }) {
  const { t } = useTranslation('sales');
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
  const statusOptions = CLAIM_LIST_FILTERS.map((value) => ({ value, label: t(FILTER_LABELS[value]), count: counts?.[value] }));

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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ViewTabs label={t('warrantyClaims.statusLabel')} value={claims.status} options={statusOptions} onChange={claims.setStatus} />
          <ListSearchInput value={claims.search} onChange={claims.setSearch} placeholder={t('warrantyClaims.searchPlaceholder')} />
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
