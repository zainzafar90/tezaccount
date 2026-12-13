import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { FIELD_LABEL } from '../../components/ui/field-styles';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SegmentedButtons } from '../masters/directory-filters';
import type { ReceiptMethod } from './receive-payment-plan';
import type { ReceiveFormValues } from './receive-payment-request';

export interface ReceivePaymentMethodProps {
  values: ReceiveFormValues;
  chequeDate: string;
  banks: Array<{ code: string; name: string }>;
  onPatch: (patch: Partial<ReceiveFormValues>) => void;
}

const METHODS: ReceiptMethod[] = ['cash', 'bank', 'cheque'];
const METHOD_LABELS: Record<ReceiptMethod, (t: TFunction<'ledger'>) => string> = {
  cash: (t) => t('receive.cash'),
  bank: (t) => t('receive.bank'),
  cheque: (t) => t('receive.cheque'),
};

export function ReceivePaymentMethod({ values, chequeDate, banks, onPatch }: ReceivePaymentMethodProps) {
  const { t } = useTranslation('ledger');
  const isCheque = values.method === 'cheque';

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <p className={FIELD_LABEL}>{t('receive.into')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedButtons
            label={t('receive.into')}
            value={values.method}
            options={METHODS.map((method) => ({ id: method, label: METHOD_LABELS[method](t) }))}
            onChange={(method) => onPatch({ method })}
          />
          {values.method !== 'cash' && (
            <div className="min-w-48 flex-1">
              <Select
                ariaLabel={t('receive.bankAccount')} value={values.bankCode} placeholder={t('receive.pickBank')}
                options={banks.map((b) => ({ value: b.code, label: `${b.code} · ${b.name}` }))}
                onChange={(bankCode) => onPatch({ bankCode })}
              />
            </div>
          )}
        </div>
      </div>

      {isCheque && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input label={t('receive.chequeNo')} value={values.chequeNo} onChange={(e) => onPatch({ chequeNo: e.target.value })} />
          <Input label={t('receive.chequeBank')} value={values.chequeBank} onChange={(e) => onPatch({ chequeBank: e.target.value })} />
          <Input type="date" label={t('receive.chequeDate')} value={chequeDate} onChange={(e) => onPatch({ chequeDate: e.target.value })} />
        </div>
      )}
    </div>
  );
}
