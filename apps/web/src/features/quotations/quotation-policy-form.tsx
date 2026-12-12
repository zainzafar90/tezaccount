import { useState } from 'react';
import { minorToDecimalString, toMinor, type BillingPolicy } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';

interface Props {
  policy: BillingPolicy;
  busy: boolean;
  save: (value: BillingPolicy) => void;
}

const percentage = (value: number) => minorToDecimalString(BigInt(value));
const parse = (text: string) => /^\d{1,3}(\.\d{1,2})?$/.test(text) ? Number(toMinor(text)) : -1;

export function QuotationPolicyForm({ policy, busy, save }: Props) {
  const { t } = useTranslation('sales');
  const [original] = useState(policy);
  const [modes, setModes] = useState({ price: original.price.mode, quantity: original.quantity.mode });
  const [values, setValues] = useState({
    quantity: percentage(original.quantity.toleranceBps), price: percentage(original.price.toleranceBps),
  });
  const positions = ['quantity', 'price'] as const;
  const invalid = positions.some(key => parse(values[key]) < 0 || parse(values[key]) > 10000);
  const options = [
    { value: 'strict', label: t('billing.strict') },
    { value: 'warning', label: t('billing.warning') },
    { value: 'approval', label: t('billing.approval') },
  ];

  return (
    <div className="space-y-5">
      <p className="text-sm text-zinc-600 dark:text-zinc-300">{t('billing.policyHelp')}</p>
      {positions.map(key => (
        <div key={key} className="grid gap-3 rounded-xl border border-zinc-200 p-4 sm:grid-cols-[3fr_2fr] dark:border-zinc-700">
          <Select
            label={key === 'quantity' ? t('billing.quantityRule') : t('billing.priceRule')}
            options={options} value={modes[key]}
            onChange={value => setModes({ ...modes, [key]: value })}
          />
          <Input
            label={key === 'quantity' ? t('billing.quantityTolerance') : t('billing.priceTolerance')}
            inputMode="decimal" value={values[key]} onChange={event => setValues({ ...values, [key]: event.target.value })}
          />
        </div>
      ))}
      {invalid && <p className="text-sm text-red-600 dark:text-red-300">{t('billing.invalidPercent')}</p>}
      {policy.version !== original.version && <p role="alert">{t('billing.stale')}</p>}
      <Button
        variant="primary" disabled={busy || invalid || policy.version !== original.version}
        onClick={() => save({
          version: original.version,
          quantity: { mode: modes.quantity, toleranceBps: parse(values.quantity) },
          price: { mode: modes.price, toleranceBps: parse(values.price) },
        })}
      >
        {t('billing.save')}
      </Button>
    </div>
  );
}
