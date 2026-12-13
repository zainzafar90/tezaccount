import { useEffect, useState } from 'react';
import { BookOpen, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatMinor, minorStringToBigInt } from '@tezaccount/shared';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { useWarrantyClaims, type ClaimStatusFilter } from './sales-claims.api';

export interface SalesClaimsTableProps {
  highlightClaimNumber?: string | null;
  onClearHighlight?: () => void;
  onNavigate: NavigateFn;
}

const PAGE_SIZE = 50;

const RESOLUTION_KEYS: Record<string, 'quickReturn.resolutions.invoice_credit' | 'quickReturn.resolutions.direct_swap' | 'quickReturn.resolutions.partial_allowance'> = {
  invoice_credit: 'quickReturn.resolutions.invoice_credit',
  direct_swap: 'quickReturn.resolutions.direct_swap',
  partial_allowance: 'quickReturn.resolutions.partial_allowance',
};

const RMA_STATUS_BADGE: Record<string, string> = {
  open_with_supplier: 'pending', supplier_replacement: 'settled',
  supplier_credit: 'settled', written_off: 'voided',
  not_required: 'settled', needs_review: 'pending',
  unrecoverable: 'voided', customer_logged: 'open',
};

export function SalesClaimsTable({ highlightClaimNumber, onClearHighlight, onNavigate }: SalesClaimsTableProps) {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation(['sales', 'common', 'warranty']);
  const [search, setSearch] = useState(() => highlightClaimNumber ?? '');
  const [status, setStatus] = useState<ClaimStatusFilter>('all');
  const [page, setPage] = useState(0);
  const debouncedQ = useDebouncedValue(search, 160);
  const smartQuery = useSmartSettings();
  const warrantyEnabled = smartQuery.data?.modules.warranty !== false;

  useEffect(() => {
    if (highlightClaimNumber) {
      setSearch(highlightClaimNumber);
      setStatus('all');
      setPage(0);
    }
  }, [highlightClaimNumber]);

  const exactDeepLink = Boolean(highlightClaimNumber && search.trim() === highlightClaimNumber);
  const claimsQuery = useWarrantyClaims({
    limit: PAGE_SIZE, offset: page * PAGE_SIZE, status,
    q: exactDeepLink ? '' : debouncedQ.slice(0, 120),
    claimNumber: exactDeepLink ? (highlightClaimNumber ?? undefined) : undefined,
  });
  const rows = claimsQuery.data?.claims ?? [];
  const total = claimsQuery.data?.totalClaims ?? rows.length;
  const baseDigits = claimsQuery.data?.baseDigits ?? 2;

  function resolutionLabel(resolution: string): string {
    const key = RESOLUTION_KEYS[resolution];

    return key ? t(key) : resolution.replace(/_/g, ' ');
  }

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

  return (
    <div className="space-y-3" data-claims-register="true">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'open', 'settled', 'rejected'] as const).map((tab) => (
            <Button
              key={tab} size="xs" variant={status === tab ? 'dark' : 'outline'}
              onClick={() => {
                setStatus(tab);
                setPage(0);
              }}
            >
              {tabLabels[tab]}
            </Button>
          ))}
        </div>
        <ListSearchInput
          value={search} maxLength={120} placeholder={t('returnsPage.claims.searchPlaceholder')}
          onChange={(v) => {
            if (highlightClaimNumber && v.trim() !== highlightClaimNumber) {
              onClearHighlight?.();
            }

            setSearch(v);
            setPage(0);
          }}
        />
      </div>

      {claimsQuery.isError && !claimsQuery.data ? (
        <QueryErrorState title={t('invoices.loadFailed')} error={claimsQuery.error} onRetry={() => void claimsQuery.refetch()} />
      ) : (
        <>
          <TableContainer>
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
              <th className="px-3.5 py-2.5 text-end">{t('common:fields.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">
                  {t('returnsPage.claims.empty')}
                </td>
              </tr>
            ) : (
              rows.map((claim) => {
                const isHighlighted = Boolean(highlightClaimNumber && claim.claimNumber === highlightClaimNumber);
                const actions: ActionMenuItem[] = [];

                if (claim.customerId) {
                  actions.push({
                    label: t('returnsPage.claims.openLedger'), icon: <BookOpen />,
                    onClick: () => onNavigate('khata', { party: claim.customerId ?? undefined }),
                  });
                }

                if (warrantyEnabled) {
                  actions.push({
                    label: t('returnsPage.claims.openRma'), icon: <ShieldAlert />,
                    onClick: () => onNavigate('warranty', { cq: claim.claimNumber }),
                  });
                }

                return (
                  <tr key={claim.id} data-claim-row={claim.claimNumber} className={isHighlighted ? 'bg-emerald-500/[0.06] dark:bg-emerald-500/10' : undefined}>
                    <td className="px-3.5 py-2">
                      <div className="font-mono-num truncate font-medium text-[var(--ui-fg-base)]">{claim.claimNumber}</div>
                      <div className="font-mono-num text-xs text-[var(--ui-fg-muted)]"><DateText value={claim.claimDate} /></div>
                    </td>
                    <td className="px-3.5 py-2">
                      <div className="truncate font-medium text-[var(--ui-fg-base)]" title={claim.customerName ?? undefined}>
                        {claim.customerName ?? '—'}
                      </div>
                      {claim.sourceInvoiceNumber && (
                        <div className="font-mono-num truncate text-xs text-[var(--ui-fg-muted)]">{claim.sourceInvoiceNumber}</div>
                      )}
                    </td>
                    <td className="px-3.5 py-2">
                      <div className="truncate font-medium text-[var(--ui-fg-base)]" title={claim.productName}>
                        {claim.productName}
                      </div>
                      <div className="truncate text-xs text-[var(--ui-fg-muted)]">
                        ×{claim.qty} · {claim.businessUnitName}
                        {claim.serialNumber ? ` · SN ${claim.serialNumber}` : ''}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2">
                      <Badge color={claim.resolution === 'direct_swap' ? 'sky' : 'emerald'}>
                        {resolutionLabel(claim.resolution)}
                      </Badge>
                    </td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium text-[var(--ui-fg-base)]" dir="ltr">
                      {formatMinor(minorStringToBigInt(claim.approvedAmountMinor), currencyPrefix, baseDigits)}
                    </td>
                    <td className="overflow-hidden whitespace-nowrap px-3.5 py-2">
                      {claim.claimStatus === 'rejected' ? (
                        <StatusBadge status="rejected" label={t('returnsPage.claims.rejected')} />
                      ) : (
                        <StatusBadge
                          status={RMA_STATUS_BADGE[claim.supplierRmaStatus] ?? claim.claimStatus}
                          label={rmaLabels[claim.supplierRmaStatus] ?? claim.supplierRmaStatus.replace(/_/g, ' ')}
                        />
                      )}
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

      <PaginationBar page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
      </>
      )}
    </div>
  );
}
