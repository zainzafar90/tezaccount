import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { colors, space } from '../../design/tokens';
import { cartItemCount } from './pos-cart';
import { usePos } from './pos-provider';
import { priceCart } from './pos-quote';

export function CartBar() {
  const router = useRouter();
  const { cart, cartDispatch } = usePos();
  const totalMinor = useMemo(() => priceCart(cart).totalMinor, [cart]);
  const count = cartItemCount(cart);

  if (count === 0) {
    return null;
  }

  return (
    <View style={styles.bar}>
      <View style={styles.summary}>
        <Text style={styles.count}>{count} {count === 1 ? 'item' : 'items'}</Text>
        <Text style={styles.clear} onPress={() => cartDispatch({ type: 'clear' })} accessibilityRole="button">Clear</Text>
      </View>
      <Button label={`Charge ${formatRupees(totalMinor)}`} onPress={() => router.push('/checkout')} style={styles.charge} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  summary: { gap: 2 },
  count: { fontSize: 15, fontWeight: '700', color: colors.text },
  clear: { fontSize: 13, fontWeight: '600', color: colors.danger, paddingVertical: 2 },
  charge: { flex: 1 },
});
