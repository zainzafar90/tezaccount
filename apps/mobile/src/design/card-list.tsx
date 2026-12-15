import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius } from './tokens';

/* FlatList cells that render as one bordered card */
const EDGE = 'rgba(0, 0, 0, 0.08)';

export function CardTop({ children }: { children?: ReactNode }) {
  return <View style={[styles.side, styles.top]}>{children}</View>;
}

export function CardCell({ divider, children }: { divider: boolean; children: ReactNode }) {
  return <View style={[styles.side, divider && styles.divider]}>{children}</View>;
}

export function CardBottom() {
  return <View style={[styles.side, styles.bottom]} />;
}

const styles = StyleSheet.create({
  side: { backgroundColor: colors.bg, borderLeftWidth: 1, borderRightWidth: 1, borderColor: EDGE },
  top: { borderTopWidth: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  bottom: { height: 4, borderBottomWidth: 1, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
