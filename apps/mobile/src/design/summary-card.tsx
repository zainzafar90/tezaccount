import { Children, isValidElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { cardShadow, colors, compactAmountFontSize, radius, space, totalFontSize, typeface } from './tokens';

export type AmountTone = 'neutral' | 'positive' | 'payable' | 'credit';

interface SummaryCardProps {
  label: string;
  amount: string;
  detail?: string;
  tone?: AmountTone;
  large?: boolean;
  onPress?: () => void;
  children?: ReactNode;
}

const TONE_COLORS: Record<AmountTone, string> = {
  neutral: colors.text,
  positive: colors.accentText,
  payable: colors.danger,
  credit: colors.credit,
};

/* Matches web dashboard SummaryCard */
export function SummaryCard({ label, amount, detail, tone = 'neutral', large, onPress, children }: SummaryCardProps) {
  const content = (
    <View style={[styles.metric, !large && styles.compactMetric]}>
      <View style={styles.labelRow}>
        <Text numberOfLines={1} style={styles.label}>{label}</Text>
        {large && detail ? <Text numberOfLines={1} style={styles.inlineDetail}>{detail}</Text> : null}
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        style={[
          styles.amount,
          !large && styles.compactAmount,
          { color: TONE_COLORS[tone], fontSize: large ? totalFontSize(amount, 26) : compactAmountFontSize(amount) },
        ]}
      >
        {amount}
      </Text>
      {!large && detail ? <Text numberOfLines={1} style={styles.detail}>{detail}</Text> : null}
    </View>
  );

  if (!onPress) {
    return <View accessible style={styles.card}>{content}{children}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, amount, detail].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {content}
      {children}
    </Pressable>
  );
}

export function SummaryGrid({ children }: { children: ReactNode }) {
  const cells = Children.toArray(children).filter(isValidElement);

  return (
    <View style={styles.grid}>
      {cells.map((cell, index) => <View key={cell.key ?? index} style={styles.cell}>{cell}</View>)}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, backgroundColor: colors.bg, ...cardShadow },
  metric: { paddingHorizontal: space.lg, paddingVertical: space.md },
  compactMetric: { paddingHorizontal: space.md },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  label: { ...typeface.medium, fontSize: 13, lineHeight: 18, color: colors.subtle, flexShrink: 1 },
  inlineDetail: { ...typeface.medium, fontSize: 12, lineHeight: 16, color: colors.muted },
  amount: { marginTop: 4, ...typeface.bold, lineHeight: 32, letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  compactAmount: { lineHeight: 24, letterSpacing: -0.2 },
  detail: { ...typeface.regular, marginTop: 2, fontSize: 12, lineHeight: 16, color: colors.muted },
  pressed: { backgroundColor: colors.surface },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cell: { flexGrow: 1, flexBasis: '45%', minWidth: 0 },
});
