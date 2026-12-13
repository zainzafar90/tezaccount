import { ArrowDownLeft, ArrowLeftRight, FileCheck2, Plus, Receipt, Scale } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ActionMenu } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { ContainerHeader, ContainerSection } from '../../components/ui/container';
import type { BankingDrawerMode } from './banking-action-drawer';
import { BankingPillTabs } from './banking-pill-tabs';
import { BANKING_TABS, type BankingViewMode } from './banking-view-config';
import { useSmartSettings } from '../settings/smart-settings.queries';
import type { BankingOverviewDto } from './banking.types';

export interface BankingPageHeaderProps {
  view: BankingViewMode;
  data: BankingOverviewDto;
  onOpenDrawer: (mode: BankingDrawerMode) => void;
  onNewBank: () => void;
  onPrimary: () => void;
  onChangeView: (view: BankingViewMode) => void;
}

export function BankingPageHeader({ view, data, onOpenDrawer, onNewBank, onPrimary, onChangeView }: BankingPageHeaderProps) {
  const { t } = useTranslation('banking');
  const showPdc = useSmartSettings().data?.modules.pdc ?? true;
  const tabs = BANKING_TABS.filter((tab) => tab !== 'cheques' || showPdc).map((tab) => ({ id: tab, label: t(`tabs.${tab}`) }));
  const activeTab = view === 'books' ? 'cheques' : view;
  const chequeTabs = [
    { id: 'cheques' as const, label: t('page.pdcTab', { count: data.summary.pendingPdcCount }) },
    { id: 'books' as const, label: t('page.booksTab') },
  ];

  return (
    <>
      <ContainerHeader
        level="h1"
        title={t(`views.${view}`)}
        subtitle={t('page.subtitle', {
          accounts: t('page.accountCount', { count: data.bankAccounts.length }),
          pending: t('page.pendingCount', { count: data.summary.pendingPdcCount }),
        })}
        actions={
          <>
            <ActionMenu
              label={t('page.recordEntry')}
              items={[
                { label: t('menu.expense'), icon: <Receipt />, onClick: () => onOpenDrawer('expense') },
                { label: t('menu.receipt'), icon: <ArrowDownLeft />, onClick: () => onOpenDrawer('receipt') },
                { label: t('menu.transfer'), icon: <ArrowLeftRight />, onClick: () => onOpenDrawer('transfer') },
                { label: t('menu.contra'), icon: <Scale />, onClick: () => onOpenDrawer('contra') },
                { label: t('menu.pdc'), icon: <FileCheck2 />, onClick: () => onOpenDrawer('pdc') },
                { label: t('menu.addAccount'), icon: <Plus />, disabled: !data.bankSectionId, onClick: onNewBank },
              ]}
            />
            <Button size="sm" variant="primary" onClick={onPrimary} disabled={view === 'accounts' && !data.bankSectionId}>
              <Plus className="size-3.5" /> {t(`primary.${view}`)}
            </Button>
          </>
        }
      />

      <ContainerSection className="space-y-2 py-3">
        <BankingPillTabs tabs={tabs} active={activeTab} onChange={onChangeView} />
        {(view === 'cheques' || view === 'books') && (
          <BankingPillTabs tabs={chequeTabs} active={view} mode="filter" onChange={onChangeView} />
        )}
      </ContainerSection>
    </>
  );
}
