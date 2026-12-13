import type { ParseKeys } from 'i18next';
import { Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate } from '../../app/format-date';
import { Badge } from '../../components/ui/badge';
import type { InvoiceView } from '../khata/khata.types';

const STATUS_KEYS: Record<string, ParseKeys<'ledger'>> = {
  paid: 'public.status.paid',
  partially_paid: 'public.status.partially_paid',
  approved: 'public.status.approved',
  draft: 'public.status.draft',
  voided: 'public.status.voided',
};

export interface PublicInvoiceCardProps {
  invoice: InvoiceView;
  currencyPrefix: string;
}

export function PublicInvoiceCard({ invoice, currencyPrefix }: PublicInvoiceCardProps) {
  const { t } = useTranslation('ledger');

  return (
    <div className="rounded-lg border border-ui-border-base p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Receipt className="size-4 text-ui-fg-muted" />
          <span dir="ltr" className="font-mono-num text-sm font-semibold text-ui-fg-base">
            {invoice.invoiceNumber}
          </span>
          <span dir="ltr" className="font-mono-num text-xs text-ui-fg-muted">
            {formatDisplayDate(invoice.invoiceDate)}
          </span>
          <Badge color={invoice.status === 'paid' ? 'emerald' : 'amber'}>
            {t(STATUS_KEYS[invoice.status] ?? 'public.status.unknown')}
          </Badge>
        </div>
        <span className="font-mono-num text-sm font-medium text-ui-fg-base">
          {t('public.open', { amount: formatDisplayCurrency(invoice.balanceDue, currencyPrefix) })}
        </span>
      </div>

      <div className="mt-3 divide-y divide-ui-border-base border-t border-ui-border-base pt-2 text-xs">
        {invoice.lines.map((line) => (
          <div key={line.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <span className="text-ui-fg-subtle">
              {line.productName} × {line.qty}{' '}
              <span className="text-ui-fg-muted">({line.businessUnitName})</span>
            </span>
            <div className="flex items-center gap-2">
              {line.claimExpiresAt && (
                <Badge color="emerald">{t('invoice.claimUntil', { date: formatDisplayDate(line.claimExpiresAt) })}</Badge>
              )}
              <span className="font-mono-num font-semibold text-ui-fg-base">
                {formatDisplayCurrency(line.lineTotal, currencyPrefix)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
