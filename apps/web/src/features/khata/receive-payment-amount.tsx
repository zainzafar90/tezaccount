import { useTranslation } from 'react-i18next';
import { minorToNumber } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

export interface ReceivePaymentAmountProps {
  amount: string;
  paymentDate: string;
  maxDate: string;
  showPaymentDate: boolean;
  fullMinor: bigint;
  creditMinor: bigint;
  onAmount: (amount: string) => void;
  onPaymentDate: (paymentDate: string) => void;
  onFull: () => void;
}

export function ReceivePaymentAmount({
  amount,
  paymentDate,
  maxDate,
  showPaymentDate,
  fullMinor,
  creditMinor,
  onAmount,
  onPaymentDate,
  onFull,
}: ReceivePaymentAmountProps) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();

  return (
    <div className="space-y-2">
      <div className={showPaymentDate ? 'grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]' : undefined}>
        <Input label={t('receive.amount')} inputMode="decimal" isMono placeholder="0.00" value={amount} onChange={(e) => onAmount(e.target.value)} />
        {showPaymentDate && (
          <Input
            type="date"
            label={t('receive.paymentDate')}
            value={paymentDate}
            max={maxDate || undefined}
            required
            onChange={(e) => onPaymentDate(e.target.value)}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="button" size="xs" variant="outline" disabled={fullMinor <= 0n} onClick={onFull}>
          {t('receive.fullBalance')}
          {fullMinor > 0n && <span className="font-mono-num text-ui-fg-muted">{formatDisplayCurrency(minorToNumber(fullMinor), '')}</span>}
        </Button>
        {creditMinor > 0n && (
          <p className="font-mono-num text-xs text-ui-fg-muted">
            {t('receive.includesCredit', { amount: formatDisplayCurrency(minorToNumber(creditMinor), currencyPrefix) })}
          </p>
        )}
      </div>
    </div>
  );
}
