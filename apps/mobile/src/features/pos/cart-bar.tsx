import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button, IconButton } from '../../design/button';
import { formatRupees } from '../../design/money';
import { colors, space } from '../../design/tokens';
import { cartItemCount } from './pos-cart';
import { usePos } from './pos-provider';

function chargeLabel(pricingState: 'ready' | 'loading' | 'unavailable', totalMinor: bigint, countLabel: string): string {
  if (pricingState === 'loading') {
    return `Updating prices… · ${countLabel}`;
  }

  if (pricingState === 'unavailable') {
    return `Review prices · ${countLabel}`;
  }

  return `Charge ${formatRupees(totalMinor)} · ${countLabel}`;
}

export function CartBar() {
  const router = useRouter();
  const { cart, priced, pricingState, cartDispatch } = usePos();
  const count = cartItemCount(cart);

  if (count === 0) {
    return null;
  }

  const countLabel = `${count} ${count === 1 ? 'item' : 'items'}`;
  const label = chargeLabel(pricingState, priced.totalMinor, countLabel);

  return (
    <View style={styles.bar} accessibilityLiveRegion="polite">
      <IconButton icon="trash-outline" label="Clear cart" onPress={() => cartDispatch({ type: 'clear' })} />
      <Button
        label={label}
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
