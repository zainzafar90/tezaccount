import { useReviewMode } from '../../app/review-mode';
import { useEffect, useState } from 'react';
import { ArrowDownLeft, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import type { NavActionValue } from '../../app/nav-items';
import { useUrlParam } from '../../app/url-state';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import type { SearchPartyHit } from '../masters/masters-search.api';
import { mergeLocalPartyRows, useLocalPartySearch } from '../masters/use-local-party-search';
import { CustomerStatementModal } from '../sales/customer-statement-modal';
import { InvoiceSlicesPanel } from './invoice-slices-panel';
import { useKhataCustomerDetail, useKhataMutations, useKhataOverview } from './khata.queries';
import type { CustomerKhataView, KhataOverviewResponse } from './khata.types';
import { KhataDrawers } from './khata-drawers';
import { PartyHeader, type KhataDrawerKind } from './party-header';
import { KhataSummaryStrip, PartyList } from './party-list';
import { PartyTimeline } from './party-timeline';
import { ReceiptsClaimsFeed } from './receipts-claims-feed';

export interface KhataPageProps {
  data: KhataOverviewResponse;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

const PAGE_SIZE = 50;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toLocalKhataRow(hit: SearchPartyHit): CustomerKhataView {
  return {
    id: hit.id, accountNumber: hit.accountNumber, businessName: hit.businessName, phone: hit.phone,
    liveKhataToken: '', openReceivable: 0, totalBilled: 0, totalCollected: 0, unallocatedCredit: 0,
    openByUnit: [], invoices: [], receipts: [], claims: [],
  };
}

export function KhataPage({ data, initialAction, actionSeq, onConsumeAction }: KhataPageProps) {
  const review = useReviewMode();
  const { t } = useTranslation('ledger');
  const [searchQuery, setSearchQuery] = useUrlParam('q', '');
  const [selectedId, setSelectedId] = useUrlParam('party', '');
  const [showZeroParam, setShowZeroParam] = useUrlParam('zero', '');
  const showZero = showZeroParam === '1';
  const [page, setPage] = useState(0);
  const debouncedSearch = useDebouncedValue(searchQuery, 180);
  const validSelectedId = UUID_RE.test(selectedId) ? selectedId : undefined;
  const pageQuery = useKhataOverview(true, {
    limit: PAGE_SIZE, offset: page * PAGE_SIZE, q: debouncedSearch, slim: true, showZero,
  });
  const searchLoading = Boolean(searchQuery.trim() && (searchQuery.trim() !== debouncedSearch.trim() || pageQuery.isPending || pageQuery.isPlaceholderData));
  const localSearch = useLocalPartySearch('customers', {
    query: searchQuery, serverPending: searchLoading, eligible: page === 0, pageSize: PAGE_SIZE,
  });
  const viewData = pageQuery.data ?? data;
  const listCustomers = localSearch.active
    ? mergeLocalPartyRows(localSearch.items, viewData.customers, toLocalKhataRow, (row, hit) => ({
      ...row, accountNumber: hit.accountNumber, businessName: hit.businessName, phone: hit.phone,
    }))
    : viewData.customers;
  const listTotal = viewData.totalCustomers ?? viewData.customers.length;
  const implicitId = localSearch.active || searchLoading ? undefined : viewData.customers[0]?.id;
  const activeCustomerId = validSelectedId ?? implicitId;
  const summaryCustomer = activeCustomerId
    ? viewData.customers.find((cust) => cust.id === activeCustomerId)
    : undefined;
  const detailQuery = useKhataCustomerDetail(activeCustomerId);
  const isMobileDetailOpen = Boolean(validSelectedId && detailQuery.isSuccess);
  const [drawer, setDrawer] = useState<KhataDrawerKind>('none');
  const [statementCustomerId, setStatementCustomerId] = useState<string | null>(null);

  useEffect(() => {
    setPage(0);
  }, [debouncedSearch, showZero]);

  useEffect(() => {
    if (initialAction === 'new') {
      setDrawer('claim');
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, onConsumeAction]);

  const { saleMutation, claimMutation } = useKhataMutations({
    onSuccessMessage: (msg) => {
      toast.success(msg);
      setDrawer('none');
    },
    onErrorMessage: (msg) => toast.error(msg),
  });

  const activeCustomer = detailQuery.data?.customer ?? summaryCustomer;

  function handleSelectCustomer(customerId: string) {
    setSelectedId(customerId);
    setDrawer('none');
  }

  function handleOpenDrawer(kind: KhataDrawerKind) {
    if (activeCustomer && !validSelectedId) {
      setSelectedId(activeCustomer.id);
    }

    setDrawer(kind);
  }

  function handleOpenStatement(customerId: string) {
    if (!validSelectedId) {
      setSelectedId(customerId);
    }

    setStatementCustomerId(customerId);
  }

  return (
    <div className="space-y-4">
      <Container className={cn(isMobileDetailOpen && 'max-lg:hidden')}>
        <ContainerHeader level="h1" title={t('title')} />
        <KhataSummaryStrip summary={viewData.summary} pending={localSearch.active} />
      </Container>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className={cn('lg:col-span-4', isMobileDetailOpen && 'max-lg:hidden')}>
          <PartyList
            customers={listCustomers}
            selectedId={activeCustomerId ?? ''}
            searchQuery={searchQuery}
            showZero={showZero}
            page={page}
            pageSize={PAGE_SIZE}
            total={listTotal}
            hidePagination={localSearch.active}
            onSearchChange={setSearchQuery}
            onToggleZero={() => setShowZeroParam(showZero ? '' : '1')}
            onSelectCustomer={handleSelectCustomer}
            onPageChange={setPage}
          />
        </div>

        {activeCustomer && (
          <div className={cn('space-y-4 pb-16 lg:col-span-8 lg:pb-0', !isMobileDetailOpen && 'max-lg:hidden')}>
            <PartyHeader
              customer={activeCustomer}
              orgName={viewData.org.name}
              onBackMobile={() => setSelectedId('')}
              onOpenDrawer={handleOpenDrawer}
              onOpenStatement={() => handleOpenStatement(activeCustomer.id)}
            />
            <PartyTimeline customerId={activeCustomer.id} />
            <InvoiceSlicesPanel customerId={activeCustomer.id} invoices={activeCustomer.invoices} businessUnits={viewData.businessUnits} />
            <ReceiptsClaimsFeed receipts={activeCustomer.receipts} claims={activeCustomer.claims} />

            {!review && <div className="fixed inset-x-0 bottom-14 z-20 border-t border-ui-border-base bg-ui-bg-base/95 px-4 py-2.5 backdrop-blur lg:hidden">
              <div className="grid grid-cols-2 gap-2.5">
                <Button variant="primary" onClick={() => handleOpenDrawer('tranche')} className="w-full">
                  <ArrowDownLeft className="size-4" />
                  <span className="truncate">{t('gotPayment')}</span>
                </Button>
                <Button variant="dark" onClick={() => handleOpenDrawer('sale')} className="w-full">
                  <Plus className="size-4" />
                  <span className="truncate">{t('newBill')}</span>
                </Button>
              </div>
            </div>}
          </div>
        )}
      </div>

      {!review && activeCustomer && (
        <KhataDrawers
          drawer={drawer}
          customer={activeCustomer}
          isDetailLoading={Boolean(activeCustomerId && detailQuery.isPending && !detailQuery.data)}
          today={viewData.today}
          businessUnits={viewData.businessUnits}
          mutations={{ saleMutation, claimMutation }}
          onClose={() => setDrawer('none')}
        />
      )}
      <CustomerStatementModal customerId={statementCustomerId} onClose={() => setStatementCustomerId(null)} />
    </div>
  );
}
