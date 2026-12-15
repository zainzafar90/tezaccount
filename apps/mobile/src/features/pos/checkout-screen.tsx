import type { MinorUnits } from '@tezaccount/shared';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, IconButton } from '../../design/button';
import { Card } from '../../design/card';
import { formatRupees } from '../../design/money';
import { Notice, ScreenState } from '../../design/screen-state';
import { Screen } from '../../design/screen';
import { useToast } from '../../design/toast';
import { colors, font, radius, space, totalFontSize } from '../../design/tokens';
import { cashFeedback } from './cash-feedback';
import { CartLineRow } from './cart-line-row';
import { usePos } from './pos-provider';
import { cashTenderOptions, parseCashInput, priceCart } from './pos-quote';
import { TenderPicker } from './tender-picker';

function tenderedAmount(customText: string, selected: MinorUnits | null, totalMinor: MinorUnits): MinorUnits | null {
  if (customText.trim()) {
    return parseCashInput(customText);
  }

  return selected ?? totalMinor;
}

export function CheckoutScreen() {
  const router = useRouter();
  const toast = useToast();
  const { cart, cartDispatch, completeSale, sync } = usePos();
  const [selected, setSelected] = useState<MinorUnits | null>(null);
  const [customText, setCustomText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submittedRef = useRef(false);
  const priced = useMemo(() => priceCart(cart), [cart]);
  const total = formatRupees(priced.totalMinor);
  const tendered = tenderedAmount(customText, selected, priced.totalMinor);
  const shortBy = tendered === null ? null : priced.totalMinor - tendered;
  const feedback = cashFeedback(shortBy);
  const canComplete = cart.length > 0 && shortBy !== null && shortBy <= 0n;

  const selectAmount = (amount: MinorUnits) => {
    setSelected(amount);
    setCustomText('');
  };

  const complete = () => {
    if (!canComplete || tendered === null || submittedRef.current) {
      return;
    }

    submittedRef.current = true;

    try {
      completeSale(tendered);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast(sync.online ? 'Sale saved' : 'Saved offline. It will sync when you are back online.');
      router.back();
    } catch (failure) {
      submittedRef.current = false;
      setError(failure instanceof Error ? failure.message : 'Could not save the sale');
    }
  };

  if (cart.length === 0) {
    return (
      <Screen edges={['top', 'bottom']}>
        <View style={styles.empty}>
          <ScreenState icon="cart-outline" title="Your cart is empty" detail="Add a product to start a sale.">
            <Button label="Back to products" onPress={() => router.back()} />
          </ScreenState>
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={font.title}>Checkout</Text>
        <IconButton icon="close" label="Close checkout" onPress={() => router.back()} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Card>
          {cart.map((line, index) => (
            <CartLineRow
              key={line.productId}
              line={line}
              lineTotalMinor={priced.quote.lines[index]?.lineTotalMinor ?? '0'}
              onStep={(productId, delta) => cartDispatch({ type: 'step', productId, delta })}
            />
          ))}
        </Card>
        <Card>
          <TenderPicker
          options={cashTenderOptions(priced.totalMinor)}
          tendered={tendered}
          selected={selected}
          customText={customText}
          onSelect={selectAmount}
          onCustomChange={setCustomText}
          />
        </Card>
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.pair}>
          <Text style={font.heading}>Total</Text>
          <Text style={[font.total, { fontSize: totalFontSize(total, 24) }]}>{total}</Text>
        </View>
        <View style={[styles.pair, styles.change, !canComplete && styles.short]} accessible accessibilityLiveRegion="polite">
          <Text style={[font.label, styles.good, !canComplete && styles.bad]}>{feedback.label}</Text>
          {feedback.amount ? (
            <Text style={[styles.amount, { fontSize: totalFontSize(feedback.amount, 22) }, !canComplete && styles.bad]}>
              {feedback.amount}
            </Text>
          ) : null}
        </View>
        {error ? <Notice message={error} /> : null}
        <Button label="Complete Sale" icon="checkmark" onPress={complete} disabled={!canComplete} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingLeft: space.lg, paddingRight: space.sm, paddingTop: space.sm },
  pair: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.xs },
  change: { backgroundColor: colors.accentSoft, borderRadius: radius.lg, padding: space.md },
  short: { backgroundColor: colors.dangerSoft },
  amount: { ...font.money, color: colors.accentText },
  good: { color: colors.accentText },
  bad: { color: colors.danger },
  empty: { flex: 1, justifyContent: 'center' },
  footer: { padding: space.lg, gap: space.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg },
});
