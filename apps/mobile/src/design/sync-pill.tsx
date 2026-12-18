import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { syncMessage, type SyncBadge, type SyncInfo } from './sync-message';
import { colors, radius, space, typeface } from './tokens';

interface SyncPillProps extends SyncInfo {
  onPress?: () => void;
}

const DOT_COLORS = {
  ok: colors.dot.ok,
  wait: colors.dot.info,
  warn: colors.dot.warn,
  offline: colors.dot.neutral,
} as const;

function SyncBadgeIcon({ busy, tone }: { busy: boolean; tone: SyncBadge['tone'] }) {
  if (busy) {
    return <ActivityIndicator size="small" color={colors.muted} style={styles.spinner} />;
  }

  if (tone === 'offline') {
    return <Ionicons name="cloud-offline-outline" size={12} color={colors.muted} />;
  }

  return <View style={[styles.dot, { backgroundColor: DOT_COLORS[tone] }]} />;
}

export function SyncPill(props: SyncPillProps) {
  const badge = syncMessage(props);
  const busy = props.online && props.running;
  const interactive = Boolean(props.onPress && props.online && !busy);
  const content = (
    <View style={[styles.pill, badge.tone === 'warn' && styles.warnPill]}>
      <SyncBadgeIcon busy={busy} tone={badge.tone} />
      <Text numberOfLines={1} style={[styles.text, badge.tone === 'warn' && styles.warnText]}>
        {badge.compact}
      </Text>
    </View>
  );

  if (!props.onPress) {
    return <View accessible accessibilityLabel={badge.title}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[badge.title, badge.detail].filter(Boolean).join('. ')}
      accessibilityHint={interactive ? 'Refresh and sync now' : undefined}
      accessibilityState={{ busy, disabled: !interactive }}
      disabled={!interactive}
      hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
      onPress={props.onPress}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 28,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  warnPill: { backgroundColor: colors.warnSoft, borderColor: colors.warnSoft },
  dot: { width: 7, height: 7, borderRadius: radius.pill },
  spinner: { transform: [{ scale: 0.65 }], width: 12, height: 12 },
  text: { ...typeface.medium, fontSize: 12, lineHeight: 16, color: colors.subtle },
  warnText: { color: colors.warn },
  pressed: { opacity: 0.7 },
});
