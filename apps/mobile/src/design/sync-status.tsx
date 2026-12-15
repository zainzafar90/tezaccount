import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFetching } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from './button';
import { colors, font, radius, space, typeface } from './tokens';

const OnlineContext = createContext(true);

export function SyncStatusProvider({ online, children }: { online: boolean; children: ReactNode }) {
  return <OnlineContext.Provider value={online}>{children}</OnlineContext.Provider>;
}

export function SyncPill() {
  const online = useContext(OnlineContext);
  const refreshing = useIsFetching({ predicate: (query) => query.state.data !== undefined && query.queryKey[0] !== 'session' });

  if (online && refreshing === 0) {
    return null;
  }

  return (
    <View accessibilityLiveRegion="polite" accessible style={styles.pill}>
      {online ? (
        <ActivityIndicator size="small" color={colors.muted} style={styles.spinner} />
      ) : (
        <Ionicons name="cloud-offline-outline" size={12} color={colors.muted} />
      )}
      <Text style={styles.text}>{online ? 'Syncing' : 'Offline'}</Text>
    </View>
  );
}

export function StaleNotice({ retry }: { retry?: () => void }) {
  return (
    <View style={styles.notice}>
      <Ionicons name="alert-circle-outline" size={16} color={colors.muted} />
      <Text style={styles.noticeText}>Couldn’t refresh. Showing saved data.</Text>
      {retry ? <Button size="sm" tone="secondary" label="Retry" onPress={retry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs, height: 24,
    paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: colors.surface,
  },
  spinner: { transform: [{ scale: 0.6 }], width: 12, height: 12 },
  text: { ...typeface.medium, fontSize: 12, lineHeight: 16, color: colors.muted },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  noticeText: { ...font.small, flex: 1 },
});
