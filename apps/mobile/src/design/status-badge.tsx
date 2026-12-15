import { StyleSheet, Text, View } from 'react-native';
import type { BadgeTone } from './document-labels';
import { colors, typeface } from './tokens';

export interface Badge {
  label: string;
  tone: BadgeTone;
}

/* Web StatusDot: square dot plus subtle label */
export function StatusBadge({ label, tone }: Badge) {
  return (
    <View style={styles.badge}>
      <View style={[styles.dot, { backgroundColor: colors.dot[tone] }]} />
      <Text numberOfLines={1} style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-end' },
  dot: { width: 6, height: 6, borderRadius: 1.5, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.12)' },
  label: { ...typeface.regular, fontSize: 12, lineHeight: 16, color: colors.subtle, fontVariant: ['tabular-nums'] },
});
