import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import type { NavigateFn, StockFilterValue } from '../../app/nav-items';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import type { StockHealthSummary } from './dashboard.api';
import { DashboardCardLink, DashboardMeter } from './dashboard-card';
import { DashboardMaskedMoney } from './dashboard-masked-money';

export interface DashboardBankStockColProps {
  bankBalances: Array<{ code: string; name: string; balance: number }>;
  stockHealth: StockHealthSummary;
  showBank: boolean;
  showStock: boolean;
  stockValuation: number | null;
  currencyPrefix: string;
  onNavigate: NavigateFn;
  className?: string;
}

const BANK_COLORS = [
  'bg-emerald-600 dark:bg-emerald-500',
  'bg-teal-500 dark:bg-teal-400',
  'bg-sky-500 dark:bg-sky-400',
  'bg-amber-500 dark:bg-amber-400',
  'bg-ui-tag-neutral-icon',
];

const ROW = 'flex w-full cursor-pointer items-center justify-between gap-3 text-sm outline-none hover:bg-ui-bg-base-hover focus-visible:bg-ui-bg-base-hover';

function bankColor(idx: number) {
  return BANK_COLORS[idx % BANK_COLORS.length];
}

export function DashboardBankStockCol({
  bankBalances,
  stockHealth,
  showBank,
  showStock,
  stockValuation,
  currencyPrefix,
  onNavigate,
  className,
}: DashboardBankStockColProps) {
  const { t } = useTranslation('dashboard');
  const totalBankBalance = bankBalances.reduce((acc, b) => acc + Math.max(0, b.balance), 0);
  const totalSkus = Math.max(stockHealth.totalSkus, stockHealth.inStock + stockHealth.lowStock + stockHealth.outOfStock + stockHealth.oversold);

  const buckets: Array<{ labelKey: ParseKeys<'dashboard'>; filter: StockFilterValue; val: number; textCls: string; barCls: string }> = [
    { labelKey: 'stock.inStock', filter: 'in_stock', val: stockHealth.inStock, textCls: 'text-ui-fg-base', barCls: 'bg-emerald-600 dark:bg-emerald-500' },
    { labelKey: 'stock.lowStock', filter: 'low_stock', val: stockHealth.lowStock, textCls: 'text-amber-700 dark:text-amber-400', barCls: 'bg-amber-500 dark:bg-amber-400' },
    { labelKey: 'stock.outOfStock', filter: 'out_of_stock', val: stockHealth.outOfStock, textCls: 'text-rose-600 dark:text-rose-400', barCls: 'bg-rose-500 dark:bg-rose-400' },
    { labelKey: 'stock.oversold', filter: 'oversold', val: stockHealth.oversold, textCls: 'text-sky-700 dark:text-sky-400', barCls: 'bg-sky-500 dark:bg-sky-400' },
  ];
  const bankSegments = bankBalances.flatMap((b, idx) => b.balance > 0
    ? [{ key: b.code, pct: Math.max(1.5, (b.balance / totalBankBalance) * 100), className: bankColor(idx) ?? '' }]
    : []);
  const stockSegments = buckets.flatMap((st) => st.val > 0
    ? [{ key: st.labelKey, pct: Math.max(1.5, (st.val / totalSkus) * 100), className: st.barCls }]
    : []);

  return (
    <div className={cn('@container', className)}>
      <div className="flex h-full flex-col gap-3 @2xl:grid @2xl:grid-cols-2 [&>*:last-child]:flex-1">
        {showBank && (
          <Container className="flex flex-col">
            <ContainerHeader title={t('bank.title')} actions={<DashboardCardLink label={t('bank.banking')} onClick={() => onNavigate('banking')} />} />
            <div className="px-4 py-4 sm:px-6">
              <p className="font-mono-num break-words text-xl/7 font-medium text-ui-fg-base">
                {formatDisplayCurrency(bankBalances.reduce((acc, b) => acc + b.balance, 0), currencyPrefix)}
              </p>
              {totalBankBalance > 0 && <DashboardMeter className="mt-3" segments={bankSegments} />}
            </div>
            {bankBalances.length > 0 && (
              <ul className="divide-y divide-ui-border-base">
                {bankBalances.map((b, idx) => (
                  <li key={b.code}>
                    <button type="button" onClick={() => onNavigate('banking')} className={cn(ROW, 'px-4 py-2.5 sm:px-6')}>
                      <span className="inline-flex min-w-0 items-center gap-2 text-ui-fg-subtle">
                        <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-[1.5px]', bankColor(idx))} />
                        <span className="truncate" title={b.name}>{b.name}</span>
                      </span>
                      <span className={cn('font-mono-num shrink-0', b.balance < 0 ? 'text-ui-fg-error' : 'text-ui-fg-base')}>
                        {formatDisplayCurrency(b.balance, currencyPrefix)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Container>
        )}

        {showStock && (
          <Container className="flex flex-col">
            <ContainerHeader
              title={t('stock.title')}
              subtitle={(
                <>
                  {t('stock.skusCount', { count: totalSkus })} · {t('stock.value')}{' '}
                  <span className="font-mono-num">
                    <DashboardMaskedMoney value={stockValuation} currencyPrefix={currencyPrefix} />
                  </span>
                </>
              )}
            />
            <div className="flex-1 px-4 py-4 sm:px-6">
              {totalSkus > 0 && <DashboardMeter className="mb-3" segments={stockSegments} />}
              <div className="-mx-2 grid grid-cols-2 gap-x-2 gap-y-0.5">
                {buckets.map((st) => (
                  <button
                    key={st.labelKey}
                    type="button"
                    onClick={() => onNavigate('inventory-products', { stockFilter: st.filter })}
                    className={cn(ROW, 'rounded-md px-2 py-1.5')}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2 text-ui-fg-subtle">
                      <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-[1.5px]', st.barCls)} />
                      <span className="truncate">{t(st.labelKey)}</span>
                    </span>
                    <span className={cn('font-mono-num shrink-0 font-medium', st.val > 0 ? st.textCls : 'text-ui-fg-muted')}>{st.val}</span>
                  </button>
                ))}
              </div>
            </div>
          </Container>
        )}
      </div>
    </div>
  );
}
