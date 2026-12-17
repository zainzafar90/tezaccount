import { PAYMENT_MODES } from '@tezaccount/shared';
import type { ReactNode } from 'react';
import type { ParseKeys } from 'i18next';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AsyncMultiSelect } from '../../components/ui/async-multi-select';
import { Input } from '../../components/ui/input';
import { MultiSelect } from '../../components/ui/multi-select';
import { SegmentedButtons } from '../masters/directory-filters';
import type { PurchasesOverviewDto } from './purchases.types';
import {
  usePurchasesFilters,
  type PurchaseStatusFilter,
  type PurchasesFilters,
  type PurchasesTab,
} from './use-purchases-filters';

export { usePurchasesFilters, type PurchaseStatusFilter, type PurchasesFilters, type PurchasesTab };

const HALF = 'w-[calc(50%-0.25rem)]';

export interface PurchasesFilterBarProps {
  tab: PurchasesTab;
  filters: PurchasesFilters;
  totals: Record<PurchasesTab, number>;
  suppliers: PurchasesOverviewDto['suppliers'];
  bankAccounts: PurchasesOverviewDto['bankAccounts'];
  trailing?: ReactNode;
}

const TABS: ReadonlyArray<readonly [PurchasesTab, ParseKeys<'purchases'>]> = [
  ['orders', 'page.tabs.orders'], ['bills', 'page.tabs.bills'], ['payments', 'page.tabs.payments'],
];

export function PurchasesFilterBar({ tab, filters, totals, suppliers, bankAccounts, trailing }: PurchasesFilterBarProps) {
  const { t } = useTranslation(['purchases', 'common', 'sales']);
  const supById = new Map(suppliers.map((item) => [item.id, item]));
  const selectedSuppliers = filters.selectedSuppliers.map((opt) => {
    if (opt.label !== opt.value) {
      return opt;
    }

    const fallback = supById.get(opt.value);

    return fallback ? { value: opt.value, label: fallback.businessName, description: fallback.accountNumber } : opt;
  });
  const byTab = {
    bills: [{ value: 'VI', label: t('page.invoiceType') }, { value: 'VC', label: t('page.creditType') }],
    orders: [
      { value: 'pending_approval', label: t('common:status.pending_approval') }, { value: 'rejected', label: t('common:status.rejected') },
      { value: 'approved', label: t('common:status.approved') }, { value: 'partially_fulfilled', label: t('common:status.partially_fulfilled') },
      { value: 'fulfilled', label: t('common:status.fulfilled') }, { value: 'voided', label: t('common:status.voided') },
    ],
    payments: [{ value: 'posted', label: t('common:status.posted') }, { value: 'voided', label: t('common:status.voided') }],
  };
  const filterLabel = tab === 'bills' ? t('page.billType') : t('common:fields.status');
  const countLabel = (count: number) => t('common:choices.selectedCount', { count });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedButtons
          label={t('page.tabs.label')} value={tab} onChange={filters.selectTab}
          options={TABS.map(([id, key]) => ({ id, label: t(key, { total: totals[id] }) }))}
        />
        {trailing}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-56 sm:max-w-xs sm:flex-1">
          <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-ui-fg-muted" />
          <Input value={filters.list.search} maxLength={120} onChange={(e) => filters.list.setSearch(e.target.value)} placeholder={t('page.searchPlaceholder')} hasLeadingIcon />
        </div>

        {filters.canFilterSupplier && (
          <div className="w-full sm:w-56">
            <AsyncMultiSelect
              ariaLabel={t('page.allSuppliers')}
              entityType="suppliers"
              value={selectedSuppliers}
              allLabel={t('page.allSuppliers')}
              searchPlaceholder={t('newBill.searchSupplier')}
              countLabel={(count) => t('page.suppliersCount', { count })}
              clearLabel={t('page.allSuppliers')}
              mapOption={(item) => ({ value: item.id, label: item.businessName, description: item.accountNumber })}
              onChange={filters.onSuppliersChange}
            />
          </div>
        )}
        <MultiSelect
          className={`${HALF} sm:w-44`} ariaLabel={filterLabel} allLabel={filterLabel}
          clearLabel={t('common:choices.all')} countLabel={countLabel}
          value={filters.filters} onChange={filters.setFilters} options={byTab[tab]}
        />

        {tab === 'bills' && (
          <MultiSelect
            className={`${HALF} sm:w-40`} ariaLabel={t('common:fields.status')} allLabel={t('common:choices.all')}
            clearLabel={t('common:choices.all')} countLabel={countLabel}
            value={filters.statusFilters} onChange={filters.setStatuses}
            options={[{ value: 'open', label: t('page.statusFilter.open') }, { value: 'paid', label: t('page.statusFilter.paid') }]}
          />
        )}

        {tab === 'payments' && (
          <MultiSelect
            className={`${HALF} sm:w-44`} ariaLabel={t('payment.method')} allLabel={t('common:choices.all')}
            clearLabel={t('common:choices.all')} countLabel={countLabel}
            value={filters.paymentModes} onChange={filters.setModes}
            options={PAYMENT_MODES.map(value => ({ value, label: t(`sales:paymentModes.${value}`) }))}
          />
        )}

        <Input type="date" aria-label={t('common:fields.from')} value={filters.dateFrom} onChange={(e) => filters.setFrom(e.target.value)} className={`${HALF} sm:w-36`} />
        <Input type="date" aria-label={t('common:fields.to')} value={filters.dateTo} onChange={(e) => filters.setTo(e.target.value)} className={`${HALF} sm:w-36`} />
        {tab === 'payments' && bankAccounts.length > 0 && (
          <MultiSelect
            className="w-full sm:w-48" ariaLabel={t('payments.filterAccount')} allLabel={t('payments.columns.cashBank')}
            clearLabel={t('payments.columns.cashBank')} countLabel={countLabel}
            value={filters.bankAccountIds} onChange={filters.setBanks}
            options={bankAccounts.map(account => ({ value: account.id, label: account.name }))}
          />
        )}
        {filters.ranges.controls}
      </div>
    </div>
  );
}
