import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { useTenantQuery } from '../../../app/use-tenant-query';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../../app/api-error-message';
import { formatDisplayCurrency } from '../../../app/format-currency';
import { requestJson } from '../../../app/http-client';
import { DateText } from '../../../components/ui/date-text';

interface ProductCostInsightDto {
  productId: string;
  code: string;
  name: string;
  salePrice: number;
  catalogPurchaseCost: number;
  stockOnHand: number;
  avgCostOnHand: number | null;
  lastPurchase: {
    billId: string;
    billNumber: string;
    billDate: string;
    supplierName: string;
    qtyPurchased: number;
    unitPurchaseRate: number;
    landedCostPerUnit: number;
  } | null;
}

function useProductCostInsight(productId: string) {
  return useTenantQuery({
    queryKey: ['product-cost-insight', productId] as const,
    queryFn: () => requestJson<ProductCostInsightDto>(`/api/inventory/products/${encodeURIComponent(productId)}/cost-insight`),
    enabled: Boolean(productId),
    staleTime: 30_000,
    retry: false,
  });
}

export interface ProductCostInsightPopoverProps {
  productId: string;
  currencyPrefix: string;
}

function CostInsightBody({ productId, currencyPrefix }: ProductCostInsightPopoverProps) {
  const { t } = useTranslation(['sales', 'common']);
  const query = useProductCostInsight(productId);

  if (query.isPending) {
    return <p className="text-xs text-ui-fg-muted">{t('costInsight.loading')}</p>;
  }

  if (query.isError || !query.data) {
    return (
      <p className="text-xs text-rose-600 dark:text-rose-400">
        {query.error ? apiErrorMessage(query.error) : t('costInsight.unavailable')}
      </p>
    );
  }

  const d = query.data;

  return (
    <div className="space-y-2 text-xs">
      <div className="rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white">
        {t('costInsight.title')}
      </div>

      {d.lastPurchase ? (
        <div className="space-y-1 px-0.5 text-ui-fg-subtle">
          <div className="flex justify-between gap-3">
            <span className="text-ui-fg-muted">{t('costInsight.billNo')}</span>
            <span className="font-mono-num font-medium">{d.lastPurchase.billNumber}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-ui-fg-muted">{t('costInsight.billDate')}</span>
            <DateText value={d.lastPurchase.billDate} />
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-ui-fg-muted">{t('costInsight.qtyPurchased')}</span>
            <span className="font-mono-num">{d.lastPurchase.qtyPurchased}</span>
          </div>
          <div className="flex justify-between gap-3 font-semibold text-ui-fg-base">
            <span>{t('costInsight.lastRate')}</span>
            <span dir="ltr" className="font-mono-num shrink-0 whitespace-nowrap text-emerald-700 dark:text-emerald-400">
              {formatDisplayCurrency(d.lastPurchase.unitPurchaseRate, currencyPrefix)}
            </span>
          </div>
          {d.lastPurchase.landedCostPerUnit > 0 && (
            <div className="flex justify-between gap-3">
              <span className="text-ui-fg-muted">{t('costInsight.landedCost')}</span>
              <span dir="ltr" className="font-mono-num shrink-0 whitespace-nowrap">
                +{formatDisplayCurrency(d.lastPurchase.landedCostPerUnit, currencyPrefix)}
              </span>
            </div>
          )}
        </div>
      ) : (
        <p className="px-0.5 text-ui-fg-muted">
          {t('costInsight.noBillsYet', {
            cost: formatDisplayCurrency(d.catalogPurchaseCost, currencyPrefix),
          })}
        </p>
      )}

      <div className="border-t border-ui-border-base pt-1.5">
        <div className="flex justify-between gap-3 text-ui-fg-subtle">
          <span>{t('costInsight.avgCostOnHand')}</span>
          <span dir="ltr" className="font-mono-num shrink-0 whitespace-nowrap font-semibold text-ui-fg-base">
            {d.avgCostOnHand !== null ? formatDisplayCurrency(d.avgCostOnHand, currencyPrefix) : '—'}
          </span>
        </div>
        <div className="mt-0.5 flex justify-between gap-3 text-[11px] text-ui-fg-muted">
          <span>{t('costInsight.inStock')}</span>
          <span className="font-mono-num">{d.stockOnHand}</span>
        </div>
      </div>
    </div>
  );
}

export function ProductCostInsightPopover({ productId, currencyPrefix }: ProductCostInsightPopoverProps) {
  const { t } = useTranslation('sales');

  return (
    <Popover className="relative inline-flex items-center">
      {({ open }) => (
        <>
          <PopoverButton
            type="button"
            title={t('costInsight.buttonLabel')}
            aria-label={t('costInsight.buttonLabel')}
            className="inline-flex size-6 items-center justify-center rounded-md text-emerald-600 transition hover:bg-emerald-500/15 hover:text-emerald-700 focus:outline-none dark:text-emerald-400 dark:hover:text-emerald-300"
          >
            <Info className="size-3.5" />
          </PopoverButton>

          <PopoverPanel
            anchor="bottom end"
            className="z-50 mt-1.5 w-72 rounded-lg border border-zinc-950/10 bg-ui-bg-base p-3 shadow-lg dark:border-white/15"
          >
            {open && <CostInsightBody productId={productId} currencyPrefix={currencyPrefix} />}
          </PopoverPanel>
        </>
      )}
    </Popover>
  );
}
