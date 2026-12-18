import type { MinorUnits } from '@tezaccount/shared';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { Notice } from '../../design/screen-state';
import { colors, font, radius, space, totalFontSize } from '../../design/tokens';
import { cashFeedback } from './cash-feedback';

interface CheckoutFooterProps {
  isCredit: boolean;
  totalMinor: MinorUnits;
  priceListName: string | null;
  shortBy: MinorUnits | null;
  onCreditMinor: MinorUnits;
  canComplete: boolean;
  submitting: boolean;
  error: string | null;
  onComplete: () => void;
}

export function CheckoutFooter({
  isCredit,
  totalMinor,
  priceListName,
  shortBy,
  onCreditMinor,
  canComplete,
  submitting,
  error,
  onComplete,
}: CheckoutFooterProps) {
  const total = formatRupees(totalMinor);
  const feedback = cashFeedback(shortBy);
  const creditAmount = formatRupees(onCreditMinor);
  const bad = !canComplete && !submitting;

  return (
    <View style={styles.footer}>
      <View style={styles.pair}>
        <View>
          <Text style={font.heading}>Total</Text>
          {priceListName ? <Text style={font.small}>{priceListName}</Text> : null}
        </View>
        <Text style={[font.total, { fontSize: totalFontSize(total, 24) }]}>{total}</Text>
      </View>
      {isCredit ? (
        <View style={[styles.pair, styles.creditPill, bad && styles.short]} accessible accessibilityLiveRegion="polite">
          <Text style={[font.label, styles.creditLabel, bad && styles.bad]}>Adding to credit</Text>
          <Text style={[styles.creditAmount, { fontSize: totalFontSize(creditAmount, 22) }, bad && styles.bad]}>
            {creditAmount}
          </Text>
        </View>
      ) : (
        <View style={[styles.pair, styles.change, bad && styles.short]} accessible accessibilityLiveRegion="polite">
          <Text style={[font.label, styles.good, bad && styles.bad]}>{feedback.label}</Text>
          {feedback.amount ? (
            <Text style={[styles.amount, { fontSize: totalFontSize(feedback.amount, 22) }, bad && styles.bad]}>
              {feedback.amount}
            </Text>
          ) : null}
        </View>
      )}
      {error ? <Notice message={error} /> : null}
      <Button
        label={isCredit ? 'Complete Credit Sale' : 'Complete Cash Sale'}
        icon="checkmark"
        onPress={onComplete}
        busy={submitting}
        disabled={!canComplete}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { padding: space.lg, gap: space.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg },
  pair: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.xs },
  change: { backgroundColor: colors.accentSoft, borderRadius: radius.lg, padding: space.md },
  creditPill: { backgroundColor: colors.warnSoft, borderRadius: radius.lg, padding: space.md },
  short: { backgroundColor: colors.dangerSoft },
  amount: { ...font.money, color: colors.accentText },
  creditAmount: { ...font.money, color: colors.warn },
  good: { color: colors.accentText },
  creditLabel: { color: colors.warn },
  bad: { color: colors.danger },
});
