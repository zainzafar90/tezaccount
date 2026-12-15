import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, space, totalFontSize } from './tokens';

interface SummaryCardProps {
  label: string;
  amount: string;
  detail?: string;
  credit?: boolean;
  children?: ReactNode;
}

export function SummaryCard({ label, amount, detail, credit, children }: SummaryCardProps) {
  return (
    <View style={[styles.card, credit && styles.credit]}>
      <View pointerEvents="none" style={styles.arc} />
      <View pointerEvents="none" style={[styles.arc, styles.inner]} />
      <View style={styles.metric} accessible>
        <Text style={[styles.label, credit && styles.creditText]}>{label}</Text>
        <Text style={[styles.amount, { fontSize: totalFontSize(amount, font.total.fontSize) }]}>{amount}</Text>
        {detail ? <Text style={[styles.detail, credit && styles.creditText]}>{detail}</Text> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, backgroundColor: colors.ink, overflow: 'hidden', paddingHorizontal: space.lg },
  credit: { backgroundColor: colors.creditInk },
  creditText: { color: colors.dangerSoft },
  metric: { paddingVertical: space.lg, gap: space.xs },
  label: { ...font.label, fontSize: 15, color: colors.mint },
  amount: { ...font.total, color: colors.bg },
  detail: { ...font.small, fontSize: 14, color: colors.mint },
  arc: {
    position: 'absolute',
    width: 232,
    height: 232,
    top: -124,
    right: -112,
    borderRadius: 116,
    borderWidth: 24,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  inner: { top: -82, right: -70, width: 148, height: 148, borderWidth: 20 },
});
