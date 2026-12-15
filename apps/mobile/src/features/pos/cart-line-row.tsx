import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { colors, radius, space } from '../../design/tokens';
import type { CartLine } from './pos-cart';

interface CartLineRowProps {
  line: CartLine;
  lineTotalMinor: string;
  onStep: (productId: string, delta: 1 | -1) => void;
}

function StepButton({ icon, label, onPress }: { icon: 'remove' | 'add'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={({ pressed }) => [styles.step, pressed && styles.stepPressed]}>
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

export function CartLineRow({ line, lineTotalMinor, onStep }: CartLineRowProps) {
  return (
    <View style={styles.row}>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={2}>{line.name}</Text>
        <Text style={styles.unit}>{formatRupees(line.unitPriceMinor)} each{line.itemDiscountBps > 0 ? ` · ${line.itemDiscountBps / 100}% off` : ''}</Text>
      </View>
      <View style={styles.stepper}>
        <StepButton icon="remove" label={`One less ${line.name}`} onPress={() => onStep(line.productId, -1)} />
        <Text style={styles.qty}>{line.qty}</Text>
        <StepButton icon="add" label={`One more ${line.name}`} onPress={() => onStep(line.productId, 1)} />
      </View>
      <Text style={styles.total}>{formatRupees(lineTotalMinor)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  info: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  unit: { fontSize: 13, color: colors.muted },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  step: { width: 36, height: 36, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  stepPressed: { backgroundColor: colors.accentSoft },
  qty: { minWidth: 24, textAlign: 'center', fontSize: 16, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  total: { minWidth: 84, textAlign: 'right', fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
});
