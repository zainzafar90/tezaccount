import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, space, TOUCH_MIN } from './tokens';

type ButtonTone = 'primary' | 'secondary' | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  tone?: ButtonTone;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
}

const TONES: Record<ButtonTone, { bg: string; pressed: string; text: string; border: string }> = {
  primary: { bg: colors.accent, pressed: colors.accentPressed, text: '#ffffff', border: colors.accent },
  secondary: { bg: colors.surface, pressed: colors.bg, text: colors.text, border: colors.border },
  danger: { bg: colors.surface, pressed: colors.dangerSoft, text: colors.danger, border: colors.border },
};

export function Button({ label, onPress, tone = 'primary', disabled = false, busy = false, style }: ButtonProps) {
  const palette = TONES[tone];
  const inactive = disabled || busy;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: pressed ? palette.pressed : palette.bg, borderColor: palette.border },
        inactive && styles.inactive,
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={palette.text} /> : <Text style={[styles.label, { color: palette.text }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH_MIN,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inactive: { opacity: 0.5 },
  label: { fontSize: 16, fontWeight: '600' },
});
