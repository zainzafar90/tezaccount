import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../design/button';
import { Card } from '../../design/card';
import { Screen } from '../../design/screen';
import { colors, font, radius, space, totalFontSize, typeface } from '../../design/tokens';
import { SharePdf } from '../sharing/share-pdf';
import type { QueuedSale } from './pos-queue';
import { buildSaleCompleteModel } from './sale-complete-model';

interface SaleCompleteViewProps {
  sale: QueuedSale;
  online: boolean;
  onDone: () => void;
}

export function SaleCompleteView({ sale, online, onDone }: SaleCompleteViewProps) {
  const circleScale = useRef(new Animated.Value(0.35)).current;
  const ringScale = useRef(new Animated.Value(0.85)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const bodyOpacity = useRef(new Animated.Value(0)).current;
  const bodySlide = useRef(new Animated.Value(12)).current;
  const model = buildSaleCompleteModel(sale, online);
  const isDanger = model.tone === 'danger';

  useEffect(() => {
    const circleAnim = Animated.spring(circleScale, {
      toValue: 1,
      friction: 6,
      tension: 115,
      useNativeDriver: true,
    });
    const pulseAnim = Animated.sequence([
      Animated.timing(ringOpacity, { toValue: 0.45, duration: 120, useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(ringScale, { toValue: 1.75, duration: 560, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(ringOpacity, { toValue: 0, duration: 560, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
    ]);
    const bodyAnim = Animated.sequence([
      Animated.delay(90),
      Animated.parallel([
        Animated.timing(bodyOpacity, { toValue: 1, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(bodySlide, { toValue: 0, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
    ]);
    const composite = Animated.parallel([circleAnim, pulseAnim, bodyAnim]);

    composite.start();

    return () => {
      composite.stop();
    };
  }, [bodyOpacity, bodySlide, circleScale, ringOpacity, ringScale]);

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll} bounces={false}>
        <View style={styles.center}>
          <View style={styles.badgeWrap}>
            <Animated.View
              style={[
                styles.ring,
                isDanger && styles.ringDanger,
                { opacity: ringOpacity, transform: [{ scale: ringScale }] },
              ]}
            />
            <Animated.View style={[styles.circle, isDanger && styles.circleDanger, { transform: [{ scale: circleScale }] }]}>
              <Ionicons name={isDanger ? 'alert' : 'checkmark'} size={38} color={colors.bg} />
            </Animated.View>
          </View>
          <Animated.View style={[styles.copy, { opacity: bodyOpacity, transform: [{ translateY: bodySlide }] }]}>
            <Text style={[styles.total, { fontSize: totalFontSize(model.total, 28) }]}>{model.total}</Text>
            <Text accessibilityRole="header" style={[styles.heading, isDanger && styles.headingDanger]}>{model.heading}</Text>
            {model.subtitle ? <Text style={styles.subtitle}>{model.subtitle}</Text> : null}
            {model.callout ? (
              <View style={[styles.callout, model.callout.tone === 'warn' ? styles.calloutWarn : styles.calloutOk]}>
                <Text style={[styles.calloutLabel, model.callout.tone === 'warn' && styles.calloutWarnText]}>
                  {model.callout.label}
                </Text>
                <Text style={[styles.calloutAmount, model.callout.tone === 'warn' && styles.calloutWarnText]}>
                  {model.callout.amount}
                </Text>
              </View>
            ) : null}
            {model.rows.length > 0 ? (
              <View style={styles.detailsWrap}>
                <Card>
                  <View style={styles.details}>
                    {model.rows.map((row, index) => (
                      <View key={row.label} style={[styles.detailRow, index > 0 && styles.detailDivider]}>
                        <Text style={font.small}>{row.label}</Text>
                        <Text style={styles.detailValue} numberOfLines={1}>{row.value}</Text>
                      </View>
                    ))}
                  </View>
                </Card>
              </View>
            ) : null}
          </Animated.View>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button label="New Sale" icon="add" onPress={onDone} />
        {model.invoiceId ? <SharePdf kind="invoice" id={model.invoiceId} size="md" label="Share Receipt PDF" /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: space.xl },
  center: { alignItems: 'center', gap: space.lg },
  badgeWrap: { width: 84, height: 84, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 76, height: 76, borderRadius: radius.pill, borderWidth: 3, borderColor: colors.dot.ok },
  ringDanger: { borderColor: colors.danger },
  circle: {
    width: 76,
    height: 76,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.accent,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  circleDanger: { backgroundColor: colors.danger, shadowColor: colors.danger },
  copy: { width: '100%', alignItems: 'center', gap: space.sm },
  total: { ...typeface.bold, fontVariant: ['tabular-nums'], color: colors.text, textAlign: 'center', letterSpacing: -0.4 },
  heading: { ...font.heading, ...typeface.semibold, color: colors.accentText, textAlign: 'center' },
  headingDanger: { color: colors.dangerText },
  subtitle: { ...font.small, fontSize: 13, color: colors.subtle, textAlign: 'center' },
  callout: {
    width: '100%',
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  calloutOk: { backgroundColor: colors.accentSoft, borderColor: colors.mint },
  calloutWarn: { backgroundColor: colors.warnSoft, borderColor: colors.warnSoft },
  calloutLabel: { ...font.label, ...typeface.semibold, color: colors.accentText },
  calloutAmount: { ...font.money, ...typeface.bold, fontSize: 16, color: colors.accentText },
  calloutWarnText: { color: colors.warn },
  detailsWrap: { width: '100%', marginTop: space.sm },
  details: { paddingHorizontal: space.lg },
  detailRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.md },
  detailDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  detailValue: { ...font.label, flexShrink: 1, textAlign: 'right' },
  footer: {
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
});
