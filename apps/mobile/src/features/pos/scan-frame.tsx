import { StyleSheet, View } from 'react-native';
import { colors, radius } from '../../design/tokens';

export function ScanFrame() {
  return (
    <View style={styles.frame} pointerEvents="none">
      <View style={[styles.corner, styles.topLeft]} />
      <View style={[styles.corner, styles.topRight]} />
      <View style={[styles.corner, styles.bottomLeft]} />
      <View style={[styles.corner, styles.bottomRight]} />
      <View style={styles.line} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '88%', maxWidth: 390, aspectRatio: 1.7, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', height: 40, width: 40, borderColor: colors.bg },
  topLeft: { top: 0, left: 0, borderLeftWidth: 4, borderTopWidth: 4, borderTopLeftRadius: radius.lg },
  topRight: { top: 0, right: 0, borderRightWidth: 4, borderTopWidth: 4, borderTopRightRadius: radius.lg },
  bottomLeft: { bottom: 0, left: 0, borderLeftWidth: 4, borderBottomWidth: 4, borderBottomLeftRadius: radius.lg },
  bottomRight: { bottom: 0, right: 0, borderRightWidth: 4, borderBottomWidth: 4, borderBottomRightRadius: radius.lg },
  line: { height: 2, width: '92%', backgroundColor: colors.mint, opacity: 0.8 },
});
