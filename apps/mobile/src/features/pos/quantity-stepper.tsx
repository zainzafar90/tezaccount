import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, TOUCH_MIN } from '../../design/tokens';
import { MAX_LINE_QTY } from './pos-cart';

interface QuantityStepperProps {
  name: string;
  qty: number;
  onStep: (delta: 1 | -1) => void;
}

export function QuantityStepper({ name, qty, onStep }: QuantityStepperProps) {
  const capped = qty >= MAX_LINE_QTY;

  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={qty === 1 ? `Remove ${name}` : `One less ${name}`}
        onPress={() => onStep(-1)}
        style={({ pressed }) => [styles.step, pressed && styles.pressed]}
      >
        <Ionicons name={qty === 1 ? 'trash-outline' : 'remove'} size={20} color={colors.accentText} />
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
        <Ionicons name="add" size={22} color={capped ? colors.muted : colors.accentText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, backgroundColor: colors.accentSoft },
  step: { width: TOUCH_MIN, height: TOUCH_MIN, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: colors.mint },
  qty: { ...font.money, minWidth: 24, textAlign: 'center', color: colors.accentText },
});
