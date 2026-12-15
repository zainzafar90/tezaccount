import { StyleSheet, Text, View } from 'react-native';
import { colors, typeface } from './tokens';

/* Same shapes as web BrandMark svg */
export function BrandMark({ size = 32 }: { size?: number }) {
  const unit = size / 512;

  return (
    <View accessible={false} style={[styles.mark, { width: size, height: size, borderRadius: 112 * unit }]}>
      <View style={[styles.bar, { left: 112 * unit, top: 120 * unit, width: 288 * unit, height: 84 * unit, borderRadius: 42 * unit }]} />
      <View style={[styles.bar, { left: 214 * unit, top: 120 * unit, width: 84 * unit, height: 272 * unit, borderRadius: 42 * unit }]} />
      <View style={[styles.dot, { left: 320 * unit, top: 308 * unit, width: 84 * unit, height: 84 * unit, borderRadius: 42 * unit }]} />
    </View>
  );
}

export function Brand() {
  return (
    <View style={styles.brand} accessible accessibilityLabel="TezAccount">
      <BrandMark />
      <Text style={styles.name}>TezAccount</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { backgroundColor: colors.text },
  bar: { position: 'absolute', backgroundColor: colors.bg },
  dot: { position: 'absolute', backgroundColor: colors.dot.ok },
  name: { fontSize: 18, ...typeface.semibold, letterSpacing: -0.3, color: colors.text },
});
