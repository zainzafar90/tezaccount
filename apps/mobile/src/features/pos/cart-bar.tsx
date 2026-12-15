import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, IconButton } from '../../design/button';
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
    <View style={styles.bar} accessibilityLiveRegion="polite">
      <IconButton icon="trash-outline" label="Clear cart" onPress={() => cartDispatch({ type: 'clear' })} />
      <Button
        label={`Charge ${formatRupees(totalMinor)} · ${count} ${count === 1 ? 'item' : 'items'}`}
        icon="cart-outline"
        onPress={() => router.push('/checkout')}
        style={styles.charge}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  charge: { flex: 1 },
});
