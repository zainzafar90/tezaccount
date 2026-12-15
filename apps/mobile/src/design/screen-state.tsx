import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, space } from './tokens';

interface ScreenStateProps {
  title: string;
  detail?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  busy?: boolean;
  children?: ReactNode;
}

export function ScreenState({ title, detail, icon, busy, children }: ScreenStateProps) {
  return (
    <View style={styles.state}>
      {busy ? <ActivityIndicator color={colors.accent} /> : null}
      {icon ? <Ionicons name={icon} size={24} color={colors.muted} accessible={false} /> : null}
      <Text accessibilityLiveRegion="polite" style={[font.label, styles.center]}>{title}</Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      {children}
    </View>
  );
}

export function Notice({ message }: { message: string }) {
  return <Text accessibilityRole="alert" style={styles.notice}>{message}</Text>;
}

const styles = StyleSheet.create({
  state: { padding: space.xl, alignItems: 'center', gap: space.sm },
  center: { textAlign: 'center' },
  detail: { ...font.body, fontSize: 13, color: colors.muted, textAlign: 'center' },
  notice: { ...font.body, fontSize: 13, backgroundColor: colors.warnSoft, color: colors.warn, padding: space.md, borderRadius: radius.lg },
});
