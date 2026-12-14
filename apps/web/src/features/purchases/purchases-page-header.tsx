import { Banknote, ClipboardList, FilePlus2, RotateCcw } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { ActionMenu } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { ContainerHeader } from '../../components/ui/container';
import type { PurchasesTab } from './use-purchases-filters';
import type { PurchasesOverviewDto } from './purchases.types';

export interface PurchasesPageHeaderProps {
  tab: PurchasesTab;
  currencyPrefix: string;
  hideCost: boolean;
  summary: PurchasesOverviewDto['summary'];
  canAddPo: boolean;
  canAddBill: boolean;
  canAddCredit: boolean;
  canAddPayment: boolean;
  onNewPo: () => void;
  onNewBill: () => void;
  onNewCredit: () => void;
  onPaySupplier: () => void;
}

const TAB_TITLES: Record<PurchasesTab, ParseKeys<'purchases'>> = {
  orders: 'page.titles.orders',
  bills: 'page.titles.bills',
  payments: 'page.titles.payments',
};

const PRIMARY_LABELS: Record<PurchasesTab, ParseKeys<'purchases'>> = {
  orders: 'actions.newPurchaseOrder',
  bills: 'actions.newSupplierBill',
  payments: 'actions.paySupplier',
};

function HeaderSummary({ tab, currencyPrefix, hideCost, summary }: Pick<PurchasesPageHeaderProps, 'tab' | 'currencyPrefix' | 'hideCost' | 'summary'>) {
  const { t } = useTranslation('purchases');
  const amount = tab === 'payments' ? summary.totalPaid : summary.totalPayables;

  if (tab === 'orders') {
    return <>{t('page.openOrders', { count: summary.openOrders })}</>;
  }

  return (
    <>
      {tab === 'payments' ? t('payments.columns.totalSettled') : t('page.payable')}{' '}
      <span className="font-mono-num font-medium text-rose-600 dark:text-rose-400">
        {hideCost ? t('page.hidden') : formatDisplayCurrency(amount, currencyPrefix)}
      </span>
      {tab === 'bills' && <> · {t('page.unpaidBills', { count: summary.openBills })}</>}
    </>
  );
}

export function PurchasesPageHeader({
  tab,
  currencyPrefix,
  hideCost,
  summary,
  canAddPo,
  canAddBill,
  canAddCredit,
  canAddPayment,
  onNewPo,
  onNewBill,
  onNewCredit,
  onPaySupplier,
}: PurchasesPageHeaderProps) {
  const { t } = useTranslation('purchases');
  const canPrimary = (tab === 'orders' && canAddPo) || (tab === 'payments' && canAddPayment) || (tab === 'bills' && canAddBill);
  const canAny = canAddPo || canAddBill || canAddCredit || canAddPayment;

  function handlePrimaryAction() {
    if (tab === 'orders') {
      onNewPo();
    } else if (tab === 'payments') {
      onPaySupplier();
    } else {
      onNewBill();
    }
  }

  return (
    <ContainerHeader
      level="h1"
      title={t(TAB_TITLES[tab])}
      subtitle={<HeaderSummary tab={tab} currencyPrefix={currencyPrefix} hideCost={hideCost} summary={summary} />}
      actions={canAny && (
        <>
          <ActionMenu
            label={t('page.more')}
            items={[
              ...(canAddPo ? [{ label: t('actions.newPurchaseOrder'), icon: <ClipboardList />, onClick: onNewPo }] : []),
              ...(canAddBill ? [{ label: t('actions.newSupplierBill'), icon: <FilePlus2 />, onClick: onNewBill }] : []),
              ...(canAddCredit ? [{ label: t('actions.purchaseReturn'), icon: <RotateCcw />, onClick: onNewCredit }] : []),
              ...(canAddPayment ? [{ label: t('actions.paySupplier'), icon: <Banknote />, onClick: onPaySupplier }] : []),
            ]}
          />
          {canPrimary && (
            <Button size="sm" variant="primary" onClick={handlePrimaryAction}>
              <FilePlus2 className="size-3.5" /> {t(PRIMARY_LABELS[tab])}
            </Button>
          )}
        </>
      )}
    />
  );
}
