import { useTranslation } from 'react-i18next';
import { minorToNumber } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { useDateFormat } from '../../components/ui/date-text';
import type { ReceivePlan } from './receive-payment-plan';

export interface ReceivePaymentSummaryProps {
  plan: ReceivePlan;
  isPdc: boolean;
  chequeDate: string;
  hasPicks: boolean;
  keepAdvance: boolean;
  onKeepAdvance: (value: boolean) => void;
}

const NOTE = 'rounded-lg border px-3 py-2 text-sm';

export function ReceivePaymentSummary({ plan, isPdc, chequeDate, hasPicks, keepAdvance, onKeepAdvance }: ReceivePaymentSummaryProps) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const dateFormat = useDateFormat();
  const money = (minor: bigint) => formatDisplayCurrency(minorToNumber(minor), currencyPrefix);
  const divisionLine = plan.divisions.map((d) => `${d.name} ${formatDisplayCurrency(minorToNumber(d.minor), '')}`).join(' · ');

  if (isPdc) {
    return (
      <p className={`${NOTE} border-ui-tag-blue-border bg-ui-tag-blue-bg text-ui-tag-blue-text`}>
        {t('receive.chequeLater', { date: formatDisplayDate(chequeDate, dateFormat) })}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-ui-fg-subtle">
        {hasPicks ? t('receive.pickedBills') : t('receive.oldestFirst')}
      </p>

      {plan.divisions.length > 1 && (
        <p className="font-mono-num text-sm font-medium text-ui-fg-base">{divisionLine}</p>
      )}

      {plan.picksExceedAmount && (
        <p role="alert" className={`${NOTE} border-ui-tag-red-border bg-ui-tag-red-bg text-ui-tag-red-text`}>
          {t('receive.overPicked')}
        </p>
      )}

      {plan.surplusMinor > 0n && (
        <label className={`${NOTE} flex items-start gap-2 border-ui-tag-orange-border bg-ui-tag-orange-bg text-ui-tag-orange-text`}>
          <input
            type="checkbox"
            className="mt-0.5"
            checked={keepAdvance}
            onChange={(e) => onKeepAdvance(e.target.checked)}
          />
          <span>
            {plan.allocations.length === 0
              ? t('receive.advanceAll', { amount: money(plan.surplusMinor) })
              : t('receive.keepAdvance', { amount: money(plan.surplusMinor) })}
          </span>
        </label>
      )}
    </div>
  );
}
