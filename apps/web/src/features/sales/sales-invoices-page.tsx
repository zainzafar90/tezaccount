import { useReviewMode } from '../../app/review-mode';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import type { NavActionValue } from '../../app/nav-params';
import { useUrlParam } from '../../app/url-state';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SectionHeader } from '../../components/ui/section-header';
import { VoidDocumentDialog, type VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { ReceivePaymentDrawer } from '../khata/receive-payment-drawer';
import { hasAnySessionPermission, hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { BatchInvoiceDrawer } from './batch-invoice-drawer';
import { InvoicePrintModal, type PrintTemplateKind } from './invoice-print-modal';
import { QuickReturnDrawer } from './quick-return/quick-return-drawer';
import { CreditOffsetDrawer, type CreditOffsetTarget } from './receipt-allocate-drawer';
import { useWarrantyClaims } from './sales-claims.api';
import { SalesClaimsTable } from './sales-claims-table';
import { SalesCreditDrawer } from './sales-credit-drawer';
import { SalesRegisterFilters } from './sales-register-filters';
import { useSalesRegisterFilters } from './use-sales-register-filters';
import { SalesInvoicesHeaderActions } from './sales-invoices-header-actions';
import { SalesInvoicesTable } from './sales-invoices-table';
import { useSalesRegister } from './sales-register.queries';

export interface SalesInvoicesPageProps {
  onNavigate: NavigateFn;
  returnsMode?: boolean;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

export function SalesInvoicesPage({
  onNavigate,
  returnsMode = false,
  initialAction,
  actionSeq,
  onConsumeAction,
}: SalesInvoicesPageProps) {
  const { currencyPrefix } = useLocale();
  const review = useReviewMode();
  const { t } = useTranslation(['sales', 'common']);
  const filters = useSalesRegisterFilters(returnsMode ? 'returns' : 'invoices');
  const { sortBy, sortDir, handleSort, page, pageSize, setPage } = filters;
  const [printState, setPrintState] = useState<{ id: string; template: PrintTemplateKind; manualStyle?: boolean } | null>(null);
  const [creditInvoiceId, setCreditInvoiceId] = useState<string | null>(null);
  const [quickReturnTarget, setQuickReturnTarget] = useState<{ customerId?: string; invoiceId?: string } | null>(null);
  const [offsetTarget, setOffsetTarget] = useState<CreditOffsetTarget | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<{ customerId: string; invoiceId: string } | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<VoidDocumentTarget | null>(null);
  const [returnsView, setReturnsView] = useUrlParam('view', 'returns');
  const [highlightClaim, setHighlightClaim] = useUrlParam('claim', '');
  const session = useSessionQuery().data;
  const canViewReturns = !returnsMode || !session || hasAnySessionPermission(session, ['sales_invoices', 'sales_credits']);
  const canViewClaims = returnsMode && (!session || hasSessionPermission(session, 'customer_claims', 'view'));
  const activeReturnsTab = returnsMode && canViewClaims && (returnsView === 'claims' || !canViewReturns) ? 'claims' : 'returns';

  useEffect(() => {
    if (initialAction === 'credit') {
      setQuickReturnTarget({});
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, onConsumeAction]);

  const regQuery = useSalesRegister({ ...filters.params, slim: true }, canViewReturns);
  const claimsCountQuery = useWarrantyClaims({ limit: 1 }, canViewClaims);
  const offsetQuery = useSalesRegister(
    { customerId: offsetTarget?.customerId, docType: 'SI', statusFilter: 'open', slim: true },
    Boolean(offsetTarget)
  );
  const batchRegQuery = useSalesRegister(undefined, batchOpen);
  const smartQuery = useSmartSettings();

  const defaultTpl = (smartQuery.data?.preferences.defaultInvoiceTemplate ?? 'mini') as PrintTemplateKind;
  const rows = regQuery.data?.invoices ?? [];
  const totalInvoices = regQuery.data?.totalInvoices ?? rows.length;
  const totalClaimsCount = claimsCountQuery.data?.allClaimsCount ?? 0;

  if (!returnsMode && regQuery.isError && !regQuery.data) {
    return <QueryErrorState title={t('invoices.loadFailed')} error={regQuery.error} onRetry={() => void regQuery.refetch()} />;
  }

  if (!returnsMode && regQuery.isPending && !regQuery.data) {
    return <PageSkeleton variant="table" label={t('invoices.loading')} />;
  }

  const totalOpen = regQuery.data?.totalOpen ?? 0;
  const customerOpenForOffset =
    offsetTarget && !offsetQuery.isPending
      ? (offsetQuery.data?.invoices ?? []).filter((r) => r.customerId === offsetTarget.customerId)
      : [];

  function handlePostedClaim(claimNumber: string) {
    setHighlightClaim(claimNumber);
    setReturnsView('claims');
  }

  const tabClass = (active: boolean) => `inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${active ? 'bg-[var(--ui-bg-base)] text-[var(--ui-fg-base)] shadow-[var(--ui-shadow-btn-neutral)]' : 'text-[var(--ui-fg-subtle)] hover:text-[var(--ui-fg-base)]'}`;
  const showRegisterTable = activeReturnsTab !== 'claims' && !(regQuery.isError && !regQuery.data) && !(regQuery.isPending && !regQuery.data);

  const returnsTotalText = canViewReturns && regQuery.data ? totalInvoices.toLocaleString() : '—';
  const claimsTotalText = canViewClaims && claimsCountQuery.data ? totalClaimsCount.toLocaleString() : '—';
  let headerSubtitle = t('invoices.subtitle', { count: totalInvoices, total: totalInvoices.toLocaleString(), unpaid: isolateLtr(formatDisplayCurrency(totalOpen, currencyPrefix)) });

  if (returnsMode && canViewReturns && canViewClaims) {
    headerSubtitle = t('returnsPage.subtitle', { count: totalInvoices, total: returnsTotalText, claims: claimsTotalText });
  } else if (returnsMode && canViewClaims) {
    headerSubtitle = t('returnsPage.subtitleClaimsOnly', { claims: claimsTotalText });
  } else if (returnsMode) {
    headerSubtitle = t('returnsPage.subtitleReturnsOnly', { count: totalInvoices, total: returnsTotalText });
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title={returnsMode ? t('returnsPage.title') : t('invoices.title')}
        subtitle={headerSubtitle}
        actions={!review && <SalesInvoicesHeaderActions returnsMode={returnsMode} onNavigate={onNavigate} onOpenBatch={() => setBatchOpen(true)} onOpenQuickReturn={() => setQuickReturnTarget({})} />}
      />

      {returnsMode && (
        <div role="tablist" aria-label={t('returnsPage.title')} className="inline-flex items-center gap-1 rounded-lg border border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] p-0.5">
          {canViewReturns && (
            <button type="button" role="tab" aria-selected={activeReturnsTab === 'returns'} data-returns-tab="returns" onClick={() => setReturnsView('returns')} className={tabClass(activeReturnsTab === 'returns')}>
              <span>{t('returnsPage.tabs.returns')}</span>
              <span className="font-mono-num rounded bg-[var(--ui-bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--ui-fg-muted)]">{totalInvoices}</span>
            </button>
          )}
          {canViewClaims && (
            <button type="button" role="tab" aria-selected={activeReturnsTab === 'claims'} data-returns-tab="claims" onClick={() => setReturnsView('claims')} className={tabClass(activeReturnsTab === 'claims')}>
              <span>{t('returnsPage.tabs.claims')}</span>
              <span className="font-mono-num rounded bg-[var(--ui-bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--ui-fg-muted)]">{totalClaimsCount}</span>
            </button>
          )}
        </div>
      )}

      {activeReturnsTab === 'claims' && (
        <SalesClaimsTable highlightClaimNumber={highlightClaim || null} onClearHighlight={() => setHighlightClaim('')} onNavigate={onNavigate} />
      )}
      {activeReturnsTab !== 'claims' && regQuery.isError && !regQuery.data && (
        <QueryErrorState title={t('invoices.loadFailed')} error={regQuery.error} onRetry={() => void regQuery.refetch()} />
      )}
      {activeReturnsTab !== 'claims' && regQuery.isPending && !regQuery.data && (
        <PageSkeleton variant="table" label={t('invoices.loading')} />
      )}
      {showRegisterTable && (
        <>
          <SalesRegisterFilters filters={filters} />

          <SalesInvoicesTable
            rows={rows}
            returnsMode={returnsMode}
            sortBy={sortBy}
            sortDir={sortDir}
            onSort={handleSort}
            currencyPrefix={currencyPrefix}
            defaultTpl={defaultTpl}
            onPrint={(id, template, manualStyle) => setPrintState({ id, template, manualStyle })}
            onRecordReceipt={(custId, invId) => setReceiptTarget({ customerId: custId, invoiceId: invId })}
            onDuplicate={(invId) => onNavigate('new-invoice', { invoiceId: invId })}
            onQuickReturn={(custId, invId) => setQuickReturnTarget({ customerId: custId, invoiceId: invId })}
            onIssueCredit={(invId) => setCreditInvoiceId(invId)}
            onOffsetCredit={(inv) =>
              setOffsetTarget({
                creditId: inv.id,
                creditNumber: inv.invoiceNumber,
                customerId: inv.customerId,
                customerName: inv.customerName,
                availableCredit: Math.max(0, inv.total - inv.credited),
                defaultDate: inv.invoiceDate,
              })
            }
            onVoid={setVoidTarget}
          />

          <PaginationBar page={page} pageSize={pageSize} total={totalInvoices} onPageChange={setPage} />
        </>
      )}

      <InvoicePrintModal
        invoiceId={printState?.id ?? null} initialTemplate={printState?.template ?? defaultTpl}
        manualStyle={printState?.manualStyle} onClose={() => setPrintState(null)}
      />
      <QuickReturnDrawer
        key={`${quickReturnTarget?.customerId ?? ''}-${quickReturnTarget?.invoiceId ?? ''}-${quickReturnTarget ? 'open' : 'closed'}`}
        isOpen={Boolean(quickReturnTarget)}
        initialCustomerId={quickReturnTarget?.customerId}
        initialInvoiceId={quickReturnTarget?.invoiceId}
        onClose={() => setQuickReturnTarget(null)}
        onPostedCredit={(creditId) => setPrintState({ id: creditId, template: defaultTpl })}
        onPostedClaim={returnsMode ? handlePostedClaim : undefined}
        onViewClaim={!returnsMode ? (claimNumber) => onNavigate('sales-returns', { view: 'claims', claim: claimNumber }) : undefined}
      />
      <SalesCreditDrawer key={creditInvoiceId ?? 'sc-drawer'} invoiceId={creditInvoiceId} onClose={() => setCreditInvoiceId(null)} onPosted={(creditId) => setPrintState({ id: creditId, template: defaultTpl })} />
      {batchOpen && batchRegQuery.data && <BatchInvoiceDrawer isOpen data={batchRegQuery.data} onClose={() => setBatchOpen(false)} />}
      <ReceivePaymentDrawer
        key={`${receiptTarget?.customerId ?? ''}-${receiptTarget?.invoiceId ?? ''}`}
        partyId={receiptTarget?.customerId}
        invoiceId={receiptTarget?.invoiceId}
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
      />
      <CreditOffsetDrawer key={offsetTarget?.creditId ?? 'co-drawer'} target={offsetTarget} openInvoices={customerOpenForOffset} currencyPrefix={currencyPrefix} onClose={() => setOffsetTarget(null)} />
      <VoidDocumentDialog key={voidTarget?.endpoint ?? 'void-si'} target={voidTarget} onClose={() => setVoidTarget(null)} />
    </div>
  );
}
