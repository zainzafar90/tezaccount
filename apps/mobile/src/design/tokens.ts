import type { TextStyle } from 'react-native';

export const colors = {
  bg: '#ffffff',
  surface: '#f3f6f6',
  border: 'rgba(18, 45, 49, 0.12)',
  outline: '#cad4d5',
  text: '#112428',
  subtle: '#41565b',
  muted: '#5c7075',
  accent: '#00765b',
  accentPressed: '#005443',
  selected: '#f5fcf9',
  accentSoft: '#e2f6ee',
  accentText: '#00634c',
  ink: '#064f42',
  mint: '#c0efe0',
  danger: '#b32941',
  creditInk: '#79233c',
  dangerSoft: '#ffeff1',
  warn: '#915006',
  warnSoft: '#fff4de',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, pill: 999 } as const;
export const TOUCH_MIN = 48;
export const CONTROL_HEIGHT = 54;

const numbers: TextStyle = { fontVariant: ['tabular-nums'], fontWeight: '700', color: colors.text };

export const font = {
  title: { fontSize: 26, letterSpacing: -0.8, fontWeight: '700', color: colors.text },
  heading: { fontSize: 18, fontWeight: '600', letterSpacing: -0.3, color: colors.text },
  body: { fontSize: 16, lineHeight: 22, color: colors.text },
  label: { fontSize: 16, fontWeight: '600', color: colors.text },
  small: { fontSize: 13, lineHeight: 18, color: colors.muted },
  money: { ...numbers, fontSize: 16, letterSpacing: -0.3 },
  total: { ...numbers, fontSize: 34, letterSpacing: -1 },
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
