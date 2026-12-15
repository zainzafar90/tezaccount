export const colors = {
  bg: '#fafafa',
  surface: '#ffffff',
  border: '#e4e4e7',
  text: '#18181b',
  subtle: '#52525b',
  muted: '#6b6b74',
  accent: '#047857',
  accentPressed: '#065f46',
  accentSoft: '#ecfdf5',
  accentText: '#065f46',
  danger: '#9f1239',
  dangerSoft: '#fff1f2',
  warn: '#9a3412',
  warnSoft: '#ffedd5',
  disabled: '#a1a1aa',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const font = {
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  body: { fontSize: 15, color: colors.text },
  small: { fontSize: 13, color: colors.muted },
  money: { fontVariant: ['tabular-nums'], fontWeight: '600', color: colors.text },
} as const;

export const TOUCH_MIN = 48;
