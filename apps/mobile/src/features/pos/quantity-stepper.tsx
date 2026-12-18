import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { cardShadow, colors, font, radius } from '../../design/tokens';
import { MAX_LINE_QTY } from './pos-cart';

interface QuantityStepperProps {
  name: string;
  qty: number;
  maxQty?: number;
  onStep: (delta: 1 | -1) => void;
}

export function QuantityStepper({ name, qty, maxQty = MAX_LINE_QTY, onStep }: QuantityStepperProps) {
  const capped = qty >= Math.min(maxQty, MAX_LINE_QTY);

  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={qty === 1 ? `Remove ${name}` : `One less ${name}`}
        onPress={() => onStep(-1)}
        style={({ pressed }) => [styles.step, pressed && styles.pressed]}
      >
        <Ionicons name={qty === 1 ? 'trash-outline' : 'remove'} size={20} color={colors.subtle} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" accessibilityLabel={`${name}, ${qty} in cart`} style={styles.qty}>{qty}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`One more ${name}`}
        accessibilityState={{ disabled: capped }}
        disabled={capped}
        onPress={() => onStep(1)}
        style={({ pressed }) => [styles.step, pressed && styles.pressed]}
      >
        <Ionicons name="add" size={20} color={capped ? colors.disabled : colors.subtle} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.bg, ...cardShadow, elevation: 0 },
  step: { width: 40, height: 38, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: colors.surface },
  qty: { ...font.money, minWidth: 24, textAlign: 'center' },
});
