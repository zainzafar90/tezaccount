import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../../app/format-currency';
import { AsyncEntityCombobox } from '../../../components/ui/async-entity-combobox';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { DateText } from '../../../components/ui/date-text';
import { Input } from '../../../components/ui/input';
import type { SearchPartyHit } from '../../masters/masters-search.api';
import type { ReturnableLineDto } from './quick-return.api';

export interface ReturnableLineFinderProps {
  customerId: string;
  customerFallback?: { value: string; label: string };
  search: string;
  onCustomer: (id: string) => void;
  onSearch: (q: string) => void;
}

export function ReturnableLineFinder({ customerId, customerFallback, search, onCustomer, onSearch }: ReturnableLineFinderProps) {
  const { t } = useTranslation(['sales', 'common']);

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div>
        <label className="mb-1.5 block text-xs font-medium text-[var(--ui-fg-subtle)]">{t('common:fields.customer')}</label>
        <AsyncEntityCombobox<SearchPartyHit>
          entityType="customers" value={customerId} fallbackOption={customerFallback} placeholder={t('header.customerPlaceholder')}
          mapOption={(c) => ({ value: c.id, label: c.businessName, description: c.accountNumber })} onSelect={onCustomer}
        />
      </div>
      <Input
        label={t('quickReturn.searchLabel')} value={search} placeholder={t('quickReturn.searchPlaceholder')}
        onChange={(e) => onSearch(e.target.value)}
      />
    </div>
  );
}

export interface ReturnableLineListProps {
  lines: ReturnableLineDto[];
  selectedLineId: string;
  currencyPrefix: string;
  isLoading: boolean;
  error?: string | null;
  historical?: boolean;
  onRetry?: () => void;
  onSelect: (line: ReturnableLineDto) => void;
}

export function ReturnableLineList({
  lines, selectedLineId, currencyPrefix, isLoading, error, historical, onRetry, onSelect,
}: ReturnableLineListProps) {
  const { t } = useTranslation(['sales', 'common']);

  if (isLoading) {
    return <p className="py-6 text-center text-xs text-zinc-500">{t('quickReturn.loadingLines')}</p>;
  }

  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-xs text-rose-700 dark:text-rose-300">
        <p>{error}</p>
        {onRetry && (
          <Button type="button" size="xs" variant="outline" onClick={onRetry} className="mt-2">
            {t('common:actions.retry')}
          </Button>
        )}
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-950/15 p-5 text-center text-xs text-zinc-500 dark:border-white/15 dark:text-zinc-400">
        {t('quickReturn.noMatchingLines')}
        {historical && <p className="mt-2">{t('credit.historyRestricted')}</p>}
      </div>
    );
  }

  return (
    <div className={lines.length > 1 ? "max-h-72 space-y-2 overflow-y-auto pe-1" : undefined}>
      {lines.map((line) => {
        const active = line.lineId === selectedLineId;
        const hasOpenBalance = line.invoiceBalanceDue > 0.005;

        return (
          <button
            key={line.lineId}
            type="button"
            onClick={() => onSelect(line)}
            aria-pressed={active}
            className={`@container w-full cursor-pointer rounded-xl border p-3 text-start transition ${
              active
                ? 'border-emerald-600 bg-emerald-500/10 ring-1 ring-emerald-500/40 dark:border-emerald-500 dark:bg-emerald-500/15'
                : 'border-zinc-950/10 bg-white hover:border-zinc-950/25 hover:bg-zinc-50/70 dark:border-white/10 dark:bg-zinc-900/60 dark:hover:border-white/25 dark:hover:bg-white/[4%]'
            }`}
          >
            <div className="flex flex-col gap-2 @2xl:flex-row @2xl:justify-between">
              <div className="min-w-0 @2xl:flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono-num wrap-anywhere text-base font-semibold sm:text-xs text-zinc-950 dark:text-white">
                    {line.invoiceNumber}
                  </span>
                  {line.reference && (
                    <Badge color="zinc" className="wrap-anywhere whitespace-normal">{line.reference}</Badge>
                  )}
                  <span className="wrap-anywhere text-base text-zinc-500 sm:text-[11px]">
                    <DateText value={line.invoiceDate} /> · {line.customerName}
                  </span>
                </div>
                <p className="mt-1 wrap-anywhere text-base font-medium sm:text-xs text-zinc-900 dark:text-zinc-100">
                  {line.productCode} · {line.productName}{line.serialNumber && ' · ' + line.serialNumber}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 @2xl:max-w-1/2">
                {hasOpenBalance ? (
                  <Badge color="amber">
                    {t('quickReturn.openInv', { amount: isolateLtr(formatDisplayCurrency(line.invoiceBalanceDue, currencyPrefix)) })}
                  </Badge>
                ) : (
                  <Badge color="emerald">{t('quickReturn.alreadyPaid')}</Badge>
                )}
                {line.warrantyStatus === 'in_warranty' && line.warrantyDaysLeft !== null && (
                  <Badge color="emerald">{t('quickReturn.warrantyDaysLeft', { days: line.warrantyDaysLeft })}</Badge>
                )}
                {line.warrantyStatus === 'expired' && (
                  <Badge color="rose">{t('quickReturn.warrantyExpired')}</Badge>
                )}
                {active && (
                  <span className="inline-flex size-5 items-center justify-center rounded-full bg-emerald-600 text-white">
                    <Check className="size-3" />
                  </span>
                )}
              </div>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-base sm:text-[11px] text-zinc-500 dark:text-zinc-400">
              <span>{t('quickReturn.ratePerUnit', { rate: isolateLtr(formatDisplayCurrency(line.unitNetRate, currencyPrefix)) })}</span>
              <span>{t('quickReturn.returnableLeft', { qty: line.returnableQty, sold: line.qtySold })}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
