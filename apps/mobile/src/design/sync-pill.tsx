import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from './tokens';

interface SyncPillProps {
  online: boolean;
  running: boolean;
  waiting: number;
  onPress: () => void;
}

function pillCopy({ online, running, waiting }: Omit<SyncPillProps, 'onPress'>): { label: string; dot: string } {
  if (!online) {
    return { label: waiting > 0 ? `Offline · ${waiting} to sync` : 'Offline', dot: colors.warn };
  }

  if (running) {
    return { label: 'Syncing…', dot: colors.accent };
  }

  return { label: waiting > 0 ? `${waiting} to sync` : 'All synced', dot: waiting > 0 ? colors.warn : colors.accent };
}

export function SyncPill(props: SyncPillProps) {
  const copy = pillCopy(props);

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${copy.label}. Tap to sync now`} onPress={props.onPress} hitSlop={8} style={styles.pill}>
      <View style={[styles.dot, { backgroundColor: copy.dot }]} />
      <Text style={styles.label}>{copy.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { fontSize: 13, fontWeight: '600', color: colors.subtle },
});
