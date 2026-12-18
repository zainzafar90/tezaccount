import type { TextStyle, ViewStyle } from 'react-native';

/* Mirrors apps/web/src/styles/ui-tokens.css light theme */
export const colors = {
  bg: '#ffffff',
  canvas: '#fafafa',
  surface: '#f4f4f5',
  pressedBg: '#e4e4e7',
  border: '#e4e4e7',
  outline: '#d4d4d8',
  text: '#18181b',
  subtle: '#52525b',
  muted: '#6b6b74',
  disabled: '#a1a1aa',
  accent: '#059669',
  accentPressed: '#047857',
  accentText: '#047857',
  accentSoft: '#ecfdf5',
  selected: '#ecfdf5',
  mint: '#d1fae5',
  inverted: '#27272a',
  invertedPressed: '#3f3f46',
  credit: '#1e40af',
  danger: '#e11d48',
  dangerText: '#be123c',
  dangerSoft: '#ffe4e6',
  warn: '#9a3412',
  warnSoft: '#ffedd5',
  dot: { ok: '#10b981', warn: '#f97316', danger: '#f43f5e', neutral: '#a1a1aa', info: '#60a5fa' },
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 4, md: 6, lg: 8, pill: 999 } as const;
export const TOUCH_MIN = 48;
export const CONTROL_HEIGHT = 40;
export const FIELD_HEIGHT = 44;

export const cardShadow: ViewStyle = {
  borderWidth: 1,
  borderColor: 'rgba(0, 0, 0, 0.08)',
  shadowColor: '#000000',
  shadowOpacity: 0.05,
  shadowRadius: 3,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
};

/* Web uses Inter; weights are separate families */
export const typeface = {
  regular: { fontFamily: 'Inter_400Regular' },
  medium: { fontFamily: 'Inter_500Medium' },
  semibold: { fontFamily: 'Inter_600SemiBold' },
  bold: { fontFamily: 'Inter_700Bold' },
} as const satisfies Record<string, TextStyle>;

const numbers: TextStyle = { ...typeface.medium, fontVariant: ['tabular-nums'], color: colors.text };

export const font = {
  title: { ...typeface.semibold, fontSize: 20, lineHeight: 28, letterSpacing: -0.2, color: colors.text },
  heading: { ...typeface.medium, fontSize: 16, lineHeight: 24, color: colors.text },
  section: { ...typeface.semibold, fontSize: 11, letterSpacing: 0.3, textTransform: 'uppercase', color: colors.muted },
  body: { ...typeface.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  label: { ...typeface.medium, fontSize: 14, lineHeight: 20, color: colors.text },
  small: { ...typeface.regular, fontSize: 12, lineHeight: 16, color: colors.muted },
  money: { ...numbers, fontSize: 14, lineHeight: 20 },
  total: { ...numbers, fontSize: 24, lineHeight: 30 },
} as const;

export function totalFontSize(amount: string, preferred: number): number {
  if (amount.length > 21) {
    return 17;
  }

  if (amount.length > 15) {
    return Math.min(preferred, 22);
  }

  return preferred;
}

/* Two bold cards share a 360dp row */
export function compactAmountFontSize(amount: string): number {
  if (amount.length > 16) {
    return 13;
  }

  if (amount.length > 14) {
    return 14;
  }

  if (amount.length > 12) {
    return 16;
  }

  return 18;
}
