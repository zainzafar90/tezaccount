import type { ReactNode } from 'react';
import type { ParseKeys } from 'i18next';
import { PAYMENT_MODES } from '@tezaccount/shared';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AsyncEntityCombobox } from '../../components/ui/async-entity-combobox';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SegmentedButtons } from '../masters/directory-filters';
import type { SearchPartyHit } from '../masters/masters-search.api';
import type { PurchasesTab } from './use-purchases-filters';
import type { PurchasesOverviewDto } from './purchases.types';
import type { PurchaseStatusFilter, PurchasesFilters } from './use-purchases-filters';

export interface PurchasesFilterBarProps {
  tab: PurchasesTab;
  filters: PurchasesFilters;
  totals: Record<PurchasesTab, number>;
  suppliers: PurchasesOverviewDto['suppliers'];
  bankAccounts: PurchasesOverviewDto['bankAccounts'];
  trailing?: ReactNode;
}

const TABS: ReadonlyArray<readonly [PurchasesTab, ParseKeys<'purchases'>]> = [
  ['orders', 'page.tabs.orders'],
  ['bills', 'page.tabs.bills'],
  ['payments', 'page.tabs.payments'],
];

export function PurchasesFilterBar({ tab, filters, totals, suppliers, bankAccounts, trailing }: PurchasesFilterBarProps) {
  const { t } = useTranslation(['purchases', 'common', 'sales']);
  const selected = suppliers.find(item => item.id === filters.supplierId);
  const byTab = {
    bills: [
      { value: 'VI', label: t('page.invoiceType') }, { value: 'VC', label: t('page.creditType') },
    ],
    orders: [
      { value: 'pending_approval', label: t('common:status.pending_approval') },
      { value: 'rejected', label: t('common:status.rejected') },
      { value: 'approved', label: t('common:status.approved') },
      { value: 'partially_fulfilled', label: t('common:status.partially_fulfilled') },
      { value: 'fulfilled', label: t('common:status.fulfilled') },
      { value: 'voided', label: t('common:status.voided') },
    ],
    payments: [
      { value: 'posted', label: t('common:status.posted') }, { value: 'voided', label: t('common:status.voided') },
    ],
  };
  const filterLabel = tab === 'bills' ? t('page.billType') : t('common:fields.status');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedButtons
          label={t('page.tabs.label')}
          value={tab}
          options={TABS.map(([id, key]) => ({ id, label: t(key, { total: totals[id] }) }))}
          onChange={filters.selectTab}
        />
        {trailing}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-56 sm:max-w-xs sm:flex-1">
          <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-ui-fg-muted" />
          <Input
            value={filters.list.search}
            maxLength={120}
            onChange={(e) => filters.list.setSearch(e.target.value)}
            placeholder={t('page.searchPlaceholder')}
            hasLeadingIcon
          />
        </div>

        {filters.canFilterSupplier && (
          <div className="w-full sm:w-52">
            <AsyncEntityCombobox<SearchPartyHit>
              entityType="suppliers" value={filters.supplierId ?? ''} ariaLabel={t('common:fields.supplier')}
              placeholder={t('newBill.searchSupplier')} onSelect={filters.setSupplier}
              fallbackOption={selected && { value: selected.id, label: selected.businessName }}
              mapOption={item => ({ value: item.id, label: item.businessName, description: item.accountNumber })}
            />
          </div>
        )}
        <Select
          className="w-[calc(50%-0.25rem)] sm:w-40" ariaLabel={filterLabel} value={filters.filter ?? 'all'}
          onChange={filters.setFilter} options={[{ value: 'all', label: filterLabel }, ...byTab[tab]]}
        />

        {tab === 'bills' && (
          <Select
            className="w-[calc(50%-0.25rem)] sm:w-36"
            ariaLabel={t('common:fields.status')}
            value={filters.statusFilter}
            options={[
              { value: 'all', label: t('common:choices.all') },
              { value: 'open', label: t('page.statusFilter.open') },
              { value: 'paid', label: t('page.statusFilter.paid') },
            ]}
            onChange={(val) => filters.setStatus(val as PurchaseStatusFilter)}
          />
        )}

        {tab === 'payments' && (
          <Select
            className="w-[calc(50%-0.25rem)] sm:w-40"
            ariaLabel={t('payment.method')}
            value={filters.paymentMode}
            options={[
              { value: 'all', label: t('common:choices.all') },
              ...PAYMENT_MODES.map(value => ({ value, label: t(`sales:paymentModes.${value}`) })),
            ]}
            onChange={filters.setMode}
          />
        )}

        <Input type="date" aria-label={t('common:fields.from')} value={filters.dateFrom} onChange={(e) => filters.setFrom(e.target.value)} className="w-[calc(50%-0.25rem)] sm:w-36" />
        <Input type="date" aria-label={t('common:fields.to')} value={filters.dateTo} onChange={(e) => filters.setTo(e.target.value)} className="w-[calc(50%-0.25rem)] sm:w-36" />
        {tab === 'payments' && bankAccounts.length > 0 && (
          <Select
            className="w-full sm:w-44"
            ariaLabel={t('payments.filterAccount')} value={filters.bankAccountId ?? ''} onChange={filters.setBank}
            options={[
              { value: '', label: t('payments.columns.cashBank') },
              ...bankAccounts.map(account => ({ value: account.id, label: account.name })),
            ]}
          />
        )}
        {filters.ranges.controls}
      </div>
    </div>
  );
}
