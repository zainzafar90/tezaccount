import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { cardShadow, colors, radius } from './tokens';

export function Divider() {
  return <View style={styles.divider} />;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const items = Children.toArray(children).filter(isValidElement);

  return (
    <View style={[styles.card, style]}>
      {items.map((child, index) => (
        <Fragment key={child.key ?? index}>
          {index > 0 ? <Divider /> : null}
          {child}
        </Fragment>
      ))}
    </View>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return <View style={[styles.card, styles.panel]}>{children}</View>;
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 16 },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, overflow: 'hidden', ...cardShadow },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
});
