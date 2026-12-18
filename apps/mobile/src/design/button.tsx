import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { cardShadow, colors, CONTROL_HEIGHT, radius, space, TOUCH_MIN, typeface } from './tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];
type HeavyIconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/* Heavier glyphs to match bold labels */
const BUTTON_ICONS = {
  add: 'plus-thick',
  'arrow-down': 'arrow-down-thick',
  'barcode-outline': 'barcode-scan',
  'cart-outline': 'cart-outline',
  'cash-outline': 'cash-multiple',
  checkmark: 'check-bold',
  close: 'close-thick',
  'create-outline': 'pencil-outline',
  'document-text-outline': 'file-document-outline',
  'link-outline': 'link-variant',
  'log-out-outline': 'logout',
  'logo-whatsapp': 'whatsapp',
  'open-outline': 'open-in-new',
  'person-outline': 'account-outline',
  'reader-outline': 'book-open-page-variant-outline',
  'share-outline': 'export-variant',
} as const satisfies Record<string, HeavyIconName>;

export type ButtonIcon = keyof typeof BUTTON_ICONS;
type ButtonTone = 'primary' | 'dark' | 'secondary' | 'quiet' | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  icon?: ButtonIcon;
  tone?: ButtonTone;
  size?: 'sm' | 'md';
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

/* Web button variants: primary, dark, outline, ghost */
/* Web shadow-buttons-accent and -inverted rings */
const RINGS: Partial<Record<ButtonTone, string>> = { primary: colors.accentPressed, dark: colors.text };

const TONES = {
  primary: { bg: colors.accent, pressed: colors.accentPressed, text: colors.bg },
  dark: { bg: colors.inverted, pressed: colors.invertedPressed, text: colors.bg },
  secondary: { bg: colors.bg, pressed: colors.surface, text: colors.text },
  quiet: { bg: 'transparent', pressed: colors.surface, text: colors.subtle },
  danger: { bg: colors.bg, pressed: colors.surface, text: colors.danger },
};

export function Button({ label, onPress, icon, tone = 'primary', size = 'md', disabled, busy, style }: ButtonProps) {
  const palette = TONES[tone];
  const inactive = disabled || busy;
  const text = disabled && !busy ? colors.disabled : palette.text;
  const outlined = tone === 'secondary' || tone === 'danger';
  const ring = RINGS[tone];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={size === 'sm' ? 7 : 4}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' && styles.sm,
        outlined && styles.outline,
        ring ? { borderWidth: 1, borderColor: ring } : null,
        { backgroundColor: pressed ? palette.pressed : palette.bg },
        disabled && !busy && styles.disabled,
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={text} /> : null}
      {icon && !busy ? <MaterialCommunityIcons name={BUTTON_ICONS[icon]} size={size === 'sm' ? 16 : 18} color={text} /> : null}
      <Text numberOfLines={1} style={[styles.label, size === 'sm' && styles.smLabel, { color: text }]}>{label}</Text>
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
      <Ionicons name={icon} size={20} color={inverse ? colors.bg : colors.subtle} />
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
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sm: { minHeight: 34, paddingHorizontal: 10, paddingVertical: 4 },
  outline: { ...cardShadow, elevation: 0 },
  disabled: { backgroundColor: colors.surface },
  label: { fontSize: 14, ...typeface.bold, flexShrink: 1, textAlign: 'center' },
  smLabel: { fontSize: 13 },
  icon: { height: TOUCH_MIN, width: TOUCH_MIN, justifyContent: 'center', alignItems: 'center', borderRadius: radius.pill },
  inverse: { backgroundColor: 'rgba(0,0,0,0.45)' },
  pressed: { backgroundColor: colors.surface },
  dim: { opacity: 0.45 },
});
