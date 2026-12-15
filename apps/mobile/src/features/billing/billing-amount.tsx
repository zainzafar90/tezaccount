import { minorToDecimalString } from '@tezaccount/shared';
import { Button } from '../../design/button';
import { TextField } from '../../design/text-field';

interface BillingAmountProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  due: bigint;
}

export function BillingAmount({ label, value, onChange, due }: BillingAmountProps) {
  return (
    <TextField
      label={label}
      value={value}
      onChangeText={onChange}
      placeholder="PKR 0.00"
      keyboardType="decimal-pad"
      icon="cash-outline"
      maxLength={25}
      trailing={due > 0n ? (
        <Button label="Full amount" tone="quiet" onPress={() => onChange(minorToDecimalString(due))} />
      ) : null}
    />
  );
}
