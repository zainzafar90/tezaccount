import { useRouter } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { Screen } from '../../design/screen';
import { SyncPill } from '../../design/sync-pill';
import { colors, font, radius, space } from '../../design/tokens';
import { useSignOut } from '../auth/use-session';
import { useWorkspace } from '../auth/workspace-context';
import { unsyncedCount } from '../pos/pos-queue';
import { usePos } from '../pos/pos-provider';
import { summarizeToday } from '../pos/pos-sales-summary';
import { SaleRow } from './sale-row';

const RECENT_LIMIT = 20;

export function HomeScreen() {
  const router = useRouter();
  const { organization } = useWorkspace();
  const { sales, sync, syncNow, dismissSale, storageWarning } = usePos();
  const signOut = useSignOut();
  const today = summarizeToday(sales, Date.now());
  const waiting = unsyncedCount(sales);

  const confirmSignOut = () => {
    const warning = waiting > 0 ? `${waiting} sales have not synced yet. They stay on this phone and sync after you sign in again.` : 'You can sign in again any time.';

    Alert.alert('Sign out?', warning, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut.mutate() },
    ]);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.header}>
          <Text style={font.title} numberOfLines={1}>{organization.name}</Text>
          <SyncPill online={sync.online} running={sync.running} waiting={waiting} onPress={() => void syncNow()} />
        </View>
        {storageWarning ? <Text style={styles.warn}>{storageWarning}</Text> : null}
        {sync.lastError ? <Text style={styles.warn}>{sync.lastError}</Text> : null}
        <View style={styles.card}>
          <Text style={font.small}>Today on this phone</Text>
          <Text style={styles.total}>{formatRupees(today.totalMinor)}</Text>
          <Text style={font.small}>{today.count} {today.count === 1 ? 'sale' : 'sales'}{today.rejected > 0 ? ` · ${today.rejected} need attention` : ''}</Text>
        </View>
        <View style={styles.actions}>
          <Button label="New sale" onPress={() => router.navigate('/sale')} style={styles.action} />
          <Button label="Scan" tone="secondary" onPress={() => router.push('/scan')} style={styles.action} />
        </View>
        <Text style={font.heading}>Recent sales</Text>
        {sales.length === 0 ? <Text style={font.small}>Sales you make on this phone show here.</Text> : null}
        {sales.slice(0, RECENT_LIMIT).map((sale) => <SaleRow key={sale.id} sale={sale} onDismiss={dismissSale} />)}
        <Button label="Sign out" tone="danger" onPress={confirmSignOut} busy={signOut.isPending} style={styles.signOut} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg, gap: space.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  warn: { backgroundColor: colors.warnSoft, color: colors.warn, padding: space.md, borderRadius: radius.md, fontSize: 14 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.lg, gap: space.xs },
  total: { fontSize: 32, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: space.md },
  action: { flex: 1 },
  signOut: { marginTop: space.xl },
});
