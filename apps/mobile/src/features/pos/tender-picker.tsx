import type { MinorUnits } from '@tezaccount/shared';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { colors, radius, space, TOUCH_MIN } from '../../design/tokens';
import { activeTender } from './pos-quote';

interface TenderPickerProps {
  options: MinorUnits[];
  selected: MinorUnits | null;
  customText: string;
  onSelect: (amount: MinorUnits) => void;
  onCustomChange: (text: string) => void;
}

export function TenderPicker({ options, selected, customText, onSelect, onCustomChange }: TenderPickerProps) {
  const current = activeTender(options, selected, customText);

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Cash received</Text>
      <View style={styles.chips}>
        {options.map((amount, index) => {
          const active = current === amount;

          return (
            <Pressable
              key={amount.toString()}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(amount)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{index === 0 ? 'Exact' : formatRupees(amount)}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={customText}
        onChangeText={onCustomChange}
        placeholder="Other amount"
        placeholderTextColor={colors.disabled}
        keyboardType="decimal-pad"
        maxLength={15}
        style={styles.input}
        accessibilityLabel="Other cash amount"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  label: { fontSize: 14, fontWeight: '600', color: colors.subtle },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center' },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 15, fontWeight: '600', color: colors.text },
  chipTextActive: { color: '#ffffff' },
  input: { minHeight: TOUCH_MIN, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: space.md, fontSize: 16, color: colors.text },
});
