import { useEffect } from 'react';
import { BookOpen, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatMinor, minorStringToBigInt } from '@tezaccount/shared';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import { useUrlParam } from '../../app/url-state';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { hasAnySessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { CLAIM_RESOLUTION_KEYS, CLAIM_RMA_STATUS_BADGE, parseClaimStatusFilter, resolveClaimsEmptyKey, useWarrantyClaims, type ClaimStatusFilter } from './sales-claims.api';

export interface SalesClaimsTableProps {
  flush?: boolean;
  highlightClaimNumber?: string | null;
  onClearHighlight?: () => void;
  onNavigate: NavigateFn;
}

const PAGE_SIZE = 50;

export function SalesClaimsTable({ flush = false, highlightClaimNumber, onClearHighlight, onNavigate }: SalesClaimsTableProps) {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation(['sales', 'common', 'warranty']);
  const [urlSearch, setUrlSearch] = useUrlParam('cq', '');
  const [urlStatus, setUrlStatus] = useUrlParam('cstatus', 'all');
  const [urlPage, setUrlPage] = useUrlParam('cpage', '0');
  const search = urlSearch || (highlightClaimNumber ?? '');
  const status = parseClaimStatusFilter(urlStatus);
  const page = Math.max(0, Number.parseInt(urlPage, 10) || 0);
  const setPage = (next: number) => setUrlPage(next > 0 ? String(next) : '0');
  const debouncedQ = useDebouncedValue(search, 160);
  const smartQuery = useSmartSettings();
  const session = useSessionQuery().data;
  const canViewKhata = !session || hasAnySessionPermission(session, ['sales_invoices', 'tranche_receipts', 'combined_statements']);
  const canViewWarranty = smartQuery.data?.modules.warranty !== false
    && (!session || hasAnySessionPermission(session, ['customer_claims', 'shelf_alerts', 'quarantine_stock', 'supplier_rma']));

  useEffect(() => {
    if (highlightClaimNumber) {
      setUrlSearch(highlightClaimNumber);
      setUrlStatus('all');
      setUrlPage('0');
    }
  }, [highlightClaimNumber, setUrlPage, setUrlSearch, setUrlStatus]);

  const exactDeepLink = Boolean(highlightClaimNumber && search.trim() === highlightClaimNumber);
  const claimsQuery = useWarrantyClaims({
    limit: PAGE_SIZE, offset: page * PAGE_SIZE, status,
    q: exactDeepLink ? '' : debouncedQ.slice(0, 120),
    claimNumber: exactDeepLink ? (highlightClaimNumber ?? undefined) : undefined,
  });
  const rows = claimsQuery.data?.claims ?? [];
  const total = claimsQuery.data?.totalClaims ?? rows.length;
  const orgCurrency = claimsQuery.data?.baseCurrency ?? session?.organization?.baseCurrency;
  const displayCurrency = orgCurrency && orgCurrency !== 'PKR' ? orgCurrency : currencyPrefix;
  const baseDigits = claimsQuery.data?.baseDigits ?? 2;
  const isStaleQuery = claimsQuery.isPlaceholderData || (!exactDeepLink && search !== debouncedQ);

  useEffect(() => {
    if (isStaleQuery || !claimsQuery.data) {
      return;
    }

    const maxPage = Math.max(0, Math.ceil(claimsQuery.data.totalClaims / PAGE_SIZE) - 1);

    if (page > maxPage) {
      setUrlPage(maxPage > 0 ? String(maxPage) : '0');
    }
  }, [claimsQuery.data, isStaleQuery, page, setUrlPage]);

  const rmaLabels: Record<string, string> = {
    open_with_supplier: t('warranty:rma.status.openWithSupplier'), unrecoverable: t('warranty:rma.status.unrecoverable'),
    supplier_replacement: t('warranty:rma.status.supplierReplacement'), supplier_credit: t('warranty:rma.status.supplierCredit'),
    written_off: t('warranty:rma.status.writtenOff'), not_required: t('warranty:rma.status.notRequired'),
    needs_review: t('warranty:rma.status.needsReview'), customer_logged: t('warranty:rma.status.customerLogged'),
  };

  const tabLabels: Record<ClaimStatusFilter, string> = {
    all: t('returnsPage.claims.allStatuses'), open: t('returnsPage.claims.open'),
    settled: t('returnsPage.claims.settled'), rejected: t('returnsPage.claims.rejected'),
  };

  const isFiltered = status !== 'all' || Boolean(debouncedQ.trim()) || Boolean(highlightClaimNumber);
  const emptyKey = resolveClaimsEmptyKey({
    isPending: claimsQuery.isPending,
    hasData: Boolean(claimsQuery.data),
    isStaleQuery,
    rowCount: rows.length,
    isFiltered,
  });
  const emptyStateMessage = emptyKey ? t(emptyKey) : null;

  const filterStrip = (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {(['all', 'open', 'settled', 'rejected'] as const).map((tab) => (
          <Button key={tab} size="xs" variant={status === tab ? 'dark' : 'outline'} onClick={() => {
            setUrlStatus(tab);
            setUrlPage('0');
          }}>
            {tabLabels[tab]}
          </Button>
        ))}
      </div>
      <ListSearchInput value={search} maxLength={120} placeholder={t('returnsPage.claims.searchPlaceholder')} onChange={(v) => {
        if (highlightClaimNumber && v.trim() !== highlightClaimNumber) {
          onClearHighlight?.();
        }

        setUrlSearch(v);
        setUrlPage('0');
      }} />
    </div>
  );

  return (
    <div className={flush ? 'divide-y divide-[var(--ui-border-base)]' : 'space-y-3'} data-claims-register="true">
      {flush ? <ContainerSection>{filterStrip}</ContainerSection> : filterStrip}

      {claimsQuery.isError && (!claimsQuery.data || claimsQuery.isPlaceholderData) ? (
        <div className={flush ? 'p-4 sm:p-6' : undefined}>
          <QueryErrorState title={t('invoices.loadFailed')} error={claimsQuery.error} onRetry={() => void claimsQuery.refetch()} />
        </div>
      ) : (
        <>
          <TableContainer flush={flush}>
        <table className="w-full min-w-[920px] table-fixed border-collapse text-start">
          <colgroup>
            <col style={{ width: '17%' }} /><col style={{ width: '17%' }} /><col style={{ width: '19%' }} />
            <col style={{ width: '13%' }} /><col style={{ width: '12%' }} /><col style={{ width: '21%' }} /><col style={{ width: 68 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="px-3.5 py-2.5 text-start">{t('returnsPage.claims.columns.claimDate')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('returnsPage.claims.columns.customerInvoice')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('returnsPage.claims.columns.itemQty')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('returnsPage.claims.columns.resolution')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('returnsPage.claims.columns.amount')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('returnsPage.claims.columns.rmaStatus')}</th>
              <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
            </tr>
          </thead>
          <tbody>
            {emptyStateMessage ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">{emptyStateMessage}</td>
              </tr>
            ) : (
              rows.map((claim) => {
                const isHighlighted = Boolean(highlightClaimNumber && claim.claimNumber === highlightClaimNumber);
                const resolutionKey = CLAIM_RESOLUTION_KEYS[claim.resolution];
                const actions: ActionMenuItem[] = [];

                if (claim.customerId && canViewKhata) {
                  actions.push({ label: t('returnsPage.claims.openLedger'), icon: <BookOpen />, onClick: () => onNavigate('khata', { party: claim.customerId ?? undefined }) });
                }

                if (canViewWarranty) {
                  actions.push({ label: t('returnsPage.claims.openRma'), icon: <ShieldAlert />, onClick: () => onNavigate('warranty', { cq: claim.claimNumber }) });
                }

                return (
                  <tr key={claim.id} data-claim-row={claim.claimNumber} className={isHighlighted ? 'bg-emerald-500/[0.06] dark:bg-emerald-500/10' : undefined}>
                    <td className="px-3.5 py-2">
                      <div className="font-mono-num truncate font-medium text-[var(--ui-fg-base)]">{claim.claimNumber}</div>
                      <div className="font-mono-num text-xs text-[var(--ui-fg-muted)]"><DateText value={claim.claimDate} /></div>
                    </td>
                    <td className="px-3.5 py-2">
                      <div className="truncate font-medium text-[var(--ui-fg-base)]" title={claim.customerName ?? undefined}>{claim.customerName ?? '—'}</div>
                      {claim.sourceInvoiceNumber && <div className="font-mono-num truncate text-xs text-[var(--ui-fg-muted)]">{claim.sourceInvoiceNumber}</div>}
                    </td>
                    <td className="px-3.5 py-2">
                      <div className="truncate font-medium text-[var(--ui-fg-base)]" title={claim.productName}>{claim.productName}</div>
                      <div className="truncate text-xs text-[var(--ui-fg-muted)]">×{claim.qty} · {claim.businessUnitName}{claim.serialNumber ? ` · SN ${claim.serialNumber}` : ''}</div>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2">
                      <Badge color={claim.resolution === 'direct_swap' ? 'sky' : 'emerald'}>{resolutionKey ? t(resolutionKey) : claim.resolution.replace(/_/g, ' ')}</Badge>
                    </td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium text-[var(--ui-fg-base)]" dir="ltr">
                      {formatMinor(minorStringToBigInt(claim.approvedAmountMinor), displayCurrency, baseDigits)}
                    </td>
                    <td className="overflow-hidden whitespace-nowrap px-3.5 py-2">
                      <StatusBadge
                        status={claim.claimStatus === 'rejected' ? 'rejected' : (CLAIM_RMA_STATUS_BADGE[claim.supplierRmaStatus] ?? claim.claimStatus)}
                        label={claim.claimStatus === 'rejected' ? t('returnsPage.claims.rejected') : (rmaLabels[claim.supplierRmaStatus] ?? claim.supplierRmaStatus.replace(/_/g, ' '))}
                      />
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <ActionMenu variant="icon" ariaLabel={t('common:fields.actions')} items={actions} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableContainer>

      <PaginationBar flush={flush} page={page} pageSize={PAGE_SIZE} total={total} disabled={isStaleQuery} onPageChange={setPage} />
      </>
      )}
    </div>
  );
}
