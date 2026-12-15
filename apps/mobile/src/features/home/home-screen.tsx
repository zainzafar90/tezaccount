import { useRouter } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Brand } from '../../design/brand';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { Screen } from '../../design/screen';
import { Notice, ScreenState } from '../../design/screen-state';
import { SummaryCard } from '../../design/summary-card';
import { SyncPill } from '../../design/sync-pill';
import { font, space } from '../../design/tokens';
import { useSignOut } from '../auth/use-session';
import { useWorkspace } from '../auth/workspace-context';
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
  const { waiting, rejected, count } = today;
  const salesLabel = `${count} ${count === 1 ? 'sale' : 'sales'}`;

  const confirmSignOut = () => {
    const warning = waiting > 0
      ? `Sales waiting to sync (${waiting}) will stay on this phone and sync after you sign in again.`
      : 'You can sign in again any time.';

    Alert.alert('Sign out?', warning, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut.mutate() },
    ]);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.header}>
          <Brand />
          <Button label="Sign out" tone="quiet" onPress={confirmSignOut} busy={signOut.isPending} />
        </View>
        <Text accessibilityRole="header" style={font.title}>{organization.name}</Text>
        <SummaryCard label="Today on this phone" amount={formatRupees(today.totalMinor)} detail={salesLabel}>
          <SyncPill
            online={sync.online}
            running={sync.running}
            waiting={waiting}
            needsAttention={Boolean(rejected || storageWarning || sync.lastError)}
            onPress={() => void syncNow()}
          />
        </SummaryCard>
        {storageWarning ? <Notice message={storageWarning} /> : null}
        {sync.lastError ? <Notice message={sync.lastError} /> : null}
        {rejected > 0 ? <Notice message={`Sales to review (${rejected}) are excluded from the total.`} /> : null}
        <View style={styles.actions}>
          <Button label="New sale" icon="add" onPress={() => router.navigate('/sale')} style={styles.newSale} />
          <Button label="Scan" icon="barcode-outline" tone="secondary" onPress={() => router.push('/scan')} style={styles.scan} />
        </View>
        <View style={styles.history}>
          <Text accessibilityRole="header" style={font.heading}>Recent sales</Text>
          {sales.length === 0 && !storageWarning ? (
            <ScreenState icon="receipt-outline" title="No sales yet" detail="Sales you make on this phone will appear here." />
          ) : null}
          {sales.slice(0, RECENT_LIMIT).map((sale) => (
            <SaleRow key={sale.id} sale={sale} online={sync.online} onDismiss={dismissSale} />
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg, gap: space.lg },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', gap: space.md },
  newSale: { flex: 3 },
  scan: { flex: 2 },
  history: { paddingTop: space.sm, gap: space.xs },
});
