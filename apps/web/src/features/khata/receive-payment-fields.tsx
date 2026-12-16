import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { minorToNumber } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Button } from '../../components/ui/button';
import { FIELD_LABEL } from '../../components/ui/field-styles';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SegmentedButtons } from '../masters/directory-filters';
import type { ReceiptMethod } from './receive-payment-plan';
import type { ReceivePaymentState } from './use-receive-payment';

const METHODS: ReceiptMethod[] = ['cash', 'bank', 'cheque'];
const METHOD_LABELS: Record<ReceiptMethod, (t: TFunction<'ledger'>) => string> = {
  cash: (t) => t('receive.cash'),
  bank: (t) => t('receive.bank'),
  cheque: (t) => t('receive.cheque'),
};

export function ReceivePaymentAmount({ state }: { state: ReceivePaymentState }) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const showPaymentDate = state.route !== 'pdc';
  const { amountMinor, creditMinor } = state.full;
  const { linkedInvoice, linkedOpenMinor, selectedUnit } = state;
  const divisionOpenMinor = selectedUnit ? selectedUnit.remainingMinor : 0n;
  const fullTargetMinor = selectedUnit ? divisionOpenMinor : amountMinor;
  const showLinkedButton = Boolean(linkedInvoice && linkedOpenMinor > 0n);
  const showFullBalance = !showLinkedButton || (!selectedUnit && fullTargetMinor > 0n && fullTargetMinor !== linkedOpenMinor);

  return (
    <div className="space-y-2">
      <div className={showPaymentDate ? 'grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]' : undefined}>
        <Input
          label={t('receive.amount')} inputMode="decimal" isMono placeholder="0.00" value={state.values.amount}
          onChange={(e) => state.patch({ amount: e.target.value })}
        />
        {showPaymentDate && (
          <Input
            type="date" label={t('receive.paymentDate')} value={state.activePaymentDate} max={state.today || undefined} required
            onChange={(e) => state.changePaymentDate(e.target.value)}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {showLinkedButton && (
          <Button type="button" size="xs" variant="outline" onClick={state.fillLinkedInvoice}>
            {selectedUnit ? t('receive.fullDivision', { division: selectedUnit.name }) : t('receive.fullInvoice')}
            <span className="font-mono-num text-ui-fg-muted">{formatDisplayCurrency(minorToNumber(linkedOpenMinor), '')}</span>
          </Button>
        )}
        {showFullBalance && (
          <Button type="button" size="xs" variant="outline" disabled={fullTargetMinor <= 0n} onClick={state.fillFullBalance}>
            {selectedUnit ? t('receive.fullDivision', { division: selectedUnit.name }) : t('receive.fullBalance')}
            {fullTargetMinor > 0n && <span className="font-mono-num text-ui-fg-muted">{formatDisplayCurrency(minorToNumber(fullTargetMinor), '')}</span>}
          </Button>
        )}
        {creditMinor > 0n && (
          <p className="font-mono-num text-xs text-ui-fg-muted">
            {t('receive.includesCredit', { amount: formatDisplayCurrency(minorToNumber(creditMinor), currencyPrefix) })}
          </p>
        )}
      </div>
    </div>
  );
}

export function ReceivePaymentMethod({ state }: { state: ReceivePaymentState }) {
  const { t } = useTranslation('ledger');
  const { values, patch } = state;

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <p className={FIELD_LABEL}>{t('receive.into')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedButtons
            label={t('receive.into')}
            value={values.method}
            options={METHODS.map((method) => ({ id: method, label: METHOD_LABELS[method](t) }))}
            onChange={(method) => patch({ method })}
          />
          {values.method !== 'cash' && (
            <div className="min-w-48 flex-1">
              <Select
                ariaLabel={t('receive.bankAccount')} value={values.bankCode} placeholder={t('receive.pickBank')}
                options={state.banks.map((b) => ({ value: b.code, label: `${b.code} · ${b.name}` }))}
                onChange={(bankCode) => patch({ bankCode })}
              />
            </div>
          )}
        </div>
      </div>

      {values.method === 'cheque' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input label={t('receive.chequeNo')} value={values.chequeNo} onChange={(e) => patch({ chequeNo: e.target.value })} />
          <Input label={t('receive.chequeBank')} value={values.chequeBank} onChange={(e) => patch({ chequeBank: e.target.value })} />
          <Input type="date" label={t('receive.chequeDate')} value={state.activeChequeDate} onChange={(e) => patch({ chequeDate: e.target.value })} />
        </div>
      )}
    </div>
  );
}
