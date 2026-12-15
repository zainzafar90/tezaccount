import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { colors, CONTROL_HEIGHT, font, radius, space, TOUCH_MIN } from './tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];
type ButtonTone = 'primary' | 'secondary' | 'quiet';

interface ButtonProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  tone?: ButtonTone;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
}

interface IconButtonProps {
  label: string;
  icon: IconName;
  onPress: () => void;
  inverse?: boolean;
  disabled?: boolean;
}

const TONES = {
  primary: { bg: colors.accent, pressed: colors.accentPressed, text: colors.bg },
  secondary: { bg: colors.accentSoft, pressed: colors.mint, text: colors.accentText },
  quiet: { bg: 'transparent', pressed: colors.surface, text: colors.subtle },
};

export function Button({ label, onPress, icon, tone = 'primary', disabled, busy, style }: ButtonProps) {
  const palette = TONES[tone];
  const inactive = disabled || busy;
  const text = disabled && !busy ? colors.muted : palette.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        tone === 'quiet' && styles.quiet,
        { backgroundColor: pressed ? palette.pressed : palette.bg },
        disabled && !busy && styles.disabled,
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={text} /> : null}
      {icon && !busy ? <Ionicons name={icon} size={21} color={text} /> : null}
      <Text style={[font.label, styles.label, { color: text }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ label, icon, onPress, inverse, disabled }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [styles.icon, inverse && styles.inverse, pressed && styles.pressed, disabled && styles.dim]}
    >
      <Ionicons name={icon} size={22} color={inverse ? colors.bg : colors.subtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: CONTROL_HEIGHT,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quiet: { minHeight: TOUCH_MIN, paddingHorizontal: space.sm },
  disabled: { backgroundColor: colors.surface },
  label: { flexShrink: 1, textAlign: 'center' },
  icon: { height: TOUCH_MIN, width: TOUCH_MIN, justifyContent: 'center', alignItems: 'center', borderRadius: radius.pill },
  inverse: { backgroundColor: 'rgba(0,0,0,0.45)' },
  pressed: { backgroundColor: colors.border, opacity: 0.65 },
  dim: { opacity: 0.5 },
});
