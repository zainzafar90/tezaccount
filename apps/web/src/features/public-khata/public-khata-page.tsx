import { useQuery } from '@tanstack/react-query';
import { Download, FileText, Languages, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatApiError } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate } from '../../app/format-date';
import { ApiHttpError, requestJson } from '../../app/http-client';
import { useLocale } from '../../app/locale-context';
import { queryKeys } from '../../app/query-keys';
import { Badge } from '../../components/ui/badge';
import { BrandMark } from '../../components/ui/brand-mark';
import { Button } from '../../components/ui/button';
import { Divider } from '../../components/ui/divider';
import type { CustomerKhataView } from '../khata/khata.types';
import { PublicInvoiceCard } from './public-invoice-card';
import { PublicPaymentProofPanel } from './public-payment-proof-panel';

export interface PublicKhataResponse {
  shopName: string;
  currency: string;
  party: CustomerKhataView;
}

export interface PublicKhataPageProps {
  token: string;
}

const exportLinkClass = 'inline-flex h-7 items-center gap-1 rounded-md bg-ui-button-neutral px-2.5 text-xs font-medium text-ui-fg-base shadow-buttons-neutral hover:bg-ui-button-neutral-hover';

export function fetchPublicKhata(token: string): Promise<PublicKhataResponse> {
  return requestJson<PublicKhataResponse>(`/api/public/khata/${encodeURIComponent(token)}`);
}

export function PublicKhataPage({ token }: PublicKhataPageProps) {
  const { t } = useTranslation(['ledger', 'common']);
  const { t: tCommon } = useTranslation('common');
  const { currencyPrefix, shortLabel, cycleLocale } = useLocale();
  const khataQuery = useQuery({
    queryKey: queryKeys.publicKhata(token),
    queryFn: () => fetchPublicKhata(token),
  });

  if (khataQuery.isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-ui-bg-subtle px-4 text-sm text-ui-fg-muted">
        {t('public.loading')}
      </div>
    );
  }

  if (khataQuery.isError || !khataQuery.data) {
    const isNotFound = khataQuery.error instanceof ApiHttpError && khataQuery.error.status === 404;

    return (
      <div className="flex min-h-dvh items-center justify-center bg-ui-bg-subtle px-4">
        <div className="max-w-sm rounded-2xl border border-ui-border-base bg-ui-bg-base p-6 text-center shadow-sm">
          <p className="text-base font-semibold text-ui-fg-base">
            {isNotFound ? t('public.notFoundTitle') : t('public.loadFailedTitle')}
          </p>
          <p className="mt-1 text-sm text-ui-fg-muted">
            {isNotFound
              ? t('public.notFoundBody')
              : (formatApiError(khataQuery.error, tCommon) ?? t('public.networkError'))}
          </p>
          {!isNotFound && (
            <div className="mt-4">
              <Button size="xs" variant="outline" onClick={() => void khataQuery.refetch()}>
                {t('common:actions.retry')}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const { shopName, party } = khataQuery.data;

  return (
    <div className="min-h-dvh bg-ui-bg-subtle px-3 py-5 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-2xl space-y-5 rounded-2xl bg-ui-bg-base p-5 shadow-sm ring-1 ring-ui-border-base sm:p-8">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BrandMark className="size-8 shrink-0" />
              <p className="truncate text-base font-semibold text-ui-fg-base">{shopName}</p>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <Badge color="emerald">
                <ShieldCheck className="size-3.5" /> {t('public.verified')}
              </Badge>
              <span className="text-xs text-ui-fg-muted">{party.accountNumber}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 print:hidden">
            <Button variant="outline" size="xs" onClick={cycleLocale} className="w-20">
              <Languages className="size-3.5 shrink-0" />
              <span>{shortLabel}</span>
            </Button>
            <a href={`/api/public/khata/${encodeURIComponent(token)}/export.csv`} className={exportLinkClass}>
              <Download className="size-3.5 shrink-0" /> CSV
            </a>
            <a
              href={`/api/public/khata/${encodeURIComponent(token)}/statement.pdf?download=1`}
              target="_blank"
              rel="noreferrer"
              className={exportLinkClass}
            >
              <FileText className="size-3.5 shrink-0" /> PDF
            </a>
          </div>
        </header>

        <Divider />

        <section className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ui-fg-muted">
              {t('public.customerAccount')}
            </p>
            <h1 className="mt-0.5 text-xl font-semibold text-ui-fg-base">{party.businessName}</h1>
            <p dir="ltr" className="inline-block text-sm text-ui-fg-muted">{party.phone}</p>
          </div>

          <div className="text-end">
            <p className="flex h-6 items-center justify-end text-xs font-medium uppercase tracking-wider text-ui-fg-muted">
              {t('openLedgerBalance')}
            </p>
            <p className="font-mono-num flex h-10 items-center justify-end text-3xl font-semibold text-ui-fg-base">
              {formatDisplayCurrency(party.openReceivable, currencyPrefix)}
            </p>
          </div>
        </section>

        {party.openByUnit.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {party.openByUnit.map((unit) => (
              <div key={unit.unitId} className="rounded-lg border border-ui-border-base bg-ui-bg-subtle px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs font-medium text-ui-fg-muted">
                  <span className="size-2 rounded-full" style={{ backgroundColor: unit.colorHex }} />
                  {unit.unitName}
                </div>
                <p className="font-mono-num mt-1 text-base font-semibold text-ui-fg-base">
                  {formatDisplayCurrency(unit.remaining, currencyPrefix)}
                </p>
              </div>
            ))}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ui-fg-muted">
            {t('combinedBillsTitle')}
          </h2>
          {party.invoices.map((inv) => (
            <PublicInvoiceCard key={inv.id} invoice={inv} currencyPrefix={currencyPrefix} />
          ))}
        </section>

        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ui-fg-muted">
            {t('trancheReceiptsTitle')} ({party.receipts.length})
          </h2>
          {party.receipts.length === 0 ? (
            <p className="text-sm text-ui-fg-muted">{t('public.noPayments')}</p>
          ) : (
            party.receipts.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ui-border-base bg-ui-bg-subtle px-3.5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span dir="ltr" className="font-mono-num font-medium text-ui-fg-base">{rec.voucherNo}</span>
                  <span dir="ltr" className="font-mono-num font-medium text-ui-fg-base">
                    +{formatDisplayCurrency(rec.totalSettled, currencyPrefix)}
                  </span>
                  <span dir="ltr" className="font-mono-num text-ui-fg-muted">
                    {formatDisplayDate(rec.paymentDate)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {rec.allocations.map((alloc) => (
                    <Badge key={`${rec.id}-${alloc.invoiceId}-${alloc.businessUnitId}`} color="zinc">
                      {alloc.businessUnitName}: {alloc.allocated.toLocaleString()}
                    </Badge>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>

        <PublicPaymentProofPanel token={token} />
      </div>
    </div>
  );
}
