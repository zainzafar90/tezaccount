import { useReviewMode } from '../../app/review-mode';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PartyFilters, useDirectoryFilters, useDirectoryPagePending } from '../masters/directory-filters';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { PartyMasterDrawer, type PartyEditorTarget } from '../masters/party-master-drawer';
import { useMasterCardPrint } from '../masters/use-master-card-print';
import { CustomerStatementModal } from './customer-statement-modal';
import { SalesCustomersTable } from './sales-customers-table';
import { useSalesCustomers } from './sales-register.queries';

export interface SalesCustomersPageProps {
  onNavigate: NavigateFn;
  initialCustomerId?: string;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

export function SalesCustomersPage({
  onNavigate,
  initialCustomerId,
  initialAction,
  actionSeq,
  onConsumeAction,
}: SalesCustomersPageProps) {
  const { currencyPrefix } = useLocale();
  const review = useReviewMode();
  const { t } = useTranslation(['sales', 'common']);
  const filters = useDirectoryFilters('party');
  const cards = useMasterCardPrint();
  const { list, sort } = filters;
  const [statementId, setStatementId] = useState<string | null>(initialCustomerId ?? null);
  const [editor, setEditor] = useState<PartyEditorTarget | null>(null);
  const custQuery = useSalesCustomers(filters.params);
  const pending = useDirectoryPagePending(list, custQuery.data?.totalCustomers, custQuery.isPlaceholderData);

  useEffect(() => {
    if (initialCustomerId) {
      setStatementId(initialCustomerId);
    }
  }, [initialCustomerId, actionSeq]);

  useEffect(() => {
    if (initialAction === 'new') {
      setEditor({ mode: 'create' });
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, onConsumeAction]);

  if (custQuery.isError && !custQuery.data) {
    return (
      <QueryErrorState
        title={t('customers.loadFailed')}
        error={custQuery.error}
        onRetry={() => void custQuery.refetch()}
      />
    );
  }

  if (custQuery.isPending && !custQuery.data) {
    return <PageSkeleton variant="table" label={t('customers.loading')} />;
  }

  const customers = custQuery.data?.customers ?? [];
  const totalCustomers = custQuery.data?.totalCustomers ?? customers.length;
  const totalOpen = custQuery.data?.totalOpenBalance ?? 0;

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('customers.title')}
          subtitle={t('customers.subtitle', { count: totalCustomers, total: totalCustomers.toLocaleString(), balance: isolateLtr(formatDisplayCurrency(totalOpen, currencyPrefix)) })}
          actions={!review && (
            <Button size="sm" variant="primary" onClick={() => setEditor({ mode: 'create' })}>
              <Plus className="size-3.5" /> {t('customers.newCustomer')}
            </Button>
          )}
        />
        <ContainerSection>
          <PartyFilters filters={filters} placeholder={t('customers.searchPlaceholder')} />
        </ContainerSection>
        <SalesCustomersTable
          customers={customers}
          sort={sort}
          pending={pending}
          review={review}
          cardAction={(id, code) => cards.action('customers', id, code)}
          onEdit={(id) => setEditor({ mode: 'edit', id })}
          onStatement={setStatementId}
          onReceipt={(id) => onNavigate('record-receipt', { customerId: id })}
        />
        <PaginationBar flush page={list.page} pageSize={list.pageSize} total={totalCustomers} onPageChange={list.setPage} />
      </Container>

      <CustomerStatementModal customerId={statementId} onClose={() => setStatementId(null)} />
      {cards.preview}
      {!review && editor && <PartyMasterDrawer entity="customers" target={editor} onClose={() => setEditor(null)} />}
    </div>
  );
}
