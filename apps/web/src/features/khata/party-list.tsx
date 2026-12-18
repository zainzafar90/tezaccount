import { ChevronRight, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { useHoverIntent } from '../../app/use-hover-intent';
import { cn } from '../../components/ui/cn';
import { Container, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { Switch } from '../../components/ui/switch';
import { usePrefetchKhataCustomer } from './khata.queries';
import type { CustomerKhataView, KhataOverviewResponse } from './khata.types';

export function KhataSummaryStrip({ summary, pending = false }: { summary: KhataOverviewResponse['summary']; pending?: boolean }) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();

  return (
    <dl className="grid grid-cols-2 divide-x divide-ui-border-base">
      <div className="min-w-0 px-4 py-4 sm:px-6">
        <dt className="text-sm text-ui-fg-subtle">{t('youWillGet')}</dt>
        <dd className="font-mono-num mt-1 text-base/6 font-medium sm:text-lg/7 text-emerald-700 dark:text-emerald-400">
          {pending ? '—' : formatDisplayCurrency(summary.youWillGet, currencyPrefix)}
        </dd>
      </div>
      <div className="min-w-0 px-4 py-4 sm:px-6">
        <dt className="text-sm text-ui-fg-subtle">{t('cashCollected')}</dt>
        <dd className="font-mono-num mt-1 text-base/6 font-medium sm:text-lg/7 text-ui-fg-base">
          {pending ? '—' : formatDisplayCurrency(summary.cashCollected, currencyPrefix)}
        </dd>
      </div>
    </dl>
  );
}

export type PartyListCustomer = CustomerKhataView & { balancePending?: boolean };

export interface PartyListProps {
  customers: PartyListCustomer[];
  selectedId: string;
  searchQuery: string;
  showZero: boolean;
  page: number;
  pageSize: number;
  total: number;
  hidePagination?: boolean;
  onSearchChange: (value: string) => void;
  onToggleZero: () => void;
  onSelectCustomer: (customerId: string) => void;
  onPageChange: (page: number) => void;
}

function PartyRow({ customer, isSelected, onSelect }: { customer: PartyListCustomer; isSelected: boolean; onSelect: () => void }) {
  const { currencyPrefix } = useLocale();
  const prefetchHover = useHoverIntent(usePrefetchKhataCustomer());
  const unitSummary = customer.openByUnit.map((u) => `${u.unitName} ${u.remaining.toLocaleString()}`).join(' · ');
  const meta = unitSummary || `${customer.accountNumber} · ${customer.phone}`;

  return (
    <li>
      <button
        type="button"
        aria-current={isSelected || undefined}
        {...prefetchHover(customer.id)}
        onClick={onSelect}
        className={cn(
          'flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-start outline-none transition-colors focus-visible:bg-ui-bg-base-hover sm:px-6',
          isSelected ? 'bg-ui-bg-highlight' : 'hover:bg-ui-bg-base-hover'
        )}
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-ui-fg-base">{customer.businessName}</span>
          <span className="mt-0.5 block truncate text-xs text-ui-fg-muted" title={meta}>{meta}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span
            className={cn(
              'font-mono-num text-sm font-medium',
              !customer.balancePending && customer.openReceivable > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-ui-fg-muted'
            )}
          >
            {customer.balancePending ? '—' : formatDisplayCurrency(customer.openReceivable, currencyPrefix)}
          </span>
          <ChevronRight className="size-4 text-ui-fg-muted lg:hidden rtl:rotate-180" />
        </span>
      </button>
    </li>
  );
}

export function PartyList({
  customers, selectedId, searchQuery, showZero, page, pageSize, total, hidePagination = false,
  onSearchChange, onToggleZero, onSelectCustomer, onPageChange,
}: PartyListProps) {
  const { t } = useTranslation('ledger');

  return (
    <Container>
      <ContainerSection className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-ui-fg-muted" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('searchParties')}
            aria-label={t('searchParties')}
            hasLeadingIcon
          />
        </div>
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm text-ui-fg-subtle">
          <Switch checked={showZero} onChange={onToggleZero} />
          {t('showZeroBalances')}
        </label>
      </ContainerSection>
      <ul className="divide-y divide-ui-border-base">
        {customers.map((customer) => (
          <PartyRow
            key={customer.id}
            customer={customer}
            isSelected={customer.id === selectedId}
            onSelect={() => onSelectCustomer(customer.id)}
          />
        ))}
        {customers.length === 0 && (
          <li className="px-6 py-10 text-center text-sm text-ui-fg-muted">{t('noParties')}</li>
        )}
      </ul>
      {!hidePagination && <PaginationBar flush page={page} pageSize={pageSize} total={total} onPageChange={onPageChange} />}
    </Container>
  );
}
