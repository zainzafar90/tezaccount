import Ionicons from '@expo/vector-icons/Ionicons';
import type { MinorUnits } from '@tezaccount/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { TextField } from '../../design/text-field';
import { colors, font, radius, space, TOUCH_MIN } from '../../design/tokens';
import { activeTender } from './pos-quote';

interface TenderPickerProps {
  options: MinorUnits[];
  tendered: MinorUnits | null;
  selected: MinorUnits | null;
  customText: string;
  onSelect: (amount: MinorUnits) => void;
  onCustomChange: (text: string) => void;
}

export function TenderPicker({ options, tendered, selected, customText, onSelect, onCustomChange }: TenderPickerProps) {
  const current = activeTender(options, selected, customText);

  return (
    <View style={styles.wrap}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={font.heading}>Cash received</Text>
        {tendered !== null ? <Text style={font.money}>{formatRupees(tendered)}</Text> : null}
      </View>
      <View style={styles.chips}>
        {options.map((amount, index) => {
          const active = current === amount;
          const price = formatRupees(amount);

          return (
            <Pressable
              key={amount.toString()}
              accessibilityRole="button"
              accessibilityLabel={index === 0 ? `Exact, ${price}` : price}
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(amount)}
              style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
            >
              {active ? <Ionicons name="checkmark-circle" size={18} color={colors.accent} /> : null}
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{index === 0 ? 'Exact' : price}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextField
        label="Other cash amount"
        hideLabel
        icon="cash-outline"
        value={customText}
        onChangeText={onCustomChange}
        placeholder="Other amount"
        keyboardType="decimal-pad"
        maxLength={15}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md, padding: space.lg },
  heading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexGrow: 1,
    flexBasis: '46%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: TOUCH_MIN,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  pressed: { backgroundColor: colors.surface },
  chipText: { ...font.money, flexShrink: 1, textAlign: 'center' },
  chipTextActive: { color: colors.accentText },
});
