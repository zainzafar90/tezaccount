import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { syncMessage, type SyncInfo } from './sync-message';
import { colors, font, space, TOUCH_MIN } from './tokens';

interface SyncPillProps extends SyncInfo {
  onPress: () => void;
}

export function SyncPill(props: SyncPillProps) {
  const { title, detail, icon } = syncMessage(props);
  const busy = props.online && props.running;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, detail].join(' ').trim()}
      accessibilityHint="Try syncing sales now"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={props.onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={20} color={colors.mint} />
      <View style={styles.content}>
        <Text style={styles.title}>{title}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      {busy ? <ActivityIndicator color={colors.bg} /> : <Ionicons name="refresh" size={18} color={colors.mint} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_MIN,
    gap: space.sm,
    paddingVertical: space.md,
    borderTopColor: 'rgba(255,255,255,0.2)',
    borderTopWidth: 1,
  },
  content: { flex: 1, gap: 2 },
  title: { ...font.label, fontSize: 14, color: colors.bg },
  detail: { ...font.small, color: colors.mint },
  pressed: { opacity: 0.65 },
});
