import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { cardShadow, colors, radius, space, typeface } from './tokens';

interface SegmentProps {
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
}

export function Segments({ options, value, onChange }: SegmentProps) {
  return (
    <View style={styles.segments} accessibilityRole="tablist">
      {options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="tab"
          accessibilityLabel={option}
          accessibilityState={{ selected: option === value }}
          onPress={() => onChange(option)}
          style={[styles.segment, option === value && styles.active]}
        >
          <Text style={[styles.option, option === value && styles.selected]}>{option}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function FilterChips({ options, value, onChange }: SegmentProps) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="button"
          accessibilityLabel={`Show ${option}`}
          accessibilityState={{ selected: option === value }}
          onPress={() => onChange(option)}
          hitSlop={{ top: 8, bottom: 8 }}
          style={({ pressed }) => [styles.chip, option === value && styles.chipOn, pressed && styles.pressed]}
        >
          <Text style={[styles.chipText, option === value && styles.chipTextOn]}>{option}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  segments: { flexDirection: 'row', padding: 2, backgroundColor: colors.surface, borderRadius: radius.lg },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: radius.md },
  active: { backgroundColor: colors.bg, ...cardShadow },
  option: { fontSize: 13, ...typeface.medium, color: colors.muted },
  selected: { color: colors.text },
  chips: { gap: space.sm },
  chip: { minHeight: 32, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.bg, ...cardShadow },
  chipOn: { backgroundColor: colors.inverted, borderColor: colors.inverted },
  chipText: { fontSize: 13, ...typeface.medium, color: colors.text },
  chipTextOn: { color: colors.bg },
  pressed: { opacity: 0.75 },
});
