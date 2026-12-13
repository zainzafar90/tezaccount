import { useQuery } from '@tanstack/react-query';
import { formatMinor, minorStringToBigInt } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { requestJson } from '../../app/http-client';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import { queryKeys } from '../../app/query-keys';
import { useUrlParam } from '../../app/url-state';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { ActionMenu } from '../../components/ui/action-menu';
import { DateText } from '../../components/ui/date-text';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Select } from '../../components/ui/select';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { SupplierRmaStatus } from '../shelf-warranty/supplier-rma-status';
import { claimResolutionKey } from '../khata/claim-resolution-key';

interface ClaimRow {
  id: string;
  claimNumber: string;
  claimDate: string;
  customerId: string | null;
  customerName: string | null;
  productName: string;
  sourceInvoiceNumber: string | null;
  serialNumber: string | null;
  qty: string;
  claimStatus: string;
  resolution: string;
  approvedAmountMinor: string;
  supplierRmaStatus: string;
}

export function WarrantyClaimsTable({ onNavigate }: { onNavigate: NavigateFn }) {
  const { t } = useTranslation(['sales', 'common']);
  const { t: ledger } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const list = useUrlPagedList('claim', 25);
  const [filter, setFilter] = useUrlParam('claimStatus', 'all');
  const status = ['open', 'settled', 'rejected'].includes(filter) ? filter : 'all';
  const search = new URLSearchParams({
    status, limit: String(list.pageSize), offset: String(list.params.offset), q: list.params.q ?? '',
  });
  const query = useQuery({
    queryKey: [...queryKeys.claims, status, list.params],
    queryFn: ({ signal }) => requestJson<{ claims: ClaimRow[]; totalClaims: number }>(`/api/claims?${search}`, { signal }),
  });

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <ListSearchInput value={list.search} onChange={term => list.setSearch(term.slice(0, 120))} />
        <Select compact ariaLabel={t('returnsPage.status')} value={status}
          options={[
            { value: 'all', label: t('returnsPage.all') }, { value: 'open', label: t('returnsPage.open') },
            { value: 'settled', label: t('returnsPage.settled') }, { value: 'rejected', label: t('returnsPage.rejected') },
          ]}
          onChange={next => {
            setFilter(next);
            list.setPage(0);
          }} />
      </div>
      {query.isError && <QueryErrorState title={t('returnsPage.claims')} error={query.error} onRetry={() => void query.refetch()} />}
      <TableContainer>
        <table className="ui-fixed w-full min-w-[1100px] text-start">
          <thead><tr>
            <th>{t('returnsPage.claim')}</th><th>{t('returnsPage.customer')}</th>
            <th>{t('returnsPage.product')}</th><th>{t('returnsPage.resolution')}</th>
            <th>{t('returnsPage.status')}</th><th>{t('returnsPage.rma')}</th><th className="ui-actions" aria-label={t('common:fields.actions')} />
          </tr></thead>
          <tbody>
            {query.data?.claims.map(row => (
              <tr key={row.id} aria-current={row.claimNumber === list.params.q || undefined} className="aria-current:bg-emerald-500/10">
                <td>{row.claimNumber}<p><DateText value={row.claimDate} /></p></td>
                <td>{row.customerName ?? '—'}<p>{row.sourceInvoiceNumber}</p></td>
                <td>{Number(row.qty)} × {row.productName}<p>{row.serialNumber}</p></td>
                <td>{ledger(claimResolutionKey(row.resolution))}
                  <p>{formatMinor(minorStringToBigInt(row.approvedAmountMinor), currencyPrefix)}</p>
                </td>
                <td><StatusBadge status={row.claimStatus} /></td>
                <td><SupplierRmaStatus status={row.supplierRmaStatus} /></td>
                <td className="text-end">
                  <ActionMenu items={[
                    ...(row.customerId ? [{ label: t('returnsPage.ledger'), onClick: () => onNavigate('khata', { party: row.customerId ?? undefined }) }] : []),
                    { label: t('returnsPage.rma'), onClick: () => onNavigate('warranty', { cq: row.claimNumber }) },
                  ]} />
                </td>
              </tr>
            ))}
            {query.isPending && <tr><td colSpan={7}>{t('invoices.loading')}</td></tr>}
            {query.data?.claims.length === 0 && <tr><td colSpan={7}>{t('returnsPage.empty')}</td></tr>}
          </tbody>
        </table>
      </TableContainer>
      <PaginationBar page={list.page} pageSize={list.pageSize} total={query.data?.totalClaims ?? 0} onPageChange={list.setPage} />
    </>
  );
}
