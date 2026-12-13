import { useEffect, useState } from 'react';
import { CheckCircle2, FilePlus2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { NavActionValue } from '../../app/nav-items';
import { useUrlParam } from '../../app/url-state';
import { usePageParam } from '../../app/use-page-param';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import type { BusinessUnitSummary } from '../khata/khata.types';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { AccountingToolbar, type AccountingView } from './accounting-toolbar';
import { useAccountingStatements, useJournalRegister } from './accounting.queries';
import type { AccountingBasis } from './accounting.types';
import { ClearingLogPanel } from './clearing-log-panel';
import { CoaManagerPanel } from './coa-manager-panel';
import { DivisionSettlementStrip } from './division-settlement-strip';
import { JournalRegisterPanel } from './journal-register-panel';
import { ManualJournalDrawer } from './manual-journal-drawer';
import { NominalActivityTable } from './nominal-activity-table';
import { ProfitLossPanel } from './profit-loss-panel';
import { TrialBalanceTable } from './trial-balance-table';
import { apiErrorMessage } from '../../app/api-error-message';

const LIST_PAGE_SIZE = 50;

export interface AccountingPageProps {
  businessUnits: BusinessUnitSummary[];
  initialView?: AccountingView;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

export function AccountingPage({ businessUnits, initialView, initialAction, actionSeq, onConsumeAction }: AccountingPageProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const [rawBasis, setBasisParam] = useUrlParam('basis', 'accrual');
  const basis: AccountingBasis = rawBasis === 'cash' ? 'cash' : 'accrual';
  const [unitFilter, setUnitFilter] = useUrlParam('unit', '');
  const [rawView, setView] = useUrlParam('view', initialView ?? 'ledger');
  const view: AccountingView = rawView === 'coa' ? 'coa' : 'ledger';
  const [fromDate, setFromDateRaw] = useUrlParam('from', '');
  const [toDate, setToDateRaw] = useUrlParam('to', '');
  const journalList = useUrlPagedList('j', LIST_PAGE_SIZE);
  const [nominalPage, setNominalPage] = usePageParam('npage');
  const [isJvOpen, setIsJvOpen] = useState(false);
  const canAddJournal = hasSessionPermission(useSessionQuery().data, 'manual_journals', 'add');
  const statementsQuery = useAccountingStatements(basis, unitFilter, fromDate, toDate, {
    limit: LIST_PAGE_SIZE,
    offset: nominalPage * LIST_PAGE_SIZE,
  });
  const registerQuery = useJournalRegister({ ...journalList.params, dateFrom: fromDate || undefined, dateTo: toDate || undefined });
  const resetPages = (apply: (next: string) => void) => (next: string) => {
    apply(next);
    setNominalPage(0);
    journalList.setPage(0);
  };
  const setBasis = resetPages(setBasisParam);
  const setUnit = resetPages(setUnitFilter);
  const setFromDate = resetPages(setFromDateRaw);
  const setToDate = resetPages(setToDateRaw);

  useEffect(() => {
    if (initialView) {
      setView(initialView);
    }
  }, [initialView, actionSeq, setView]);

  useEffect(() => {
    if (initialAction === 'new') {
      setIsJvOpen(true);
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, onConsumeAction]);

  const retry = () => void statementsQuery.refetch();

  if (statementsQuery.isError && !statementsQuery.data) {
    return <QueryErrorState title={t('page.loadFailed', { message: apiErrorMessage(statementsQuery.error) })} onRetry={retry} />;
  }

  if (statementsQuery.isPending || !statementsQuery.data) {
    return <PageSkeleton variant="table" label={t('page.loading')} />;
  }

  const data = statementsQuery.data;
  const canPostJournal = Boolean(registerQuery.data) && canAddJournal;

  return (
    <div className="space-y-3">
      {statementsQuery.isError && (
        <QueryErrorState title={t('page.refreshFailed', { message: apiErrorMessage(statementsQuery.error) })} onRetry={retry} />
      )}

      <Container>
        <ContainerHeader
          level="h1"
          title={t('page.title')}
          subtitle={t('page.subtitle', {
            accounts: t('page.accounts', { count: data.coaCount }),
            lines: t('page.lines', { count: data.nominalActivityCount }),
          })}
          badge={
            data.trialBalance.isBalanced ? (
              <Badge color="emerald">
                <CheckCircle2 className="size-3.5" /> {t('page.booksBalanced')}
              </Badge>
            ) : null
          }
          actions={
            canPostJournal && (
              <Button size="sm" variant="primary" onClick={() => setIsJvOpen(true)}>
                <FilePlus2 className="size-4" />
                <span>{t('page.manualJournal')}</span>
              </Button>
            )
          }
        />
        <AccountingToolbar
          view={view}
          basis={basis}
          fromDate={fromDate}
          toDate={toDate}
          unitFilter={unitFilter}
          businessUnits={businessUnits}
          onView={setView}
          onBasis={setBasis}
          onFromDate={setFromDate}
          onToDate={setToDate}
          onUnit={setUnit}
        />
        {view === 'coa' && <CoaManagerPanel />}
      </Container>

      {view === 'ledger' && (
        <>
          <DivisionSettlementStrip businessUnits={businessUnits} />

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <TrialBalanceTable basis={basis} trialBalance={data.trialBalance} />
            <div className="space-y-3 lg:col-span-5">
              <ProfitLossPanel basis={basis} profitAndLoss={data.profitAndLoss} />
              <ClearingLogPanel clearings={data.clearings} />
            </div>
          </div>

          {registerQuery.data && <JournalRegisterPanel register={registerQuery.data} list={journalList} />}

          <NominalActivityTable rows={data.nominalRows} total={data.nominalActivityCount} page={nominalPage} pageSize={LIST_PAGE_SIZE} onPageChange={setNominalPage} />
        </>
      )}

      {registerQuery.data && canAddJournal && (
        <ManualJournalDrawer isOpen={isJvOpen} register={registerQuery.data} onClose={() => setIsJvOpen(false)} />
      )}
    </div>
  );
}
