import { useTranslation } from 'react-i18next';
import { minorToDecimalString } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { FIELD_CLASSES } from '../../components/ui/field-styles';
import type { InvoiceView } from './khata.types';
import { sumOpenMinor } from './receive-payment-plan';

export interface ReceivePaymentBillsProps {
  invoices: InvoiceView[];
  picks: Record<string, string>;
  onChange: (invoiceId: string, value: string) => void;
}

export function ReceivePaymentBills({ invoices, picks, onChange }: ReceivePaymentBillsProps) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();

  if (invoices.length === 0) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium text-ui-fg-base">{t('receive.pickBills')}</p>
      <ul className="divide-y divide-ui-border-base rounded-lg bg-ui-bg-base shadow-borders-base">
        {invoices.map((inv) => (
          <li key={inv.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
            <span className="font-mono-num font-medium text-ui-fg-base">{inv.invoiceNumber}</span>
            <DateText value={inv.invoiceDate} className="text-ui-fg-muted" />
            <span className="font-mono-num ms-auto">{formatDisplayCurrency(inv.balanceDue, currencyPrefix)}</span>
            <input
              inputMode="decimal"
              aria-label={t('receive.applyTo', { number: inv.invoiceNumber })}
              value={picks[inv.id] ?? ''}
              placeholder="0.00"
              onChange={(e) => onChange(inv.id, e.target.value)}
              className={`font-mono-num h-7 w-28 px-2 text-end placeholder:text-ui-fg-muted ${FIELD_CLASSES}`}
            />
            <Button type="button" size="xs" variant="outline" onClick={() => onChange(inv.id, minorToDecimalString(sumOpenMinor([inv])))}>
              {t('receive.billFull')}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
