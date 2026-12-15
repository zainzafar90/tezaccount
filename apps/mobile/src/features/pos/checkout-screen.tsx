import type { MinorUnits } from '@tezaccount/shared';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { Screen } from '../../design/screen';
import { useToast } from '../../design/toast';
import { colors, font, space } from '../../design/tokens';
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

function changeCopy(shortBy: MinorUnits | null): string {
  if (shortBy === null) {
    return 'Enter a valid amount';
  }

  return shortBy > 0n ? `Short by ${formatRupees(shortBy)}` : `Change ${formatRupees(-shortBy)}`;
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
  const tendered = tenderedAmount(customText, selected, priced.totalMinor);
  const shortBy = tendered === null ? null : priced.totalMinor - tendered;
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
          <Text style={font.heading}>Cart is empty</Text>
          <Button label="Back to products" tone="secondary" onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text style={font.title}>Checkout</Text>
          <Text style={styles.close} onPress={() => router.back()} accessibilityRole="button">Close</Text>
        </View>
        {cart.map((line, index) => (
          <CartLineRow key={line.productId} line={line} lineTotalMinor={priced.quote.lines[index]?.lineTotalMinor ?? '0'} onStep={(productId, delta) => cartDispatch({ type: 'step', productId, delta })} />
        ))}
        <View style={styles.totalRow}>
          <Text style={font.heading}>Total</Text>
          <Text style={styles.total}>{formatRupees(priced.totalMinor)}</Text>
        </View>
        <TenderPicker options={cashTenderOptions(priced.totalMinor)} selected={selected} customText={customText} onSelect={selectAmount} onCustomChange={setCustomText} />
        <Text style={[styles.change, shortBy !== null && shortBy > 0n && styles.short]}>
          {changeCopy(shortBy)}
        </Text>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button label={`Complete cash sale · ${formatRupees(priced.totalMinor)}`} onPress={complete} disabled={!canComplete} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg, gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { fontSize: 16, fontWeight: '600', color: colors.accent, padding: space.sm },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.sm },
  total: { fontSize: 24, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  change: { fontSize: 17, fontWeight: '700', color: colors.accentText },
  short: { color: colors.danger },
  error: { color: colors.danger, fontSize: 14 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
  footer: { padding: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.surface },
});
