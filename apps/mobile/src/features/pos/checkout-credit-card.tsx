import Ionicons from '@expo/vector-icons/Ionicons';
import type { MinorUnits } from '@tezaccount/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { Notice } from '../../design/screen-state';
import { TextField } from '../../design/text-field';
import { colors, font, radius, space, typeface } from '../../design/tokens';
import type { CreditEvaluation, PosCustomer } from './pos-pricing';

interface CheckoutCreditCardProps {
  customer: PosCustomer | null;
  isNamedCustomer: boolean;
  online: boolean;
  paidNowText: string;
  onPaidNowChange: (text: string) => void;
  evaluation: CreditEvaluation;
  openBalanceMinor?: MinorUnits;
  creditLimitMinor?: MinorUnits;
  canOverrideCreditLimit: boolean;
  overrideCreditLimit: boolean;
  onOverrideChange: (next: boolean) => void;
  serverLimitBlocked: boolean;
  onPickCustomer: () => void;
}

export function CheckoutCreditCard({
  customer,
  isNamedCustomer,
  online,
  paidNowText,
  onPaidNowChange,
  evaluation,
  openBalanceMinor,
  creditLimitMinor,
  canOverrideCreditLimit,
  overrideCreditLimit,
  onOverrideChange,
  serverLimitBlocked,
  onPickCustomer,
}: CheckoutCreditCardProps) {
  const showOverride = evaluation.overLimit || serverLimitBlocked;
  const limitLabel = creditLimitMinor && creditLimitMinor > 0n ? formatRupees(creditLimitMinor) : null;

  return (
    <View style={styles.wrap}>
      <Text accessibilityRole="header" style={font.heading}>Credit settlement</Text>
      {!online ? (
        <Notice message="Connect to the internet to complete a credit sale." />
      ) : null}
      {!isNamedCustomer ? (
        <View style={styles.customerPrompt}>
          <Notice message="Choose a named customer to sell on credit." />
          <Button
            label={customer ? 'Choose another customer' : 'Choose customer'}
            size="sm"
            tone="secondary"
            icon="person-outline"
            onPress={onPickCustomer}
          />
        </View>
      ) : null}
      {isNamedCustomer && (openBalanceMinor !== undefined || limitLabel) ? (
        <View style={styles.metrics}>
          {openBalanceMinor !== undefined ? (
            <Text style={font.small}>Open balance <Text style={styles.metricValue}>{formatRupees(openBalanceMinor)}</Text></Text>
          ) : null}
          {limitLabel ? (
            <Text style={font.small}>Credit limit <Text style={styles.metricValue}>{limitLabel}</Text></Text>
          ) : null}
        </View>
      ) : null}
      <TextField
        label="Cash received now (optional)"
        icon="cash-outline"
        value={paidNowText}
        onChangeText={onPaidNowChange}
        placeholder="0"
        keyboardType="decimal-pad"
        maxLength={15}
      />
      {!evaluation.validAmount ? (
        <Notice message="Enter a valid cash amount." />
      ) : null}
      {evaluation.exceedsTotal || evaluation.fullPaidOnCredit ? (
        <Notice message="Full amount received — switch to Cash instead." />
      ) : null}
      {isNamedCustomer && showOverride ? (
        <View style={styles.overrideBox}>
          <Text style={styles.overrideTitle}>
            {evaluation.blockedAtZero
              ? 'Customer has no credit limit set'
              : `Projected exposure (${formatRupees(evaluation.projectedExposureMinor)}) exceeds credit limit`}
          </Text>
          {canOverrideCreditLimit ? (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: overrideCreditLimit }}
              onPress={() => onOverrideChange(!overrideCreditLimit)}
              style={styles.checkRow}
            >
              <Ionicons
                name={overrideCreditLimit ? 'checkbox' : 'square-outline'}
                size={20}
                color={overrideCreditLimit ? colors.accent : colors.subtle}
              />
              <Text style={styles.checkLabel}>Override credit limit for this sale</Text>
            </Pressable>
          ) : (
            <Text style={font.small}>Ask an owner or manager to approve a credit limit override.</Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md, padding: space.lg },
  customerPrompt: { gap: space.sm },
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  metricValue: { ...font.money, fontSize: 12, color: colors.text },
  overrideBox: {
    gap: space.sm,
    backgroundColor: colors.warnSoft,
    borderRadius: radius.md,
    padding: space.md,
  },
  overrideTitle: { ...font.small, ...typeface.semibold, color: colors.warn },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 2 },
  checkLabel: { ...font.label, flex: 1 },
});
